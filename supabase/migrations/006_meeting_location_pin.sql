-- 006: Optional venue reference, without persisting Kakao Places search data.
-- Keep the existing user-authored location text. No backfill/geocoding of legacy
-- rows; SQL NULL means text-only. Existing meeting RLS/ownership is unchanged.
alter table public.meetings add column location_pin jsonb;

-- A manual pin is an independently selected map click, not a re-click of a
-- Kakao search result. Place-link stores ONLY the Kakao ID for linking. Exact
-- key sets prevent persisting search-derived labels, addresses, coords or URLs.
-- The browser must enforce independent selection; the DB cannot attest a click.
alter table public.meetings
  add constraint meetings_location_pin_check check (
    case
      when location_pin is null then true
      when jsonb_typeof(location_pin) is distinct from 'object' then false
      when location_pin->>'provider' is distinct from 'kakao' then false
      when location_pin->>'kind' = 'manual-pin' then
        case
          when jsonb_typeof(location_pin->'lat') = 'number'
            and jsonb_typeof(location_pin->'lng') = 'number'
            and location_pin - array['provider','kind','lat','lng'] = '{}'::jsonb
          then (location_pin->>'lat')::numeric between -90 and 90
            and (location_pin->>'lng')::numeric between -180 and 180
          else false
        end
      when location_pin->>'kind' = 'place-link' then
        case
          when jsonb_typeof(location_pin->'placeId') = 'string'
            and location_pin - array['provider','kind','placeId'] = '{}'::jsonb
          then char_length(location_pin->>'placeId') between 1 and 64
            and (location_pin->>'placeId') !~ '[^0-9]'
          else false
        end
      else false
    end
  );

comment on column public.meetings.location_pin is
  'Manual independently user-selected map coordinates, or Kakao place ID for URL linking only. Never store Kakao search response metadata.';

-- Older clients may not send location_pin during edits. If their free-text
-- location changed and the pin is unchanged, drop that stale pin/link. A
-- deliberately different, well-formed new pin/link may replace it; SQL NULL
-- explicitly clears it. An unrelated edit with unchanged text retains it.
create function public.meetings_clear_stale_location_pin()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.location is distinct from old.location
      and new.location_pin is not distinct from old.location_pin then
    new.location_pin := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.meetings_clear_stale_location_pin() from public, anon, authenticated;
create trigger meetings_clear_stale_location_pin
  before update of location on public.meetings
  for each row execute function public.meetings_clear_stale_location_pin();
