alter table public.profiles add column if not exists avatar_url text default '';

create or replace function public.handle_new_somoy_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_handle text;
  fallback_handle text;
begin
  requested_handle := lower(regexp_replace(coalesce(new.raw_user_meta_data->>'username', ''), '[^a-zA-Z0-9_]', '', 'g'));
  fallback_handle := lower(regexp_replace(split_part(new.email, '@', 1), '[^a-zA-Z0-9]', '', 'g')) || '_' || left(new.id::text, 4);
  insert into public.profiles (id, display_name, username, bio, avatar_url)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), split_part(new.email, '@', 1)),
    coalesce(nullif(requested_handle, ''), fallback_handle),
    'Hey there! I am using RBR Chat.',
    coalesce(new.raw_user_meta_data->>'avatar_url', '')
  )
  on conflict (id) do update
    set display_name = excluded.display_name,
        username = coalesce(nullif(excluded.username, ''), public.profiles.username),
        updated_at = now();
  return new;
end;
$$;
