-- Adwuma Track customer directory cloud-sync support.
-- client_ref maps a device-local customer ID to one customer per business.
-- PostgreSQL unique indexes allow multiple NULL client_ref values for legacy rows.
alter table public.customers add column if not exists client_ref text;
create unique index if not exists customers_business_client_ref_key
  on public.customers (business_id, client_ref);
