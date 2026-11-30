create table calendar_private.collage_photos (
  position integer primary key check (position > 0),
  jpeg bytea not null check (octet_length(jpeg) between 1 and 200000)
);
create function public.calendar_collage(photo_positions integer[] default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.calendar_member() then
    raise exception 'Esta cuenta no tiene acceso al calendario.' using errcode='42501';
  end if;
  if photo_positions is null then
    return coalesce((select jsonb_agg(position order by position) from calendar_private.collage_photos), '[]');
  end if;
  if cardinality(photo_positions) > 14 then
    raise exception 'Demasiadas fotos por solicitud.';
  end if;
  return coalesce((select jsonb_object_agg(position, encode(jpeg,'base64')) from calendar_private.collage_photos
    where position = any(photo_positions)), '{}');
end
$$;
revoke all on function public.calendar_collage(integer[]) from public, anon, authenticated;
grant execute on function public.calendar_collage(integer[]) to authenticated;
