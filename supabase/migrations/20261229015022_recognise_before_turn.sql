-- The scan now shows the name first and then asks for one head turn.

-- The closest employee, and how close the next one is.
create function private.match_face(p_model text, p_samples jsonb)
returns table (employee_id uuid, front_avg float8, front_max float8, side_max float8, runner_up float8)
language sql stable security definer set search_path = '' as $$
  select scored.*, lead(front_avg) over (order by front_avg) as runner_up
    from (
      select d.employee_id,
        avg(d.dist) filter (where d.pose = 'front') as front_avg,
        max(d.dist) filter (where d.pose = 'front') as front_max,
        max(d.dist) filter (where d.pose = 'side') as side_max
      from (
        select t.employee_id, s.n, s.v ->> 'pose' as pose,
          min(t.embedding operator(extensions.<->) (s.v ->> 'embedding')::extensions.vector(128)) as dist
        from jsonb_array_elements(p_samples) with ordinality s (v, n)
        cross join public.face_templates t
        join public.employees e on e.id = t.employee_id and e.status = 'active'
        where t.model = p_model
        group by t.employee_id, s.n, s.v ->> 'pose'
      ) d
      group by d.employee_id
    ) scored
    order by front_avg limit 1;
$$;
revoke all on function private.match_face(text, jsonb) from public;

-- Only gives the name to show. Recording still needs kiosk_identify, with the head turn.
create function public.kiosk_recognise(p_token text, p_model text, p_samples jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.kiosks := private.kiosk(p_token);
  best record;
begin
  if k.id is null then return jsonb_build_object('error', 'device'); end if;
  if jsonb_typeof(p_samples) is distinct from 'array' or jsonb_array_length(p_samples) not between 2 and 10
     or exists (select 1 from jsonb_array_elements(p_samples) s where s ->> 'pose' is distinct from 'front') then
    raise exception 'Incomplete scan' using errcode = '22023';
  end if;
  select * into best from private.match_face(p_model, p_samples);
  if best.employee_id is null or best.front_avg > 0.45 or best.front_max > 0.50 or best.runner_up - best.front_avg < 0.05 then
    return jsonb_build_object('error', 'unknown');
  end if;
  return (select jsonb_build_object('name', first_name || ' ' || last_name)
    from public.employees where id = best.employee_id);
end;
$$;
revoke all on function public.kiosk_recognise(text, text, jsonb) from public;
grant execute on function public.kiosk_recognise(text, text, jsonb) to anon, authenticated;

-- Every view must belong to the same employee, and nobody else may be nearly as close.
create or replace function public.kiosk_identify(p_token text, p_model text, p_samples jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.kiosks := private.kiosk(p_token);
  best record;
begin
  if k.id is null then return jsonb_build_object('error', 'device'); end if;
  if jsonb_typeof(p_samples) is distinct from 'array' or jsonb_array_length(p_samples) > 10
     or (select count(*) from jsonb_array_elements(p_samples) s where s ->> 'pose' = 'front') < 2
     or (select count(*) from jsonb_array_elements(p_samples) s where s ->> 'pose' = 'side') < 2 then
    raise exception 'Incomplete scan' using errcode = '22023';
  end if;

  select * into best from private.match_face(p_model, p_samples);
  if best.employee_id is null or best.front_avg > 0.45 or best.front_max > 0.50 or best.side_max > 0.50
     or best.runner_up - best.front_avg < 0.05 then
    return jsonb_build_object('error', 'unknown');
  end if;
  return private.start_scan(k, best.employee_id, 'face', best.front_avg::real);
end;
$$;

-- Also says which device this is, so the app can mark it and replace its old setup.
create or replace function public.kiosk_info(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.kiosks := private.kiosk(p_token);
begin
  if k.id is null then return null; end if;
  update public.kiosks set last_seen_at = now() where id = k.id;
  return (select jsonb_build_object('id', k.id, 'location', l.name) from public.locations l where l.id = k.location_id);
end;
$$;

-- p_add keeps the earlier views, so a person can also be scanned on another phone's camera.
drop function public.enroll_face(uuid, text, text, text, jsonb);
create function public.enroll_face(
  p_employee_id uuid, p_notice_version text, p_signed_name text, p_model text, p_samples jsonb,
  p_add boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  taken text;
  own_distance float8;
begin
  if not private.is_staff() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  -- One registration at a time, so the same face can't be saved twice at once.
  perform pg_advisory_xact_lock(hashtext('enroll_face'));
  perform 1 from public.employees
    where id = p_employee_id and status = 'active' for update;
  if not found then
    raise exception 'Active employee not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_samples) is distinct from 'array'
     or jsonb_array_length(p_samples) not between 3 and 10 then
    raise exception 'Expected 3 to 10 face samples' using errcode = '22023';
  end if;

  -- Averages the closest match of every view. Front views alone can miss the same
  -- person in different light.
  select e.first_name || ' ' || e.last_name || ' (' || e.employee_no || ')' into taken
    from (
      select t.employee_id,
        min(t.embedding operator(extensions.<->) (s.v ->> 'embedding')::extensions.vector(128)) as dist
      from jsonb_array_elements(p_samples) with ordinality s (v, n)
      cross join public.face_templates t
      where t.model = p_model and t.employee_id <> p_employee_id
      group by t.employee_id, s.n
    ) d
    join public.employees e on e.id = d.employee_id
    group by e.id
    having avg(d.dist) <= 0.45
    order by avg(d.dist)
    limit 1;
  if taken is not null then return jsonb_build_object('taken', taken); end if;

  if p_add then
    if not exists (select 1 from public.biometric_consents
                   where employee_id = p_employee_id and withdrawn_at is null) then
      raise exception 'No consent on file' using errcode = '22023';
    end if;
    if (select count(*) from public.face_templates where employee_id = p_employee_id) > 12 then
      return jsonb_build_object('error', 'full');
    end if;
    -- Or someone could put their own face on another person's record.
    select avg(d.dist) into own_distance from (
      select min(t.embedding operator(extensions.<->) (s.v ->> 'embedding')::extensions.vector(128)) as dist
      from jsonb_array_elements(p_samples) with ordinality s (v, n)
      cross join public.face_templates t
      where t.model = p_model and t.employee_id = p_employee_id
      group by s.n
    ) d;
    if own_distance is null or own_distance > 0.50 then return jsonb_build_object('error', 'different'); end if;
  else
    update public.biometric_consents set withdrawn_at = now()
      where employee_id = p_employee_id and withdrawn_at is null;
    delete from public.face_templates where employee_id = p_employee_id;

    insert into public.biometric_consents (employee_id, notice_version, signed_name, recorded_by)
      values (p_employee_id, p_notice_version, p_signed_name, auth.uid());
  end if;

  insert into public.face_templates (employee_id, model, pose, embedding)
    select p_employee_id, p_model, s ->> 'pose', (s ->> 'embedding')::extensions.vector(128)
    from jsonb_array_elements(p_samples) s;
  return '{}'::jsonb;
end;
$$;
revoke all on function public.enroll_face(uuid, text, text, text, jsonb, boolean) from public, anon;
grant execute on function public.enroll_face(uuid, text, text, text, jsonb, boolean) to authenticated;
