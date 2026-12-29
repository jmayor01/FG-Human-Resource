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
  if best.employee_id is null or best.front_max > 0.45 or best.runner_up - best.front_avg < 0.05 then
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
  if best.employee_id is null or best.front_max > 0.45 or best.side_max > 0.50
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
