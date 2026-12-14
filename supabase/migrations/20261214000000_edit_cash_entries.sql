drop policy if exists "Authenticated users can edit manual cash entries" on public.cash_entries;
create policy "Authenticated users can edit manual cash entries"
  on public.cash_entries for update to authenticated
  using (entry_type in ('repair', 'service', 'other_income', 'expense'))
  with check (entry_type in ('repair', 'service', 'other_income', 'expense'));

grant update (entry_type, description, amount) on public.cash_entries to authenticated;
