-- moglifter workout-day messages: only needed if the Plan tab says "The daily check isn't scheduled in Supabase yet".
-- Paste into Supabase > SQL Editor > New query, then press Run. It has no secrets in it.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
select cron.schedule('moglifter-push', '*/10 * * * *',
  $$select net.http_post(url:='https://mynkgydhvqcoktwrvogi.supabase.co/functions/v1/moglifter-push', headers:='{"Content-Type":"application/json"}'::jsonb, body:='{"op":"run"}'::jsonb)$$);
