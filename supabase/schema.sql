-- Ruleaza in Supabase SQL Editor. Adminul NU primeste bypass peste izolarea datelor.
create extension if not exists pgcrypto;
create table if not exists public.profiles(id uuid primary key references auth.users(id) on delete cascade, display_name text, role text not null default 'user' check(role in ('admin','user')), created_at timestamptz default now());
create table if not exists public.activities(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, source text not null default 'garmin', external_activity_id text, sport text not null, name text not null, started_at timestamptz not null, duration_seconds int not null default 0, distance_m numeric(12,2), calories int, avg_heart_rate int, elevation_gain_m numeric(10,2), raw_summary jsonb not null default '{}'::jsonb, created_at timestamptz default now(), unique(user_id,source,external_activity_id));
create table if not exists public.health_metrics(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, metric_type text not null, measured_at timestamptz not null, value_numeric numeric(12,3), unit text, source text not null default 'garmin');
create table if not exists public.garmin_connections(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, provider text not null check(provider in ('garmin_personal','garmin_business')), status text not null default 'pending', token_ciphertext text, refresh_token_ciphertext text, token_expires_at timestamptz, unique(user_id,provider));

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles(id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

alter table public.garmin_connections
  add column if not exists oauth_state_hash text,
  add column if not exists oauth_code_verifier text,
  add column if not exists oauth_redirect_uri text,
  add column if not exists scopes text[],
  add column if not exists last_sync_at timestamptz;

alter table public.profiles enable row level security; alter table public.activities enable row level security; alter table public.health_metrics enable row level security; alter table public.garmin_connections enable row level security;

drop policy if exists "profile own read" on public.profiles;
drop policy if exists "profile own update" on public.profiles;
drop policy if exists "activities own all" on public.activities;
drop policy if exists "metrics own read" on public.health_metrics;
drop policy if exists "metrics own insert" on public.health_metrics;
drop policy if exists "garmin own read" on public.garmin_connections;
drop policy if exists "garmin own insert" on public.garmin_connections;
drop policy if exists "garmin own update" on public.garmin_connections;

create policy "profile own read" on public.profiles for select using(auth.uid()=id);
create policy "profile own update" on public.profiles for update using(auth.uid()=id) with check(auth.uid()=id);
create policy "activities own all" on public.activities for all using(auth.uid()=user_id) with check(auth.uid()=user_id);
create policy "metrics own read" on public.health_metrics for select using(auth.uid()=user_id);
create policy "metrics own insert" on public.health_metrics for insert with check(auth.uid()=user_id);
create policy "garmin own read" on public.garmin_connections for select using(auth.uid()=user_id);
create policy "garmin own insert" on public.garmin_connections for insert with check(auth.uid()=user_id);
create policy "garmin own update" on public.garmin_connections for update using(auth.uid()=user_id) with check(auth.uid()=user_id);
-- Nu adauga politici admin care permit citirea datelor altor utilizatori.
-- Tokenurile Garmin se cripteaza/decripteaza numai pe server; nu expune service_role key.
