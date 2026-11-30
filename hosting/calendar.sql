create schema if not exists calendar_private;
revoke all on schema calendar_private from public, anon, authenticated;
create table calendar_private.members(slot integer primary key check(slot in (0,1)), email text unique not null check(email=lower(email)), name text not null);
create table calendar_private.settings(singleton boolean primary key default true check(singleton), value jsonb not null);
create table calendar_private.days(demo boolean not null, day integer not null check(day between 1 and 24), value jsonb not null, primary key(demo,day));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('calendar-photos','calendar-photos',false,6000000,array['image/jpeg']);

create function public.calendar_member() returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from calendar_private.members m join auth.users u on lower(u.email)=m.email where u.id=auth.uid() and u.email_confirmed_at is not null)
$$;
revoke all on function public.calendar_member() from public, anon, authenticated;
grant execute on function public.calendar_member() to authenticated;
create policy calendar_photo_read on storage.objects for select to authenticated
using (bucket_id='calendar-photos' and (select public.calendar_member()));
create function public.calendar_can_upload_photo(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from calendar_private.days d
    join calendar_private.members m on m.slot = (d.value->>'giver')::integer
    join auth.users u on lower(u.email)=m.email
    where not d.demo and u.id=auth.uid() and u.email_confirmed_at is not null
      and object_name ~ ('^real/' || d.day || '/[0-9a-f-]{36}[.]jpg$')
  )
$$;
revoke all on function public.calendar_can_upload_photo(text) from public, anon, authenticated;
grant execute on function public.calendar_can_upload_photo(text) to authenticated;
create policy calendar_photo_insert on storage.objects for insert to authenticated
with check (bucket_id='calendar-photos' and public.calendar_can_upload_photo(name));

create function public.calendar_api(action text, demo boolean default false, n integer default null, payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me integer;
  d date := (now() at time zone 'Europe/Madrid')::date;
  today integer := greatest(0,least(24,d-date '2026-11-30'));
  cfg jsonb;
  item jsonb;
  first_slot integer;
  locked_slot integer;
  picked jsonb;
begin
  demo := coalesce(demo,false);
  select m.slot into me from calendar_private.members m join auth.users u on lower(u.email)=m.email where u.id=auth.uid() and u.email_confirmed_at is not null;
  if me is null then raise exception 'Esta cuenta no tiene acceso al calendario.' using errcode='42501'; end if;
  if demo then raise exception 'El modo de prueba ya está cerrado. Recarga la página.' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(20261224);
  select value into cfg from calendar_private.settings;
  select ((value->>'giver')::integer+day-1)%2 into locked_slot
    from calendar_private.days as days where days.demo=calendar_api.demo order by day limit 1;
  first_slot := coalesce(locked_slot,(cfg->>'first')::integer);
  if action='state' then
    return jsonb_build_object('me',me,'users',(select jsonb_agg(jsonb_build_object('id',slot,'name',name) order by slot) from calendar_private.members),
      'settings',case when me=0 then cfg || jsonb_build_object('first',first_slot) end,'firstLocked',locked_slot is not null,
      'today',today,'date',d,'preview',demo,'records',coalesce((select jsonb_agg(value order by day) from calendar_private.days as days
      where days.demo=calendar_api.demo and (calendar_api.demo or day<=today)), '[]'::jsonb));
  elsif action='settings' then
    if me<>0 then raise exception 'Solo Ernest puede cambiar la configuración.' using errcode='42501'; end if;
    if jsonb_typeof(payload->'first') is distinct from 'number' or (payload->>'first')::numeric not in (0,1)
      or jsonb_typeof(payload->'count') is distinct from 'number' or (payload->>'count') !~ '^[1-6]$'
      or jsonb_typeof(payload->'missions') is distinct from 'array' or jsonb_typeof(payload->'categories') is distinct from 'array' then
      raise exception 'Revisa la configuración.';
    end if;
    if jsonb_array_length(payload->'missions') not between (payload->>'count')::integer and 200
      or jsonb_array_length(payload->'categories') not between 1 and 200
      or exists(select 1 from jsonb_array_elements(payload->'missions') m where
      coalesce(length(m->>'id'),0) not between 1 and 80 or coalesce(length(trim(m->>'text')),0) not between 1 and 300
      or coalesce(length(trim(m->>'category')),0) not between 1 and 40 or not (payload->'categories' ? (m->>'category')))
      or (select count(distinct m->>'id') from jsonb_array_elements(payload->'missions') m) <> jsonb_array_length(payload->'missions')
      or (select count(distinct c) from jsonb_array_elements_text(payload->'categories') c) <> jsonb_array_length(payload->'categories') then
      raise exception 'Revisa las misiones y sus categorías.';
    end if;
    if locked_slot is not null and (payload->>'first')::integer <> locked_slot then raise exception 'El primer turno ya está fijado.'; end if;
    if demo then payload := payload || jsonb_build_object('first',cfg->'first');
    elsif locked_slot is not null then payload := payload || jsonb_build_object('first',locked_slot); end if;
    update calendar_private.settings set value=payload where singleton = true;
    return '{"ok":true}'::jsonb;
  end if;
  if action is null or action not in ('day','patch') or n is null or n not between 1 and 24 or (not demo and n>today) then
    raise exception 'Este día todavía guarda su sorpresa.' using errcode='42501';
  end if;
  select value into item from calendar_private.days as days where days.demo=calendar_api.demo and day=n;
  if item is null then
    with pool as materialized (
      select m, random() as roll, coalesce(array_position(array(select jsonb_array_elements_text(cfg->'categories')),m->>'category'),201) as category
      from jsonb_array_elements(cfg->'missions') m
    ), ranked as (
      select *, row_number() over(partition by category order by roll) as position from pool
    )
    select jsonb_agg(m) into picked from (
      select m from ranked order by (position<>1), case when position=1 then category else 0 end, roll limit (cfg->>'count')::integer
    ) chosen;
    item := jsonb_build_object('day',n,'giver',(first_slot+n-1)%2,'missions',picked,'done','[]'::jsonb,'message','','photo',null);
    insert into calendar_private.days values(demo,n,item);
  end if;
  if action='day' then return item; end if;
  if payload ? 'done' then
    if (item->>'giver')::integer=me then raise exception 'Las misiones las completa quien recibe.' using errcode='42501'; end if;
    if jsonb_typeof(payload->'done') is distinct from 'array' or exists(select 1 from jsonb_array_elements_text(payload->'done') id
      where not exists(select 1 from jsonb_array_elements(item->'missions') m where m->>'id'=id)) then raise exception 'Misión no válida.'; end if;
    item := jsonb_set(item,'{done}',(select coalesce(jsonb_agg(distinct id),'[]') from jsonb_array_elements_text(payload->'done') id));
  end if;
  if payload ? 'message' then
    if (item->>'giver')::integer<>me then raise exception 'La dedicatoria la escribe quien regala.' using errcode='42501'; end if;
    if jsonb_typeof(payload->'message') is distinct from 'string' or length(payload->>'message')>3000 then raise exception 'Dedicatoria no válida.'; end if;
    item := jsonb_set(item,'{message}',payload->'message');
  end if;
  if payload ? 'photo' then
    if (item->>'giver')::integer<>me then raise exception 'La foto la sube quien regala.' using errcode='42501'; end if;
    if not exists(select 1 from storage.objects where bucket_id='calendar-photos' and name=payload->>'photo'
      and owner_id=auth.uid()::text and name like (case when demo then 'demo' else 'real' end)||'/'||n||'/%') then raise exception 'Foto no válida.'; end if;
    item := jsonb_set(item,'{photo}',payload->'photo');
  end if;
  update calendar_private.days as days set value=item where days.demo=calendar_api.demo and day=n;
  return item;
end
$$;
revoke all on function public.calendar_api(text,boolean,integer,jsonb) from public, anon, authenticated;
grant execute on function public.calendar_api(text,boolean,integer,jsonb) to authenticated;

insert into calendar_private.settings(value) values ($settings${"first":0,"count":3,"categories":["Cariño","Risas","Movimiento"],"missions":[{"id":"1","text":"Di «te quiero» de cuatro formas diferentes","category":"Cariño"},{"id":"2","text":"Da cinco abrazos, sin prisa","category":"Cariño"},{"id":"3","text":"Cuenta tu recuerdo favorito de los dos","category":"Cariño"},{"id":"4","text":"Da un beso de película","category":"Cariño"},{"id":"5","text":"Baila durante treinta segundos sin música","category":"Risas"},{"id":"6","text":"Haz tu mejor imitación de un personaje","category":"Risas"},{"id":"7","text":"Inventa un piropo navideño","category":"Risas"},{"id":"8","text":"Canta el estribillo de un villancico","category":"Risas"},{"id":"9","text":"Haz cinco flexiones (¡a tu manera!)","category":"Movimiento"},{"id":"10","text":"Haz diez sentadillas","category":"Movimiento"},{"id":"11","text":"Aguanta diez segundos sobre una pierna","category":"Movimiento"},{"id":"12","text":"Da una vuelta por la habitación como un reno","category":"Movimiento"}]}$settings$::jsonb);
