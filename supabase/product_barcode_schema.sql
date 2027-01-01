-- Adwuma Track: optional product barcode support
alter table public.products add column if not exists barcode text;
create unique index if not exists products_business_barcode_unique
  on public.products (business_id, barcode)
  where barcode is not null and length(btrim(barcode)) > 0;
