-- Supabase API roles need table grants even when RLS is enabled.
grant usage on schema public to anon, authenticated;

revoke all on table public.profiles from anon;
revoke all on table public.activities from anon;
revoke all on table public.health_metrics from anon;
revoke all on table public.garmin_connections from anon;

grant select, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.activities to authenticated;
grant select, insert on table public.health_metrics to authenticated;
grant select, insert, update on table public.garmin_connections to authenticated;
