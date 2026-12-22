-- moglifter sync across devices. Paste this into Supabase > SQL Editor > New query, then press Run. Run it once.
-- Each person's log is stored under a hash of their private sync code. The table itself is locked:
-- the website can only reach it through the two functions below, and only with the right code.
create table if not exists public.sync (
  key_hash text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.sync enable row level security;
revoke all on public.sync from anon, authenticated;

create or replace function public.sync_get(k text) returns jsonb
language sql stable security definer set search_path = public as $$
  select data from public.sync
  where length(k) >= 20 and key_hash = encode(sha256(convert_to(k, 'UTF8')), 'hex');
$$;

create or replace function public.sync_put(k text, d jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if length(k) < 20 then raise exception 'sync code too short'; end if;
  if pg_column_size(d) > 1500000 then raise exception 'sync data too large'; end if;
  insert into public.sync (key_hash, data, updated_at)
  values (encode(sha256(convert_to(k, 'UTF8')), 'hex'), d, now())
  on conflict (key_hash) do update set data = excluded.data, updated_at = now();
end $$;

revoke all on function public.sync_get(text) from public, anon;
revoke all on function public.sync_put(text, jsonb) from public, anon;
grant execute on function public.sync_get(text) to authenticated;
grant execute on function public.sync_put(text, jsonb) to authenticated;
