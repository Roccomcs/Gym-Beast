-- Retire clothing and accessories without undoing historical gold debits.
delete from public.pet_goods where slot not in ('buddy','egg') or id = 'magic-wand';
alter table public.pet_goods drop constraint pet_goods_slot_check;
alter table public.pet_goods add check (slot in ('buddy','egg','biome'));
insert into public.pet_goods (id, price, slot) values
  ('biome:dragon', 180, 'biome'),
  ('biome:crocodile', 180, 'biome'),
  ('biome:bear', 180, 'biome'),
  ('biome:wolf', 180, 'biome'),
  ('biome:fox', 180, 'biome'),
  ('biome:axolotl', 180, 'biome'),
  ('biome:tiger', 180, 'biome'),
  ('biome:phoenix', 180, 'biome');

create or replace function public.strip_retired_pet_gear() returns trigger
language plpgsql set search_path = '' as $$
declare
  cleaned jsonb;
begin
  new.data := new.data - 'equipped' - 'petGear';
  if jsonb_typeof(new.data -> 'petOutfits') = 'object' then
    select coalesce(jsonb_object_agg(species, kept), '{}'::jsonb) into cleaned
      from jsonb_each(new.data -> 'petOutfits') as pet(species, slots)
      cross join lateral (
        select jsonb_object_agg(key, value) as kept
          from jsonb_each(case when jsonb_typeof(slots) = 'object' then slots else '{}'::jsonb end)
          where key in ('buddy','biome') and value <> '"magic-wand"'::jsonb
      ) as contents
      where kept is not null;
    new.data := jsonb_set(new.data, '{petOutfits}', cleaned);
  end if;
  return new;
end;
$$;

create or replace function public.validate_training_write() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  purchases jsonb;
  starter text;
  chosen text;
begin
  if new.kind = 'profile' then
    select coalesce(jsonb_agg(good order by good), '[]'::jsonb) into purchases
      from public.pet_purchases where owner = new.owner;
    starter := coalesce(old.data ->> 'starter', new.data ->> 'starter');
    chosen := new.data ->> 'companion';
    if starter is not null then
      if starter not in ('Dragón','Cocodrilo','Oso','Lobo') then raise exception 'Invalid starter'; end if;
      if chosen is null or (chosen <> starter and not purchases ? ('egg:' || chosen)) then
        raise exception 'Companion not owned';
      end if;
      new.data := jsonb_set(new.data,'{starter}',to_jsonb(starter));
    end if;
    if new.data ? 'petOutfits' then
      if jsonb_typeof(new.data -> 'petOutfits') is distinct from 'object' then raise exception 'Invalid outfits'; end if;
      if exists (
        select 1 from jsonb_each(new.data -> 'petOutfits') as outfit(species, slots)
        where jsonb_typeof(outfit.slots) is distinct from 'object'
          or (outfit.species is distinct from starter and not purchases ? ('egg:' || outfit.species))
      ) then raise exception 'Invalid outfit or companion not owned'; end if;
      if exists (
        select 1 from jsonb_each(new.data -> 'petOutfits') as outfit(species, slots)
        cross join lateral jsonb_each_text(outfit.slots) as entry(slot, good)
        left join public.pet_goods catalog on catalog.id = entry.good
        where entry.slot not in ('buddy','biome')
          or (entry.good is not null and (catalog.slot is distinct from entry.slot or not purchases ? entry.good))
      ) then raise exception 'Good not owned or invalid slot'; end if;
    end if;
    new.data := jsonb_set(new.data,'{purchases}',purchases);
  elsif new.kind in ('session','schedule') then
    if jsonb_typeof(new.data -> 'exercises') is distinct from 'array'
      or jsonb_typeof(new.data -> 'title') is distinct from 'string'
    then raise exception 'Invalid session or schedule'; end if;
  elsif new.kind = 'routine' then
    if jsonb_typeof(new.data -> 'days') is distinct from 'array'
      or jsonb_typeof(new.data -> 'name') is distinct from 'string'
    then raise exception 'Invalid routine'; end if;
  elsif new.kind = 'set' then
    if jsonb_typeof(new.data -> 'sessionId') is distinct from 'string'
      or jsonb_typeof(new.data -> 'exerciseId') is distinct from 'string'
      or jsonb_typeof(new.data -> 'done') is distinct from 'boolean'
      or jsonb_typeof(new.data -> 'reps') is distinct from 'number'
    then raise exception 'Invalid set'; end if;
    if (new.data ->> 'reps')::numeric not between 1 and (case when exists (
      select 1 from public.training_items s cross join lateral jsonb_array_elements(s.data->'exercises') e
      where s.owner=new.owner and s.kind='session' and s.id=new.data->>'sessionId'
        and e->>'id'=new.data->>'exerciseId' and e->>'measure'='seconds'
    ) then 86400 else 1000 end) then raise exception 'Invalid repetitions'; end if;
  end if;
  return new;
end;
$$;
revoke all on function public.validate_training_write() from public,anon,authenticated;

update public.training_items
set version = version + 1, updated_at = now()
where kind = 'profile' and (data ? 'equipped' or data ? 'petGear' or data ? 'petOutfits');
