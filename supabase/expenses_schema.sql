-- Adwuma Track expense cloud-sync schema.
-- Safe to re-run against the current Adwuma Track database.

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  description text not null check (length(btrim(description)) > 0),
  category text not null default 'Other',
  amount numeric(14,2) not null check (amount > 0),
  payment_method text not null check (payment_method in ('cash', 'momo')),
  note text,
  created_by uuid not null references auth.users(id),
  idempotency_key uuid not null,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint expenses_business_idempotency_key_unique unique (business_id, idempotency_key)
);

-- Ensure a branch can only be attached to an expense from the same business.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.branches'::regclass
      and conname = 'branches_business_id_id_unique'
  ) then
    alter table public.branches
      add constraint branches_business_id_id_unique unique (business_id, id);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.expenses'::regclass
      and conname = 'expenses_branch_same_business_fk'
  ) then
    alter table public.expenses
      add constraint expenses_branch_same_business_fk
      foreign key (business_id, branch_id)
      references public.branches (business_id, id);
  end if;
end
$$;

alter table public.expenses enable row level security;
grant select, insert on public.expenses to authenticated;

drop policy if exists "Members can read business expenses" on public.expenses;
create policy "Members can read business expenses"
  on public.expenses for select to authenticated
  using (private.is_business_member(business_id));

drop policy if exists "Members can record business expenses" on public.expenses;
create policy "Members can record business expenses"
  on public.expenses for insert to authenticated
  with check (
    private.is_business_member(business_id)
    and created_by = (select auth.uid())
  );
