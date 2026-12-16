-- 1. "Edit tickets" permission: holders (managers always) can change the store manager
--    name and the products of any ticket they can see, at any time. Every edit is logged.
-- 2. Quantity on each product line (one serial number per line). An out-of-warranty
--    charge is entered per unit; the line's charge_amount = unit_charge x quantity.
-- Additive: two new columns, two new functions; existing rows get quantity 1.

-- ---------------------------------------------------------------------------
-- Permission key and event kind
-- ---------------------------------------------------------------------------
alter table profiles drop constraint profiles_permissions_known;
alter table profiles add constraint profiles_permissions_known check (
  permissions <@ array[
    'stores.add', 'stores.delete', 'stores.assign_area_rep',
    'products.add', 'products.toggle', 'products.add_type',
    'tickets.review', 'tickets.edit'
  ]::text[]
);

alter table ticket_events drop constraint if exists ticket_events_kind_check;
alter table ticket_events add constraint ticket_events_kind_check
  check (kind in ('status', 'warranty', 'payment', 'edit'));

-- ---------------------------------------------------------------------------
-- Quantity and per-unit charge
-- ---------------------------------------------------------------------------
alter table ticket_items
  add column if not exists quantity int not null default 1,
  add column if not exists unit_charge numeric(12, 2);
alter table ticket_items drop constraint if exists ticket_items_quantity_check;
alter table ticket_items add constraint ticket_items_quantity_check check (quantity between 1 and 999);
alter table ticket_items drop constraint if exists ticket_items_unit_charge_check;
alter table ticket_items add constraint ticket_items_unit_charge_check check (unit_charge is null or unit_charge > 0);
-- Room to renumber products when a ticket is edited (positions move to 21..40, then back).
alter table ticket_items drop constraint if exists ticket_items_position_check;
alter table ticket_items add constraint ticket_items_position_check check (position between 1 and 40);

-- Existing charges were for one unit.
update ticket_items set unit_charge = charge_amount where charge_amount is not null and unit_charge is null;

-- Keep charge_amount = unit_charge x quantity. Rows written with only a total (older code,
-- the seed script) get their unit price worked out from it.
create or replace function ticket_item_line_charge() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.unit_charge is null and new.charge_amount is not null then
      new.unit_charge := round(new.charge_amount / new.quantity, 2);
    end if;
  elsif new.charge_amount is distinct from old.charge_amount and new.unit_charge is not distinct from old.unit_charge then
    new.unit_charge := case when new.charge_amount is null then null else round(new.charge_amount / new.quantity, 2) end;
  end if;
  new.charge_amount := case when new.unit_charge is null then null else new.unit_charge * new.quantity end;
  return new;
end $$;

drop trigger if exists ticket_items_line_charge on ticket_items;
create trigger ticket_items_line_charge
before insert or update of quantity, unit_charge, charge_amount on ticket_items
for each row execute function ticket_item_line_charge();

-- Item 1 is made by a trigger from the ticket row; create_ticket passes its quantity here.
create or replace function ticket_first_item() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into ticket_items (ticket_id, position, product_model_id, serial_no, issue_description, quantity,
                            under_warranty, charge_amount, resolution, replacement_serial_no)
  values (new.id, 1, new.product_model_id, new.serial_no, new.issue_description,
          coalesce(nullif(current_setting('app.first_item_quantity', true), '')::int, 1),
          new.under_warranty, new.charge_amount, new.resolution,
          case when new.resolution = 'replace' then new.replacement_serial_no end);
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Log a complaint. p_items: [{ product_model_id, serial_no, issue_description, quantity }]
-- Runs as the signed-in user, so the "create ticket" rules still decide who may.
-- ---------------------------------------------------------------------------
create or replace function create_ticket(p_store_id uuid, p_store_manager_name text, p_items jsonb)
returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
  n int;
  i int;
  it jsonb;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one product';
  end if;
  n := jsonb_array_length(p_items);
  if n > 20 then
    raise exception 'A ticket can hold up to 20 products';
  end if;
  if coalesce(trim(p_store_manager_name), '') = '' then
    raise exception 'Enter the store manager''s name';
  end if;

  for i in 0 .. n - 1 loop
    it := p_items -> i;
    if coalesce(it ->> 'product_model_id', '') = ''
       or coalesce(trim(it ->> 'serial_no'), '') = ''
       or coalesce(trim(it ->> 'issue_description'), '') = '' then
      raise exception 'Product %: choose the model and enter the serial number and the fault', i + 1;
    end if;
    if coalesce(it ->> 'quantity', '1') !~ '^\d{1,3}$' or coalesce(it ->> 'quantity', '1')::int not between 1 and 999 then
      raise exception 'Product %: quantity must be a whole number from 1 to 999', i + 1;
    end if;
  end loop;

  if exists (
    select 1 from jsonb_array_elements(p_items) e
    group by e ->> 'product_model_id', upper(trim(e ->> 'serial_no'))
    having count(*) > 1
  ) then
    raise exception 'The same serial number is listed twice';
  end if;

  it := p_items -> 0;
  perform set_config('app.first_item_quantity', coalesce(it ->> 'quantity', '1'), true);
  insert into tickets (store_id, product_model_id, serial_no, issue_description, store_manager_name, created_by)
  values (p_store_id, (it ->> 'product_model_id')::uuid, upper(trim(it ->> 'serial_no')),
          trim(it ->> 'issue_description'), trim(p_store_manager_name), auth.uid())
  returning id into v_id;
  perform set_config('app.first_item_quantity', '', true);

  for i in 1 .. n - 1 loop
    it := p_items -> i;
    insert into ticket_items (ticket_id, position, product_model_id, serial_no, issue_description, quantity)
    values (v_id, i + 1, (it ->> 'product_model_id')::uuid, upper(trim(it ->> 'serial_no')),
            trim(it ->> 'issue_description'), coalesce(it ->> 'quantity', '1')::int);
  end loop;

  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Warranty / charge for one product line. p_charge_amount is now the price of ONE unit.
-- ---------------------------------------------------------------------------
create or replace function set_item_charge(
  p_item_id uuid,
  p_under_warranty boolean,
  p_charge_amount numeric default null
) returns tickets
language plpgsql security definer set search_path = public as $$
declare
  t tickets;
  it ticket_items;
  v_label text;
  v_unit numeric := round(p_charge_amount, 2);
begin
  if p_under_warranty is null then
    raise exception 'Choose whether the unit is under warranty';
  end if;
  if not p_under_warranty and (p_charge_amount is null or p_charge_amount <= 0) then
    raise exception 'Enter the amount to charge the customer';
  end if;

  select * into it from ticket_items where id = p_item_id;
  if not found then
    raise exception 'Product not found on this ticket';
  end if;
  select * into t from tickets where id = it.ticket_id for update;
  if not can_review_store(t.store_id) then
    raise exception 'Only the area rep for this store or a manager can set warranty and charges';
  end if;
  if t.status in ('REJECTED', 'DELIVERED') then
    raise exception 'This ticket is closed';
  end if;

  -- Nothing changed: don't add a timeline entry.
  if it.under_warranty is not distinct from p_under_warranty
     and (p_under_warranty or it.unit_charge = v_unit) then
    return t;
  end if;

  update ticket_items set
    under_warranty = p_under_warranty,
    unit_charge = case when p_under_warranty then null else v_unit end
  where id = p_item_id;
  t := sync_ticket_charge(t.id);

  -- With several products, say which one the entry is about.
  if t.item_count > 1 then
    select m.model_code || ' ' || it.serial_no || ': ' into v_label from product_models m where m.id = it.product_model_id;
  end if;
  insert into ticket_events (ticket_id, actor_id, from_status, to_status, kind, note)
  values (
    t.id, auth.uid(), t.status, t.status, 'warranty',
    coalesce(v_label, '') ||
    case when p_under_warranty then 'Under warranty, no charge'
         when it.quantity > 1 then 'Out of warranty, charge Rs ' || fmt_rs(v_unit) || ' each x ' || it.quantity
                                   || ' = Rs ' || fmt_rs(v_unit * it.quantity)
         else 'Out of warranty, charge Rs ' || fmt_rs(v_unit) end
  );
  return t;
end $$;

-- ---------------------------------------------------------------------------
-- Edit a ticket: store manager name and its products.
-- p_items: the full new list, in order: [{ id?, product_model_id, serial_no, issue_description, quantity }]
--   with id    = change that product (its warranty decision and result are kept)
--   without id = add a product
--   a current product missing from the list is removed.
-- ---------------------------------------------------------------------------
create or replace function update_ticket(p_ticket_id uuid, p_store_manager_name text, p_items jsonb)
returns tickets
language plpgsql security definer set search_path = public as $$
declare
  t tickets;
  n int;
  i int;
  it jsonb;
  old_it ticket_items;
  v_id uuid;
  v_model text;
  v_name text := trim(coalesce(p_store_manager_name, ''));
  v_changes text[] := '{}';
  v_parts text[];
  v_ids uuid[] := '{}';
begin
  select * into t from tickets where id = p_ticket_id for update;
  if not found then
    raise exception 'Ticket not found';
  end if;
  -- Needs the permission, and the ticket must be one this user can see.
  if not has_perm('tickets.edit')
     or not (is_staff() or can_review_store(t.store_id) or (app_role() = 'rep' and t.store_id = app_store())) then
    raise exception 'You don''t have permission to edit this ticket';
  end if;

  if v_name = '' then
    raise exception 'Enter the store manager''s name';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'A ticket needs at least one product';
  end if;
  n := jsonb_array_length(p_items);
  if n > 20 then
    raise exception 'A ticket can hold up to 20 products';
  end if;
  for i in 0 .. n - 1 loop
    it := p_items -> i;
    if coalesce(it ->> 'product_model_id', '') = ''
       or coalesce(trim(it ->> 'serial_no'), '') = ''
       or coalesce(trim(it ->> 'issue_description'), '') = '' then
      raise exception 'Product %: choose the model and enter the serial number and the fault', i + 1;
    end if;
    if coalesce(it ->> 'quantity', '1') !~ '^\d{1,3}$' or coalesce(it ->> 'quantity', '1')::int not between 1 and 999 then
      raise exception 'Product %: quantity must be a whole number from 1 to 999', i + 1;
    end if;
    if coalesce(it ->> 'id', '') <> '' then
      if not exists (select 1 from ticket_items where id = (it ->> 'id')::uuid and ticket_id = p_ticket_id) then
        raise exception 'Product % is not on this ticket', i + 1;
      end if;
      v_ids := v_ids || (it ->> 'id')::uuid;
    end if;
  end loop;
  if (select count(distinct x) from unnest(v_ids) x) <> coalesce(array_length(v_ids, 1), 0) then
    raise exception 'The same product is listed twice';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    group by e ->> 'product_model_id', upper(trim(e ->> 'serial_no'))
    having count(*) > 1
  ) then
    raise exception 'The same serial number is listed twice';
  end if;

  if v_name <> t.store_manager_name then
    v_changes := v_changes || ('Reported by: ' || v_name);
  end if;

  -- Removed products.
  for old_it in select * from ticket_items where ticket_id = p_ticket_id and not (id = any (v_ids)) order by position loop
    select model_code into v_model from product_models where id = old_it.product_model_id;
    v_changes := v_changes || ('Removed ' || v_model || ' ' || old_it.serial_no);
    delete from ticket_items where id = old_it.id;
  end loop;

  -- Move the kept products out of the way, then write them back in the new order.
  update ticket_items set position = position + 20 where ticket_id = p_ticket_id;

  for i in 0 .. n - 1 loop
    it := p_items -> i;
    select model_code into v_model from product_models where id = (it ->> 'product_model_id')::uuid;
    if v_model is null then
      raise exception 'Product %: choose a product model from the list', i + 1;
    end if;
    if coalesce(it ->> 'id', '') = '' then
      insert into ticket_items (ticket_id, position, product_model_id, serial_no, issue_description, quantity)
      values (p_ticket_id, i + 1, (it ->> 'product_model_id')::uuid, upper(trim(it ->> 'serial_no')),
              trim(it ->> 'issue_description'), coalesce(it ->> 'quantity', '1')::int);
      v_changes := v_changes || ('Added ' || v_model || ' ' || upper(trim(it ->> 'serial_no'))
                                 || case when coalesce(it ->> 'quantity', '1')::int > 1 then ' x ' || (it ->> 'quantity') else '' end);
    else
      v_id := (it ->> 'id')::uuid;
      select * into old_it from ticket_items where id = v_id;
      v_parts := '{}';
      if old_it.product_model_id <> (it ->> 'product_model_id')::uuid then
        v_parts := v_parts || ('model ' || v_model);
      end if;
      if old_it.serial_no <> upper(trim(it ->> 'serial_no')) then
        v_parts := v_parts || ('serial ' || upper(trim(it ->> 'serial_no')));
      end if;
      if old_it.quantity <> coalesce(it ->> 'quantity', '1')::int then
        v_parts := v_parts || ('quantity ' || old_it.quantity || ' to ' || coalesce(it ->> 'quantity', '1'));
      end if;
      if old_it.issue_description <> trim(it ->> 'issue_description') then
        v_parts := array_append(v_parts, 'fault');
      end if;
      update ticket_items set
        position = i + 1,
        product_model_id = (it ->> 'product_model_id')::uuid,
        serial_no = upper(trim(it ->> 'serial_no')),
        issue_description = trim(it ->> 'issue_description'),
        quantity = coalesce(it ->> 'quantity', '1')::int
      where id = v_id;
      if array_length(v_parts, 1) > 0 then
        select model_code into v_model from product_models where id = old_it.product_model_id;
        v_changes := v_changes || (v_model || ' ' || old_it.serial_no || ': ' || array_to_string(v_parts, ', '));
      end if;
    end if;
  end loop;

  -- The ticket's own columns mirror the first product.
  update tickets tt set
    store_manager_name = v_name,
    product_model_id = i1.product_model_id,
    serial_no = i1.serial_no,
    issue_description = i1.issue_description,
    item_count = (select count(*) from ticket_items where ticket_id = p_ticket_id),
    all_serials = (select string_agg(serial_no, ' ' order by position) from ticket_items where ticket_id = p_ticket_id),
    updated_at = now()
  from ticket_items i1
  where tt.id = p_ticket_id and i1.ticket_id = p_ticket_id and i1.position = 1;

  -- Totals may change (quantity, removed products).
  if t.under_warranty is not null or exists (select 1 from ticket_items where ticket_id = p_ticket_id and under_warranty is not null) then
    t := sync_ticket_charge(p_ticket_id);
  else
    select * into t from tickets where id = p_ticket_id;
  end if;

  if array_length(v_changes, 1) > 0 then
    insert into ticket_events (ticket_id, actor_id, from_status, to_status, kind, note)
    values (p_ticket_id, auth.uid(), t.status, t.status, 'edit', 'Edited: ' || array_to_string(v_changes, '; '));
  end if;
  return t;
end $$;

-- Public QR page: the products on a ticket, now with quantity.
drop function if exists get_ticket_items_by_token(uuid);
create function get_ticket_items_by_token(p_token uuid)
returns table (
  "position" int,
  product_name text,
  model_code text,
  serial_no text,
  quantity int,
  resolution resolution_type,
  replacement_serial_no text
)
language sql stable security definer set search_path = public as $$
  select i.position, p.name, p.model_code, i.serial_no, i.quantity, i.resolution, i.replacement_serial_no
  from tickets t
  join ticket_items i on i.ticket_id = t.id
  join product_models p on p.id = i.product_model_id
  where t.verify_token = p_token
  order by i.position
$$;

-- ---------------------------------------------------------------------------
-- Grants and row-level security
-- ---------------------------------------------------------------------------
revoke execute on function ticket_item_line_charge() from public, anon, authenticated;
revoke execute on function update_ticket(uuid, text, jsonb) from public, anon;
revoke execute on function get_ticket_items_by_token(uuid) from public;
grant execute on function update_ticket(uuid, text, jsonb) to authenticated;
grant execute on function get_ticket_items_by_token(uuid) to anon, authenticated;

-- Whoever logged the complaint can still list more products while creating it;
-- warranty, charge and outcome are set only through the functions above.
alter policy "add ticket items" on ticket_items
  with check (
    position > 1
    and under_warranty is null and charge_amount is null and unit_charge is null
    and resolution is null and replacement_serial_no is null
    and exists (
      select 1 from tickets t
      where t.id = ticket_items.ticket_id and t.created_by = (select auth.uid()) and t.status = 'SUBMITTED'
    )
  );

notify pgrst, 'reload schema';
