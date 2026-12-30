-- Additive: region-only meetings use the exact selected official name. No existing rows are rewritten.
create or replace function public.ieum_validate_meeting_region()
returns trigger language plpgsql security definer set search_path='' as $$
declare official_name text;
begin
  if new.region_code is null then
    if tg_op='INSERT' then
      -- Authenticated app requests must supply a code; privileged import/test
      -- fixtures may preserve old records without inventing a region.
      if auth.uid() is not null then raise exception 'Select an official meeting region' using errcode='23514'; end if;
    elsif new.location is distinct from old.location or old.region_code is not null then
      raise exception 'Select an official meeting region before changing location' using errcode='23514';
    end if;
    return new;
  end if;
  select r.name into official_name from public.meeting_region_catalog r where r.code = new.region_code;
  if official_name is null or (new.location <> official_name and (
     left(new.location,char_length(official_name)+3) <> official_name || ' · '
     or char_length(btrim(substr(new.location,char_length(official_name)+4))) = 0)) then
    raise exception 'Meeting region code and location must match the official selection' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.ieum_validate_meeting_region() from public, anon, authenticated;
