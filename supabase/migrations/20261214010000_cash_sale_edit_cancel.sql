create or replace function public.edit_cash_sale(
  p_entry_id bigint,
  p_description text,
  p_amount numeric,
  p_quantity integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  cash_entry public.cash_entries%rowtype;
  stock_before integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_description is null or length(btrim(p_description)) not between 1 and 200 then
    raise exception 'Description must be between 1 and 200 characters';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Amount must be greater than zero';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception 'Quantity must be a positive whole number';
  end if;

  select * into cash_entry
  from public.cash_entries
  where id = p_entry_id and entry_type = 'sale'
  for update;
  if not found then
    raise exception 'Product sale not found';
  end if;

  if p_quantity <> cash_entry.quantity then
    if cash_entry.product_id is null then
      raise exception 'Cannot adjust quantity because the product no longer exists';
    end if;

    select stock into stock_before
    from public.products
    where id = cash_entry.product_id
    for update;
    if not found then
      raise exception 'Product not found';
    end if;
    if p_quantity > cash_entry.quantity and stock_before < p_quantity - cash_entry.quantity then
      raise exception 'Sale quantity exceeds available stock';
    end if;

    perform set_config(
      'voltstock.movement_type',
      case when p_quantity > cash_entry.quantity then 'sale' else 'return' end,
      true
    );
    perform set_config('voltstock.movement_note', format('Cash sale %s edited', p_entry_id), true);

    update public.products
    set stock = stock + cash_entry.quantity - p_quantity
    where id = cash_entry.product_id;
  end if;

  update public.cash_entries
  set description = btrim(p_description),
      amount = p_amount,
      quantity = p_quantity
  where id = p_entry_id;
end;
$$;

create or replace function public.cancel_cash_sale(p_entry_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  cash_entry public.cash_entries%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select * into cash_entry
  from public.cash_entries
  where id = p_entry_id and entry_type = 'sale'
  for update;
  if not found then
    raise exception 'Product sale not found';
  end if;
  if cash_entry.product_id is null then
    raise exception 'Cannot cancel sale because the product no longer exists';
  end if;

  perform set_config('voltstock.movement_type', 'return', true);
  perform set_config('voltstock.movement_note', format('Cash sale %s cancelled', p_entry_id), true);

  update public.products
  set stock = stock + cash_entry.quantity
  where id = cash_entry.product_id;
  if not found then
    raise exception 'Product not found';
  end if;

  delete from public.cash_entries where id = p_entry_id;
end;
$$;

revoke all on function public.edit_cash_sale(bigint, text, numeric, integer) from public;
revoke all on function public.cancel_cash_sale(bigint) from public;
grant execute on function public.edit_cash_sale(bigint, text, numeric, integer) to authenticated;
grant execute on function public.cancel_cash_sale(bigint) to authenticated;
