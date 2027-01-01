create table if not exists public.audit_logs (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 branch_id uuid null references public.branches(id) on delete set null,
 actor_id uuid not null references auth.users(id) on delete restrict,
 client_event_id uuid not null,
 action text not null check (length(action) between 1 and 80),
 entity_type text not null check (length(entity_type) between 1 and 60),
 entity_id text null,
 summary text not null check (length(summary) between 1 and 240),
 metadata jsonb not null default '{}'::jsonb,
 occurred_at timestamptz not null,
 created_at timestamptz not null default now(),
 constraint audit_logs_business_event_unique unique (business_id, client_event_id)
);
create index if not exists audit_logs_business_time_idx on public.audit_logs (business_id, occurred_at desc);
create index if not exists audit_logs_branch_time_idx on public.audit_logs (business_id, branch_id, occurred_at desc);
create index if not exists audit_logs_entity_idx on public.audit_logs (business_id, entity_type, entity_id);
alter table public.audit_logs enable row level security;
drop policy if exists "Active business members can read audit logs" on public.audit_logs;
create policy "Active business members can read audit logs" on public.audit_logs for select to authenticated using ((select private.is_business_member(business_id)));
drop policy if exists "Members can append their own audit logs" on public.audit_logs;
create policy "Members can append their own audit logs" on public.audit_logs for insert to authenticated with check (
 actor_id = (select auth.uid()) and (select private.is_business_member(business_id))
 and (branch_id is null or exists (select 1 from public.branches b where b.id = branch_id and b.business_id = audit_logs.business_id))
);
revoke all on public.audit_logs from anon, public;
grant select, insert on public.audit_logs to authenticated;
create index if not exists audit_logs_actor_id_idx on public.audit_logs (actor_id);
create index if not exists audit_logs_branch_id_idx on public.audit_logs (branch_id);
