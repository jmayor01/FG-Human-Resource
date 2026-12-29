-- One picture from the attendance camera with each face record, so HR can see who was there.
create table public.attendance_photos (
  attendance_id uuid primary key references public.attendance (id) on delete cascade,
  jpeg bytea not null check (octet_length(jpeg) <= 100000),
  taken_at timestamptz not null default now()
);
create index on public.attendance_photos (taken_at);
alter table public.attendance_photos enable row level security;
revoke all on public.attendance_photos from anon, authenticated;
grant select on public.attendance_photos to authenticated;
create policy "staff read attendance photos" on public.attendance_photos
  for select to authenticated using ((select private.is_staff()));

-- Null for anything that isn't a small JPEG. A bad picture must not stop someone's record.
create function private.jpeg(p_base64 text) returns bytea
language plpgsql immutable set search_path = '' as $$
declare picture bytea;
begin
  if p_base64 is null or length(p_base64) > 133000 then return null; end if;
  picture := decode(p_base64, 'base64');
  return case when substring(picture from 1 for 3) = '\xffd8ff'::bytea then picture end;
exception when others then return null;
end;
$$;
revoke all on function private.jpeg(text) from public;

-- Same as before, and also saves the picture and removes those older than 60 days.
drop function public.kiosk_record(text, uuid, text);
create function public.kiosk_record(p_token text, p_scan_id uuid, p_kind text, p_photo text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.kiosks := private.kiosk(p_token);
  s private.scans;
  state record;
  old_store uuid;
  new_id uuid;
  picture bytea;
begin
  if k.id is null then return jsonb_build_object('error', 'device'); end if;
  update private.scans set used_at = now()
    where id = p_scan_id and kiosk_id = k.id and used_at is null and created_at > now() - interval '1 minute'
    returning * into s;
  if s.id is null then return jsonb_build_object('error', 'expired'); end if;
  -- One at a time per employee, so two devices cannot both pass the check below.
  perform 1 from public.employees where id = s.employee_id and status = 'active' for update;
  if not found then return jsonb_build_object('error', 'expired'); end if;

  select * into state from private.attendance_state(s.employee_id);
  old_store := private.last_store(s.employee_id);
  if state.wait or p_kind is null
    or (p_kind = 'move' and (state.next_kind <> 'out' or old_store = k.location_id))
    or (p_kind <> 'move' and p_kind <> state.next_kind) then
    return jsonb_build_object('error', 'duplicate', 'at', state.last_at);
  end if;

  -- The PIN is spent here, not when typed, so cancelling doesn't waste it.
  if s.method = 'pin' then
    update private.override_pins o set used_at = now()
      from public.staff st
      where o.user_id = s.authorized_by and st.user_id = o.user_id and st.disabled_at is null
        and o.used_at is null and o.expires_at > now() - interval '1 minute';
    if not found then return jsonb_build_object('error', 'expired'); end if;
  end if;

  if p_kind = 'move' then
    insert into public.attendance
        (employee_id, kind, location_id, kiosk_id, method, face_distance, authorized_by, reason)
      select s.employee_id, 'out', old_store, k.id, s.method, s.face_distance, s.authorized_by,
        concat_ws('. ', s.reason, 'Moved to ' || l.name)
      from public.locations l where l.id = k.location_id;
  end if;
  -- Both records of a move have the same time, so created_at has to keep them in order.
  insert into public.attendance
      (employee_id, kind, location_id, kiosk_id, method, face_distance, authorized_by, reason, created_at)
    values (s.employee_id, case p_kind when 'move' then 'in' else p_kind end, k.location_id, k.id, s.method, s.face_distance,
      s.authorized_by, s.reason, now() + case p_kind when 'move' then interval '1 millisecond' else interval '0' end)
    returning id into new_id;
  picture := case when s.method = 'face' then private.jpeg(p_photo) end;
  if picture is not null then
    insert into public.attendance_photos (attendance_id, jpeg) values (new_id, picture);
    delete from public.attendance_photos where taken_at < now() - interval '60 days';
  end if;
  return jsonb_build_object('at', now(), 'minutes',
    case when p_kind in ('out', 'move') then private.minutes_between(state.last_at, now()) end);
end;
$$;
revoke all on function public.kiosk_record(text, uuid, text, text) from public;
grant execute on function public.kiosk_record(text, uuid, text, text) to anon, authenticated;
