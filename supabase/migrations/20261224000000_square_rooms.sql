-- No public table API. Only the server's secret/service role may read or mutate rooms.
create table if not exists public.square_rooms (
  code text primary key check (code ~ '^s-[a-f0-9]{20}$'),
  version integer not null check (version >= 0),
  state jsonb not null check (jsonb_typeof(state) = 'object'),
  expires_at timestamptz not null
);
alter table public.square_rooms enable row level security;
revoke all on public.square_rooms from public, anon, authenticated;
grant select, insert, update, delete on public.square_rooms to service_role;
create index if not exists square_rooms_expiry on public.square_rooms(expires_at);

-- Bounded creation with an advisory transaction lock. Prune expired rooms
-- during creation and prevent unbounded growth in the anonymous beta.
create or replace function public.square_create_room(p_row jsonb)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(724518220);
  delete from public.square_rooms where expires_at <= now();
  if (select count(*) from public.square_rooms) >= 10000 then
    raise exception 'room capacity reached';
  end if;
  insert into public.square_rooms(code,version,state,expires_at)
  values (p_row->>'code',(p_row->>'version')::integer,p_row->'state',(p_row->>'expires_at')::timestamptz)
  on conflict (code) do nothing;
  return found;
end;
$$;
revoke all on function public.square_create_room(jsonb) from public, anon, authenticated;
grant execute on function public.square_create_room(jsonb) to service_role;
