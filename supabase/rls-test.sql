-- Run this in the Supabase SQL Editor as an admin only for setup verification.
-- Create two real auth users before running the checks below.

with target_users as (
  select id from auth.users order by created_at limit 2
),
inserted as (
  insert into public.activities (user_id, sport, name, started_at, duration_seconds, distance_m, calories)
  select id,
         case when row_number() over () = 1 then 'Alergare' else 'Ciclism' end,
         case when row_number() over () = 1 then 'RLS test run A' else 'RLS test ride B' end,
         now(),
         1800,
         5000,
         300
  from target_users
  returning id, user_id
)
select * from inserted;

-- These checks are descriptive: the browser session must never use the service_role key.
select 'RLS test row count:' as label, count(*) as visible_rows from public.activities;
