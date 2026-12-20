-- moglifter online board. Paste this into Supabase > SQL Editor > New query, then press Run.
create table if not exists public.players (
  id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 32000),
  updated_at timestamptz not null default now()
);
alter table public.players enable row level security;
-- everyone can see the leaderboard
drop policy if exists "read board" on public.players;
create policy "read board" on public.players for select using (true);
-- each player can only add and change their own row, never someone else's
drop policy if exists "add own row" on public.players;
create policy "add own row" on public.players for insert to authenticated with check (id = auth.uid());
drop policy if exists "change own row" on public.players;
create policy "change own row" on public.players for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
-- let the website's roles use the table (the rules above still limit each player to their own row)
grant usage on schema public to anon, authenticated;
grant select on public.players to anon, authenticated;
grant insert, update on public.players to authenticated;
-- nobody can delete rows from the site
revoke delete on public.players from anon, authenticated;
