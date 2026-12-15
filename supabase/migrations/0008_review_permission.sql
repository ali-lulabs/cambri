-- Ticket review as a permission: a manager can let a support user or an area rep
-- review (approve / reject, set warranty and charges, record payment) tickets of
-- EVERY store. Without it nothing changes: managers review everything and an
-- area rep reviews the stores assigned to them. Store reps can never review.
-- Additive: one new permission key, one new helper, one widened helper.

alter table profiles drop constraint profiles_permissions_known;
alter table profiles add constraint profiles_permissions_known check (
  permissions <@ array[
    'stores.add', 'stores.delete', 'stores.assign_area_rep',
    'products.add', 'products.toggle', 'products.add_type',
    'tickets.review'
  ]::text[]
);

-- True for managers, and for the area rep assigned to the store.
-- (This is what can_review_store() meant until now.)
create or replace function covers_store(p_store uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(app_role() = 'manager', false)
      or (app_role() = 'area_rep'
          and exists (select 1 from stores s where s.id = p_store and s.area_rep_id = auth.uid()))
$$;

revoke execute on function covers_store(uuid) from public, anon;
grant execute on function covers_store(uuid) to authenticated;

-- Logging a ticket stays as it was: an area rep only for the stores assigned to them,
-- even when they may review every store.
alter policy "area rep create ticket" on tickets
  with check (
    app_role() in ('area_rep', 'manager')
    and covers_store(store_id)
    and created_by = (select auth.uid())
    and status = 'SUBMITTED'
  );

-- Who may review a store's tickets. Used by the review functions (transition_ticket,
-- set_item_charge, set_ticket_charge, payments) and by the "staff read tickets" policy,
-- so an area rep with the permission also sees every store's tickets.
create or replace function can_review_store(p_store uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select covers_store(p_store)
      or coalesce(app_role() in ('support', 'area_rep') and has_perm('tickets.review'), false)
$$;

notify pgrst, 'reload schema';
