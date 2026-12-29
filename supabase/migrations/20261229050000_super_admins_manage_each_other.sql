-- Super admins manage everyone, other super admins included. HR manages managers.
create or replace function private.can_manage(p_role text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(case private.staff_role()
    when 'super_admin' then p_role in ('super_admin', 'hr', 'manager')
    when 'hr' then p_role = 'manager' end, false);
$$;

-- Nobody can turn off their own account, so one super admin always stays active.
create or replace function public.set_staff_enabled(p_user_id uuid, p_enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- One at a time, so two super admins can't turn each other off at the same moment.
  perform pg_advisory_xact_lock(hashtext('staff_enabled'));
  update public.staff set disabled_at = case when p_enabled then null else now() end
    where user_id = p_user_id and user_id <> auth.uid() and private.can_manage(role);
  if not found then raise exception 'Not allowed' using errcode = '42501'; end if;
end;
$$;

-- People change their own password under My profile, which asks for the current one.
create or replace function public.require_password_change(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.staff set must_change_password = true
    where user_id = p_user_id and user_id <> auth.uid() and private.can_manage(role);
  if not found then raise exception 'Not allowed' using errcode = '42501'; end if;
end;
$$;
