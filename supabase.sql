-- Pega esto en Supabase > SQL Editor > Run (una sola vez).
-- Crea una tabla propia: no toca las de otras apps del mismo proyecto.
create table gato_items (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null,
  kind text not null,
  data jsonb not null,
  updated_at timestamptz not null,
  deleted boolean not null default false,
  server_ts timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);
create index gato_items_cambios on gato_items (user_id, server_ts);

alter table gato_items enable row level security;
create policy "solo mis datos del gato" on gato_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on gato_items from anon;
grant select, insert, update, delete on gato_items to authenticated;

-- Marca la hora del servidor y no deja que una versión vieja pise una nueva.
create function gato_touch() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then return null; end if;
  new.server_ts := clock_timestamp();
  return new;
end $$;
create trigger gato_touch before insert or update on gato_items
  for each row execute function gato_touch();
