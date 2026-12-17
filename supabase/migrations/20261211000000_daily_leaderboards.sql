-- Compass: accounts, official Daily Challenge results, leaderboards and streaks.
--
-- Security model
--  * Everyone (anon + authenticated) may READ profiles and the public columns of daily_results.
--    Guesses are never readable by clients: they would reveal the day's answers.
--  * Clients may only change their own display name. All result writes go through
--    submit_daily_result(), callable only by the service role (the submit-daily Edge Function),
--    which scores the attempt itself.

-- Profiles ------------------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (display_name ~ '^[A-Za-z0-9_ -]{3,20}$'),
  created_at timestamptz not null default now()
);

-- Names are unique regardless of case.
create unique index profiles_display_name_key on public.profiles (lower(display_name));

alter table public.profiles enable row level security;

create policy "Profiles are public" on public.profiles
  for select to anon, authenticated using (true);

create policy "Players rename themselves" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant update (display_name) on public.profiles to authenticated;

-- Default name for a new account: "Navigator-" + 10 hex chars (fits the 20-character limit).
create function public.default_display_name(p_user uuid) returns text
  language sql immutable
  as $$ select 'Navigator-' || substr(md5(p_user::text), 1, 10) $$;

-- Every new auth user gets a profile.
create function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, public.default_display_name(new.id))
  on conflict do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Daily results -------------------------------------------------------------------------------

create table public.daily_results (
  user_id uuid not null references public.profiles (id) on delete cascade,
  region text not null check (region in ('usa', 'world')),
  date date not null,
  generator_version int not null,
  guesses int[] not null check (cardinality(guesses) = 5),
  round_scores int[] not null check (cardinality(round_scores) = 5),
  total int not null check (total between 0 and 5000),
  drift_km int not null check (drift_km >= 0),
  completed_at timestamptz not null default now(),
  -- One official attempt per player, region and day; this order also serves streak lookups.
  primary key (user_id, region, date)
);

-- Leaderboard reads and rank counts: WHERE date = ? AND region = ? ORDER BY total DESC, completed_at.
create index daily_results_leaderboard on public.daily_results (date, region, total desc, completed_at);

alter table public.daily_results enable row level security;

create policy "Daily results are public" on public.daily_results
  for select to anon, authenticated using (true);

revoke all on public.daily_results from anon, authenticated;
grant select (user_id, region, date, total, round_scores, completed_at) on public.daily_results to anon, authenticated;

-- Streaks -------------------------------------------------------------------------------------

-- Consecutive UTC days ending today or yesterday with an official Daily in the region.
create function public.daily_streak(p_user uuid, p_region text) returns int
  language sql stable set search_path = ''
  as $$
  with days as (
    select r.date, row_number() over (order by r.date desc) as rn
    from public.daily_results r
    where r.user_id = p_user and r.region = p_region
  ), latest as (
    select max(date) as d from days
  )
  select count(*)::int
  from days, latest
  where latest.d >= (now() at time zone 'utc')::date - 1
    and days.date + (days.rn::int - 1) = latest.d
$$;

-- Submission (service role only) --------------------------------------------------------------

-- Records an already-scored attempt (first submission wins) and returns the official result,
-- rank and streak in one round trip.
create function public.submit_daily_result(
  p_user uuid,
  p_region text,
  p_date date,
  p_generator_version int,
  p_guesses int[],
  p_round_scores int[],
  p_total int,
  p_drift_km int
) returns jsonb
  language plpgsql security definer set search_path = ''
  as $$
declare
  inserted int;
  r public.daily_results;
begin
  -- Accounts created before this migration may lack a profile.
  insert into public.profiles (id, display_name)
  values (p_user, public.default_display_name(p_user))
  on conflict do nothing;

  insert into public.daily_results (user_id, region, date, generator_version, guesses, round_scores, total, drift_km)
  values (p_user, p_region, p_date, p_generator_version, p_guesses, p_round_scores, p_total, p_drift_km)
  on conflict (user_id, region, date) do nothing;
  get diagnostics inserted = row_count;

  select * into strict r from public.daily_results
  where user_id = p_user and region = p_region and date = p_date;

  return jsonb_build_object(
    'total', r.total,
    'roundScores', to_jsonb(r.round_scores),
    'rank', 1 + (
      select count(*) from public.daily_results d
      where d.date = p_date and d.region = p_region
        and (d.total > r.total or (d.total = r.total and d.completed_at < r.completed_at))
    ),
    'entries', (select count(*) from public.daily_results d where d.date = p_date and d.region = p_region),
    'streak', public.daily_streak(p_user, p_region),
    'alreadySubmitted', inserted = 0
  );
end;
$$;

revoke execute on function public.submit_daily_result(uuid, text, date, int, int[], int[], int, int) from public, anon, authenticated;
revoke execute on function public.daily_streak(uuid, text) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.submit_daily_result(uuid, text, date, int, int[], int[], int, int) to service_role;
grant execute on function public.daily_streak(uuid, text) to service_role;
