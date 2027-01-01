-- Adwuma Track supplier directory and accounts-payable cloud sync.
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  client_ref uuid not null,
  name text not null check (length(trim(name)) >= 2),
  phone text, location text, note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint suppliers_business_client_ref_key unique (business_id, client_ref),
  constraint suppliers_id_business_key unique (id, business_id)
);
create table if not exists public.supplier_purchases (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  supplier_id uuid not null,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit text not null default 'piece',
  unit_cost numeric(14,2) not null check (unit_cost >= 0),
  total_cost numeric(14,2) not null check (total_cost >= 0),
  amount_paid numeric(14,2) not null check (amount_paid >= 0),
  balance_due numeric(14,2) not null check (balance_due >= 0),
  payment_status text not null check (payment_status in ('paid','part_paid','unpaid')),
  note text, idempotency_key uuid not null,
  created_by uuid references auth.users(id) on delete set null,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint supplier_purchases_supplier_business_fk foreign key (supplier_id,business_id) references public.suppliers(id,business_id),
  constraint supplier_purchases_business_idempotency_key unique (business_id,idempotency_key)
);
create table if not exists public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  supplier_id uuid not null,
  amount numeric(14,2) not null check (amount > 0),
  payment_method text not null check (payment_method in ('cash','momo')),
  note text, idempotency_key uuid not null,
  created_by uuid references auth.users(id) on delete set null,
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint supplier_payments_supplier_business_fk foreign key (supplier_id,business_id) references public.suppliers(id,business_id),
  constraint supplier_payments_business_idempotency_key unique (business_id,idempotency_key)
);
create index if not exists supplier_purchases_supplier_time_idx on public.supplier_purchases(business_id,supplier_id,occurred_at desc);
create index if not exists supplier_payments_supplier_time_idx on public.supplier_payments(business_id,supplier_id,paid_at desc);
alter table public.suppliers enable row level security;
alter table public.supplier_purchases enable row level security;
alter table public.supplier_payments enable row level security;
revoke all on public.suppliers,public.supplier_purchases,public.supplier_payments from anon,authenticated;
grant select,insert,update on public.suppliers to authenticated;
grant select,insert on public.supplier_purchases to authenticated;
grant select,insert on public.supplier_payments to authenticated;
drop policy if exists "Members can read suppliers" on public.suppliers;
create policy "Members can read suppliers" on public.suppliers for select to authenticated using (private.is_business_member(business_id));
drop policy if exists "Managers can create suppliers" on public.suppliers;
create policy "Managers can create suppliers" on public.suppliers for insert to authenticated with check (private.has_business_role(business_id,array['owner','admin','manager']) and created_by=(select auth.uid()));
drop policy if exists "Managers can update suppliers" on public.suppliers;
create policy "Managers can update suppliers" on public.suppliers for update to authenticated using (private.has_business_role(business_id,array['owner','admin','manager'])) with check (private.has_business_role(business_id,array['owner','admin','manager']));
drop policy if exists "Members can read supplier purchases" on public.supplier_purchases;
create policy "Members can read supplier purchases" on public.supplier_purchases for select to authenticated using (private.is_business_member(business_id));
drop policy if exists "Managers can create supplier purchases" on public.supplier_purchases;
create policy "Managers can create supplier purchases" on public.supplier_purchases for insert to authenticated with check (private.has_business_role(business_id,array['owner','admin','manager']) and created_by=(select auth.uid()));
drop policy if exists "Members can read supplier payments" on public.supplier_payments;
create policy "Members can read supplier payments" on public.supplier_payments for select to authenticated using (private.is_business_member(business_id));
drop policy if exists "Managers can create supplier payments" on public.supplier_payments;
create policy "Managers can create supplier payments" on public.supplier_payments for insert to authenticated with check (private.has_business_role(business_id,array['owner','admin','manager']) and created_by=(select auth.uid()));
