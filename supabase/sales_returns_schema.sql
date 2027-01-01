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
