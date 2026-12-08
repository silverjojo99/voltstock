alter table public.products
  add column if not exists barcode text,
  add column if not exists purchase_price numeric(12, 2);

alter table public.products
  drop constraint if exists products_purchase_price_check;

alter table public.products
  add constraint products_purchase_price_check
  check (purchase_price is null or purchase_price >= 0);

create unique index if not exists products_barcode_unique_idx
  on public.products (barcode)
  where barcode is not null;
