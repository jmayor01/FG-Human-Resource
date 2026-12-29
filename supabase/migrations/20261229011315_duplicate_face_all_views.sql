-- Finds an already registered face using all views, not only the front ones.
create or replace function public.enroll_face(
  p_employee_id uuid, p_notice_version text, p_signed_name text, p_model text, p_samples jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare taken text;
begin
  if not private.is_hr() then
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

  update public.biometric_consents set withdrawn_at = now()
    where employee_id = p_employee_id and withdrawn_at is null;
  delete from public.face_templates where employee_id = p_employee_id;

  insert into public.biometric_consents (employee_id, notice_version, signed_name, recorded_by)
    values (p_employee_id, p_notice_version, p_signed_name, auth.uid());
  insert into public.face_templates (employee_id, model, pose, embedding)
    select p_employee_id, p_model, s ->> 'pose', (s ->> 'embedding')::extensions.vector(128)
    from jsonb_array_elements(p_samples) s;
  return '{}'::jsonb;
end;
$$;
