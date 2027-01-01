-- Team profiles, phone-based invitations and server-enforced membership management.
create table if not exists public.business_invitations (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
 phone_last9 text not null check(phone_last9 ~ '^[0-9]{9}$'), role text not null check(role in ('admin','manager','staff')),
 status text not null default 'pending' check(status in ('pending','accepted','revoked','expired')),
 invited_by uuid not null references auth.users(id) on delete restrict, accepted_by uuid null references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), accepted_at timestamptz null, expires_at timestamptz not null default(now()+interval '14 days')
);
create unique index if not exists business_invitations_pending_phone_idx on public.business_invitations(business_id,phone_last9) where status='pending';
create index if not exists business_invitations_business_created_idx on public.business_invitations(business_id,created_at desc);
alter table public.business_invitations enable row level security;
drop policy if exists "Owners and admins can read invitations" on public.business_invitations;
create policy "Owners and admins can read invitations" on public.business_invitations for select to authenticated using((select private.has_business_role(business_id,array['owner','admin'])));
revoke all on public.business_invitations from anon,public; grant select on public.business_invitations to authenticated;
drop policy if exists "Members can read team profiles" on public.profiles;
drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read own and team profiles" on public.profiles for select to authenticated using((id=(select auth.uid())) or exists(select 1 from public.business_members viewer join public.business_members target on target.business_id=viewer.business_id where viewer.user_id=(select auth.uid()) and viewer.status='active' and target.user_id=profiles.id));
create index if not exists business_invitations_invited_by_idx on public.business_invitations(invited_by);
create index if not exists business_invitations_accepted_by_idx on public.business_invitations(accepted_by);

create or replace function public.create_business_invitation(p_business_id uuid,p_phone text,p_role text)
returns table(invitation_id uuid,phone_last9 text,invited_role text,expires_at timestamptz)
language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=(select auth.uid()); v_digits text; v_existing uuid;
begin
 if v_actor is null then raise exception 'Sign in before inviting a team member.'; end if;
 if not private.has_business_role(p_business_id,array['owner','admin']) then raise exception 'Only the business owner or an admin can invite team members.'; end if;
 if p_role not in ('admin','manager','staff') then raise exception 'Choose a valid team role.'; end if;
 if p_role='admin' and not private.has_business_role(p_business_id,array['owner']) then raise exception 'Only the business owner can invite an admin.'; end if;
 v_digits:=right(regexp_replace(coalesce(p_phone,''),'[^0-9]','','g'),9);
 if length(v_digits)<>9 then raise exception 'Enter a valid Ghana phone number.'; end if;
 if exists(select 1 from auth.users u join public.business_members bm on bm.user_id=u.id where bm.business_id=p_business_id and right(regexp_replace(coalesce(u.phone,''),'[^0-9]','','g'),9)=v_digits) then raise exception 'This phone number already belongs to an active business member.'; end if;
 update public.business_invitations set status='expired' where business_id=p_business_id and phone_last9=v_digits and status='pending' and expires_at<=now();
 select id into v_existing from public.business_invitations where business_id=p_business_id and phone_last9=v_digits and status='pending' and expires_at>now();
 if v_existing is not null then
 update public.business_invitations set role=p_role,invited_by=v_actor,created_at=now(),expires_at=now()+interval '14 days' where id=v_existing returning id,business_invitations.phone_last9,business_invitations.role,business_invitations.expires_at into invitation_id,phone_last9,invited_role,expires_at;
 else
 insert into public.business_invitations(business_id,phone_last9,role,invited_by) values(p_business_id,v_digits,p_role,v_actor) returning id,business_invitations.phone_last9,business_invitations.role,business_invitations.expires_at into invitation_id,phone_last9,invited_role,expires_at;
 end if; return next;
end; $$;
revoke all on function public.create_business_invitation(uuid,text,text) from public,anon; grant execute on function public.create_business_invitation(uuid,text,text) to authenticated;

create or replace function public.accept_business_invitations()
returns integer language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=(select auth.uid()); v_phone text; v_count integer:=0; r record; v_status text;
begin
 if v_actor is null then raise exception 'Sign in before accepting invitations.'; end if;
 select right(regexp_replace(coalesce(phone,''),'[^0-9]','','g'),9) into v_phone from auth.users where id=v_actor;
 if v_phone is null or length(v_phone)<>9 then return 0; end if;
 for r in select * from public.business_invitations where phone_last9=v_phone and status='pending' and expires_at>now() loop
  insert into public.business_members(business_id,user_id,role,status) values(r.business_id,v_actor,r.role,'active') on conflict(business_id,user_id) do nothing;
  update public.business_members set role=r.role,status='active' where business_id=r.business_id and user_id=v_actor and status='invited';
  select status into v_status from public.business_members where business_id=r.business_id and user_id=v_actor;
  if v_status='active' then
   update public.business_invitations set status='accepted',accepted_by=v_actor,accepted_at=now() where id=r.id;
   v_count:=v_count+1;
  else
   update public.business_invitations set status='revoked' where id=r.id;
  end if;
 end loop; return v_count;
end; $$;
revoke all on function public.accept_business_invitations() from public,anon; grant execute on function public.accept_business_invitations() to authenticated;

create or replace function public.manage_business_member(p_business_id uuid,p_member_id uuid,p_role text,p_status text)
returns void language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=(select auth.uid()); v_target_role text;
begin
 if v_actor is null then raise exception 'Sign in before managing team members.'; end if;
 if not private.has_business_role(p_business_id,array['owner','admin']) then raise exception 'Only the owner or an admin can manage team members.'; end if;
 if p_role not in ('admin','manager','staff') or p_status not in ('active','suspended') then raise exception 'Choose a valid role and member status.'; end if;
 if p_member_id=v_actor then raise exception 'You cannot change your own role or access status.'; end if;
 select role into v_target_role from public.business_members where id=p_member_id and business_id=p_business_id for update;
 if not found then raise exception 'Team member not found.'; end if;
 if v_target_role='owner' then raise exception 'The business owner role cannot be changed here.'; end if;
 if v_target_role='admin' and not private.has_business_role(p_business_id,array['owner']) then raise exception 'Only the owner can manage another admin.'; end if;
 if p_role='admin' and not private.has_business_role(p_business_id,array['owner']) then raise exception 'Only the owner can assign the admin role.'; end if;
 update public.business_members set role=p_role,status=p_status where id=p_member_id and business_id=p_business_id;
end; $$;
revoke all on function public.manage_business_member(uuid,uuid,text,text) from public,anon; grant execute on function public.manage_business_member(uuid,uuid,text,text) to authenticated;

create or replace function public.revoke_business_invitation(p_invitation_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_business_id uuid;
begin
 if (select auth.uid()) is null then raise exception 'Sign in first.'; end if;
 select business_id into v_business_id from public.business_invitations where id=p_invitation_id and status='pending';
 if v_business_id is null then raise exception 'Pending invitation not found.'; end if;
 if not private.has_business_role(v_business_id,array['owner','admin']) then raise exception 'Only the owner or an admin can revoke invitations.'; end if;
 update public.business_invitations set status='revoked' where id=p_invitation_id;
end; $$;
revoke all on function public.revoke_business_invitation(uuid) from public,anon; grant execute on function public.revoke_business_invitation(uuid) to authenticated;
