-- The scan now asks for blinks instead of a head turn, so side views are optional.
create or replace function public.kiosk_identify(p_token text, p_model text, p_samples jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.kiosks := private.kiosk(p_token);
  best record;
begin
  if k.id is null then return jsonb_build_object('error', 'device'); end if;
  if jsonb_typeof(p_samples) is distinct from 'array' or jsonb_array_length(p_samples) > 10
     or jsonb_array_length(p_samples) < 3
     or (select count(*) from jsonb_array_elements(p_samples) s where s ->> 'pose' = 'front') < 2 then
    raise exception 'Incomplete scan' using errcode = '22023';
  end if;

  select * into best from private.match_face(p_model, p_samples);
  if best.employee_id is null or best.front_avg > 0.45 or best.front_max > 0.50 or coalesce(best.side_max, 0) > 0.50
     or best.runner_up - best.front_avg < 0.05 then
    return jsonb_build_object('error', 'unknown');
  end if;
  return private.start_scan(k, best.employee_id, 'face', best.front_avg::real);
end;
$$;

-- It gave a name before the person was confirmed to be live, even for a photo.
drop function public.kiosk_recognise(text, text, jsonb);
