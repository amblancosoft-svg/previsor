-- Previsor · sincronización familiar. Pegar en Supabase › SQL Editor › Run.
-- Los datos solo se leen o escriben a través de dos funciones que exigen el código familiar.
create table if not exists previsor_items (
  family   text   not null,             -- hash SHA-256 del código familiar (el código no se guarda)
  store    text   not null,
  id       text   not null,
  data     jsonb,
  updated  bigint not null,             -- milisegundos, del dispositivo que hizo el cambio
  deleted  boolean not null default false,
  server_ts bigint not null default (extract(epoch from clock_timestamp()) * 1000)::bigint,
  primary key (family, store, id)
);
create index if not exists previsor_items_pull on previsor_items (family, server_ts);
alter table previsor_items enable row level security;   -- sin políticas: nadie accede directamente
revoke all on previsor_items from anon, authenticated;

create or replace function previsor_push(fam text, items jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; it jsonb;
begin
  if length(fam) <> 64 then raise exception 'código no válido'; end if;
  if jsonb_array_length(items) > 2000 then raise exception 'demasiados elementos'; end if;
  for it in select * from jsonb_array_elements(items) loop
    insert into previsor_items as p (family, store, id, data, updated, deleted)
    values (fam, it->>'store', it->>'id', it->'data', (it->>'updated')::bigint, coalesce((it->>'deleted')::boolean, false))
    on conflict (family, store, id) do update
      set data = excluded.data, updated = excluded.updated, deleted = excluded.deleted,
          server_ts = (extract(epoch from clock_timestamp()) * 1000)::bigint
      where p.updated < excluded.updated;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function previsor_pull(fam text, since bigint)
returns setof previsor_items language sql security definer set search_path = public as $$
  select * from previsor_items where family = fam and server_ts > since order by server_ts limit 5000;
$$;

grant execute on function previsor_push(text, jsonb) to anon;
grant execute on function previsor_pull(text, bigint) to anon;
