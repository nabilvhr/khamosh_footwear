-- Users: the first sign-up becomes the owner; later sign-ups get a profile that is
-- inactive until the owner sets a role and location on the Users screen.

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare first_user boolean;
begin
  select not exists (select 1 from public.profiles) into first_user;
  insert into public.profiles (id, full_name, role, active)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    case when first_user then 'owner'::public.user_role else 'biller'::public.user_role end,
    first_user
  );
  return new;
end $$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Lets the login screen know whether to offer "create the owner account".
create or replace function public.has_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where role = 'owner')
$$;
grant execute on function public.has_owner() to anon, authenticated;

-- Profiles list needs the email for the Users screen. Only the owner gets rows back.
create or replace view public.v_users as
select p.id, p.full_name, p.role, p.location_id, p.active, p.created_at, u.email
from public.profiles p
join auth.users u on u.id = p.id
where public.app_role() = 'owner';

grant select on public.v_users to authenticated;
