alter table public.stock_movements
  drop constraint if exists stock_movements_movement_type_check;
alter table public.stock_movements
  add constraint stock_movements_movement_type_check
  check (movement_type = any (array[
    'purchase','sale','opening_stock','damage','adjustment_increase',
    'adjustment_decrease','transfer_in','transfer_out','sale_return'
  ]::text[]));

create or replace function private.apply_stock_movement()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_delta numeric(14,3);
  v_track_stock boolean;
begin
  select p.track_stock into v_track_stock
  from public.products p
  where p.business_id = new.business_id and p.id = new.product_id;

  if not found then raise exception 'Product does not belong to this business'; end if;
  if not v_track_stock then return new; end if;

  v_delta := case
    when new.movement_type in ('purchase','opening_stock','adjustment_increase','transfer_in','sale_return') then new.quantity_in_base
    when new.movement_type in ('sale','damage','adjustment_decrease','transfer_out') then -new.quantity_in_base
    else 0
  end;

  insert into public.stock_balances (business_id, branch_id, product_id, quantity_on_hand)
  values (new.business_id, new.branch_id, new.product_id, 0)
  on conflict (business_id, branch_id, product_id) do nothing;

  update public.stock_balances
  set quantity_on_hand = quantity_on_hand + v_delta, updated_at = now()
  where business_id = new.business_id and branch_id = new.branch_id and product_id = new.product_id
    and quantity_on_hand + v_delta >= 0;

  if not found then
    raise exception 'Insufficient stock for product % at branch %', new.product_id, new.branch_id
      using errcode = '23514';
  end if;
  return new;
end;
$function$;


-- Durable cloud records for item-level sales returns.
-- Safe to re-run. Return stock movements remain in stock_movements as the inventory ledger.
do $block$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.branches'::regclass
      and conname = 'branches_business_id_id_unique'
  ) then
    alter table public.branches
      add constraint branches_business_id_id_unique unique (business_id, id);
  end if;
end
$block$;

-- Preserve the original local sale-item ordering when restoring returns.
alter table public.sale_items add column if not exists line_index integer;

create table if not exists public.sale_returns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  sale_id uuid not null references public.sales(id) on delete cascade,
  sale_item_id uuid not null references public.sale_items(id) on delete restrict,
  line_index integer not null check (line_index >= 0),
  product_id uuid not null references public.products(id) on delete restrict,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  refund_amount numeric(14,2) not null check (refund_amount >= 0),
  reason text not null default '' check (length(reason) <= 240),
  refund_method text not null check (refund_method in ('cash', 'momo', 'credit_adjustment')),
  refund_status text not null check (refund_status in ('refund_due', 'debt_adjusted_locally')),
  created_by uuid not null references auth.users(id),
  idempotency_key uuid not null,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint sale_returns_business_idempotency_key_unique unique (business_id, idempotency_key),
  constraint sale_returns_branch_same_business_fk
    foreign key (business_id, branch_id) references public.branches (business_id, id)
);

create index if not exists sale_returns_business_time_idx
  on public.sale_returns (business_id, occurred_at desc);
create index if not exists sale_returns_sale_idx
  on public.sale_returns (business_id, sale_id, occurred_at);

alter table public.sale_returns enable row level security;
revoke all on public.sale_returns from anon, public;
grant select, insert on public.sale_returns to authenticated;

drop policy if exists "Members can read business sale returns" on public.sale_returns;
create policy "Members can read business sale returns"
  on public.sale_returns for select to authenticated
  using (private.is_business_member(business_id));

drop policy if exists "Members can record business sale returns" on public.sale_returns;
create policy "Members can record business sale returns"
  on public.sale_returns for insert to authenticated
  with check (
    private.is_business_member(business_id)
    and created_by = (select auth.uid())
    and exists (
      select 1 from public.sales s
      where s.id = sale_id and s.business_id = sale_returns.business_id
    )
    and exists (
      select 1 from public.sale_items si
      where si.id = sale_item_id
        and si.sale_id = sale_returns.sale_id
        and si.business_id = sale_returns.business_id
        and si.product_id = sale_returns.product_id
    )
  );
