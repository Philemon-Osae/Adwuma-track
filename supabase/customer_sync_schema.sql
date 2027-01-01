-- Adwuma Track customer directory cloud-sync support.
-- client_ref maps a device-local customer ID to one customer per business.
-- The partial unique index permits legacy cloud customers with NULL client_ref.
alter table public.customers add column if not exists client_ref text;
create unique index if not exists customers_business_client_ref_key
  on public.customers (business_id, client_ref)
  where client_ref is not null;
