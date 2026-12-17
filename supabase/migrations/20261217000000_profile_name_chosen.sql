-- Tracks whether a player has chosen their own leaderboard name, so the app can ask exactly once
-- after first sign-in. New accounts still get a unique default name (see handle_new_user).
--
-- The flag is maintained by the database, not the client: clients may only update display_name
-- (column grant), and this trigger marks the name as chosen whenever display_name is written.

alter table public.profiles add column name_chosen boolean not null default false;

-- Existing accounts that already changed their name don't need to be asked.
update public.profiles set name_chosen = (display_name <> public.default_display_name(id));

create function public.mark_name_chosen() returns trigger
  language plpgsql set search_path = ''
  as $$
begin
  new.name_chosen := true;
  return new;
end;
$$;

-- "of display_name" fires only when the column is in the UPDATE's SET list.
create trigger profiles_mark_name_chosen
  before update of display_name on public.profiles
  for each row execute function public.mark_name_chosen();
