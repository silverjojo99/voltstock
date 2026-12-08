alter table public.inventory_activity
  add column if not exists movement_type text,
  add column if not exists note text;

alter table public.inventory_activity
  drop constraint if exists inventory_activity_movement_type_check;

alter table public.inventory_activity
  add constraint inventory_activity_movement_type_check
  check (movement_type is null or movement_type in ('sale', 'stock_addition', 'return', 'adjustment'));

create or replace function public.audit_product_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  action_type text;
  action_note text;
begin
  if auth.uid() is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  action_type := nullif(current_setting('voltstock.movement_type', true), '');
  action_note := nullif(current_setting('voltstock.movement_note', true), '');

  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.updated_by := auth.uid();
    insert into public.inventory_activity (
      product_id, product_name, operation, after_data, actor_id, movement_type, note
    )
    values (
      new.id, new.name, tg_op, to_jsonb(new), auth.uid(),
      coalesce(action_type, 'stock_addition'), action_note
    );
    return new;
  elsif tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.updated_by := auth.uid();
    new.created_at := old.created_at;
    new.updated_at := now();
    insert into public.inventory_activity (
      product_id, product_name, operation, before_data, after_data, actor_id, movement_type, note
    )
    values (
      new.id, new.name, tg_op, to_jsonb(old), to_jsonb(new), auth.uid(),
      coalesce(action_type, 'adjustment'), action_note
    );
    return new;
  else
    insert into public.inventory_activity (
      product_id, product_name, operation, before_data, actor_id, movement_type
    )
    values (old.id, old.name, tg_op, to_jsonb(old), auth.uid(), 'adjustment');
    return old;
  end if;
end;
$$;

create or replace function public.apply_inventory_movement(
  p_product_id uuid,
  p_quantity integer,
  p_movement_type text,
  p_note text default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  stock_before integer;
  stock_after integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception 'Quantity must be a positive whole number';
  end if;
  if p_movement_type is null or p_movement_type not in ('sale', 'stock_addition', 'return', 'adjustment') then
    raise exception 'Unsupported inventory movement type';
  end if;

  select products.stock into stock_before
  from public.products
  where products.id = p_product_id
  for update;
  if not found then
    raise exception 'Product not found';
  end if;
  if p_movement_type = 'sale' and stock_before < p_quantity then
    raise exception 'Sale quantity exceeds available stock';
  end if;

  perform set_config('voltstock.movement_type', p_movement_type, true);
  perform set_config('voltstock.movement_note', coalesce(left(p_note, 250), ''), true);

  update public.products
  set stock = case
    when p_movement_type = 'sale' then stock - p_quantity
    else stock + p_quantity
  end
  where id = p_product_id
  returning stock into stock_after;

  return stock_after;
end;
$$;

revoke all on function public.apply_inventory_movement(uuid, integer, text, text) from public;
grant execute on function public.apply_inventory_movement(uuid, integer, text, text) to authenticated;

create or replace view public.inventory_stock_movements
with (security_invoker = true)
as
with stock_changes as (
  select
    id,
    product_id,
    product_name,
    actor_id,
    occurred_at,
    coalesce(before_data ->> 'sku', after_data ->> 'sku') as sku,
    coalesce(nullif(before_data ->> 'stock', '')::bigint, 0) as stock_before,
    coalesce(nullif(after_data ->> 'stock', '')::bigint, 0) as stock_after,
    coalesce(movement_type, 'adjustment') as movement_type,
    note
  from public.inventory_activity
)
select
  id,
  product_id,
  product_name,
  sku,
  case when stock_after > stock_before then 'in' else 'out' end as direction,
  abs(stock_after - stock_before) as quantity,
  stock_before,
  stock_after,
  actor_id,
  occurred_at,
  movement_type,
  note
from stock_changes
where stock_after <> stock_before;

grant select on public.inventory_stock_movements to authenticated;
