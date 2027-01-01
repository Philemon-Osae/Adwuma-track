-- Ensure every newly created business receives its owner membership and main branch.
-- The trigger is intentionally restricted to authenticated owner-created businesses.

create or replace function private.setup_new_business_workspace()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or auth.uid() <> new.owner_id then
    raise exception 'A business must be created by its authenticated owner.';
  end if;

  insert into public.business_members (business_id, user_id, role, status)
  values (new.id, new.owner_id, 'owner', 'active')
  on conflict (business_id, user_id) do nothing;

  insert into public.branches (business_id, name, code, is_main, is_active)
  values (new.id, 'Main branch', 'MAIN', true, true)
  on conflict (business_id, code) do nothing;

  return new;
end;
$$;

revoke all on function private.setup_new_business_workspace() from public, anon, authenticated;

drop trigger if exists on_business_created_setup on public.businesses;
create trigger on_business_created_setup
after insert on public.businesses
for each row execute function private.setup_new_business_workspace();
