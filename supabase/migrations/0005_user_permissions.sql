-- Per-user permissions: a manager can let any other user do single admin
-- actions on stores and products. Managers always have every permission.
-- Additive: one new column, two helpers; the two "manage" policies are split per action.

alter table profiles
  add column permissions text[] not null default '{}',
  add constraint profiles_permissions_known check (
    permissions <@ array[
      'stores.add', 'stores.delete', 'stores.assign_area_rep',
      'products.add', 'products.toggle'
    ]::text[]
  );

-- True for managers, and for users who were given this permission.
create or replace function has_perm(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select role = 'manager' or p = any (permissions) from profiles where id = auth.uid()),
    false
  )
$$;

-- Ticket totals per store for the Stores admin tab. Area reps and store reps
-- can only read some tickets, so counting through RLS would under-count.
create or replace function store_ticket_counts()
returns table (store_id uuid, ticket_count bigint)
language sql stable security definer set search_path = public as $$
  select t.store_id, count(*)
  from tickets t
  where has_perm('stores.add') or has_perm('stores.delete') or has_perm('stores.assign_area_rep')
  group by t.store_id
$$;

revoke execute on function has_perm(text) from public, anon;
revoke execute on function store_ticket_counts() from public, anon;
grant execute on function has_perm(text) to authenticated;
grant execute on function store_ticket_counts() to authenticated;

-- Stores: one rule per action.
drop policy "manage stores" on stores;
create policy "add stores" on stores for insert to authenticated
  with check (has_perm('stores.add') and (area_rep_id is null or has_perm('stores.assign_area_rep')));
create policy "assign area reps" on stores for update to authenticated
  using (has_perm('stores.assign_area_rep')) with check (has_perm('stores.assign_area_rep'));
create policy "delete stores" on stores for delete to authenticated
  using (has_perm('stores.delete'));

-- Products: one rule per action. Deleting stays with managers.
drop policy "manage products" on product_models;
create policy "add products" on product_models for insert to authenticated
  with check (has_perm('products.add'));
create policy "toggle products" on product_models for update to authenticated
  using (has_perm('products.toggle')) with check (has_perm('products.toggle'));
create policy "delete products" on product_models for delete to authenticated
  using (app_role() = 'manager');

-- Signed-in users may only update the one column each permission is about,
-- so "assign area reps" can't rename a store and "toggle" can't rename a product.
-- (The app updates nothing else on these tables; server-side admin uses the service role.)
revoke update on stores, product_models from authenticated;
grant update (area_rep_id) on stores to authenticated;
grant update (active) on product_models to authenticated;
