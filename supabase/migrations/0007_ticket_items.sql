-- A ticket can hold several products. Each one is a row in ticket_items with its own
-- model, serial number, fault, warranty/charge and outcome (repaired or replaced).
-- The ticket still moves through review, pickup and return as one.
--
-- The old columns on tickets stay and are kept in step, so lists and reports keep working:
--   product_model_id, serial_no, issue_description  = the first product
--   under_warranty  = false if any product is out of warranty, else null if any is undecided, else true
--   charge_amount   = total of the products' charges (payment is still recorded once per ticket)
--   resolution      = 'replace' only when every product was replaced, else 'repair'

create table ticket_items (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references tickets (id) on delete cascade,
  position int not null check (position between 1 and 20),
  product_model_id uuid not null references product_models (id),
  serial_no text not null check (length(trim(serial_no)) > 0),
  issue_description text not null check (length(trim(issue_description)) > 0),
  under_warranty boolean,
  charge_amount numeric(12, 2) check (charge_amount is null or charge_amount > 0),
  resolution resolution_type,
  replacement_serial_no text,
  unique (ticket_id, position),
  constraint item_charge_matches_warranty check (
    (under_warranty is distinct from false and charge_amount is null)
    or (under_warranty = false and charge_amount is not null)
  ),
  constraint item_replacement_has_serial check (
    (resolution = 'replace') = (replacement_serial_no is not null)
    or (resolution is null and replacement_serial_no is null)
  )
);
create index ticket_items_product_idx on ticket_items (product_model_id);

alter table tickets
  add column item_count int not null default 1,
  -- Every serial number on the ticket, space separated, for searching.
  add column all_serials text;

-- Existing tickets: their one product becomes item 1.
insert into ticket_items (ticket_id, position, product_model_id, serial_no, issue_description,
                          under_warranty, charge_amount, resolution, replacement_serial_no)
select id, 1, product_model_id, serial_no, issue_description,
       under_warranty, charge_amount, resolution,
       case when resolution = 'replace' then coalesce(nullif(trim(replacement_serial_no), ''), '-') end
from tickets;
update tickets set all_serials = serial_no;

-- ---------------------------------------------------------------------------
-- Triggers that keep tickets and ticket_items in step
-- ---------------------------------------------------------------------------

-- A new ticket row always gets item 1 from its own columns (also covers the seed script).
create or replace function ticket_first_item() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into ticket_items (ticket_id, position, product_model_id, serial_no, issue_description,
                            under_warranty, charge_amount, resolution, replacement_serial_no)
  values (new.id, 1, new.product_model_id, new.serial_no, new.issue_description,
          new.under_warranty, new.charge_amount, new.resolution,
          case when new.resolution = 'replace' then new.replacement_serial_no end);
  return new;
end $$;

create trigger tickets_first_item
after insert on tickets for each row execute function ticket_first_item();

create or replace function ticket_item_added() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update tickets t set
    item_count = (select count(*) from ticket_items i where i.ticket_id = new.ticket_id),
    all_serials = (select string_agg(i.serial_no, ' ' order by i.position) from ticket_items i where i.ticket_id = new.ticket_id)
  where t.id = new.ticket_id;
  return new;
end $$;

create trigger ticket_items_after_insert
after insert on ticket_items for each row execute function ticket_item_added();

-- "1,500" or "1,500.50"
create or replace function fmt_rs(n numeric) returns text
language sql immutable as $$
  select case when n = trunc(n) then to_char(n, 'FM999,999,999,990') else to_char(n, 'FM999,999,999,990.00') end
$$;

-- Recompute the ticket's warranty summary and charge total from its items.
create or replace function sync_ticket_charge(p_ticket_id uuid) returns tickets
language plpgsql security definer set search_path = public as $$
declare
  t tickets;
  v_uw boolean;
  v_total numeric;
begin
  select case when bool_or(under_warranty = false) then false
              when bool_or(under_warranty is null) then null
              else true end,
         sum(charge_amount)
    into v_uw, v_total
  from ticket_items where ticket_id = p_ticket_id;

  update tickets set
    under_warranty = v_uw,
    charge_amount = case when v_uw = false then v_total end,
    payment_received_at = case when v_uw = false then payment_received_at end,
    payment_received_by = case when v_uw = false then payment_received_by end,
    updated_at = now()
  where id = p_ticket_id
  returning * into t;
  return t;
end $$;

-- ---------------------------------------------------------------------------
-- Log a complaint with one or more products, all or nothing.
-- Runs as the signed-in user, so the existing "create ticket" rules still decide who may.
-- p_items: [{ "product_model_id": uuid, "serial_no": text, "issue_description": text }, ...]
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
  end loop;

  if exists (
    select 1 from jsonb_array_elements(p_items) e
    group by e ->> 'product_model_id', upper(trim(e ->> 'serial_no'))
    having count(*) > 1
  ) then
    raise exception 'The same serial number is listed twice';
  end if;

  it := p_items -> 0;
  insert into tickets (store_id, product_model_id, serial_no, issue_description, store_manager_name, created_by)
  values (p_store_id, (it ->> 'product_model_id')::uuid, upper(trim(it ->> 'serial_no')),
          trim(it ->> 'issue_description'), trim(p_store_manager_name), auth.uid())
  returning id into v_id;

  for i in 1 .. n - 1 loop
    it := p_items -> i;
    insert into ticket_items (ticket_id, position, product_model_id, serial_no, issue_description)
    values (v_id, i + 1, (it ->> 'product_model_id')::uuid, upper(trim(it ->> 'serial_no')), trim(it ->> 'issue_description'));
  end loop;

  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Warranty / charge for one product. Same people and rules as before.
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
     and (p_under_warranty or it.charge_amount = round(p_charge_amount, 2)) then
    return t;
  end if;

  update ticket_items set
    under_warranty = p_under_warranty,
    charge_amount = case when p_under_warranty then null else round(p_charge_amount, 2) end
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
         else 'Out of warranty, charge Rs ' || fmt_rs(round(p_charge_amount, 2)) end
  );
  return t;
end $$;

-- Kept for tickets with one product (and for app versions from before this migration).
create or replace function set_ticket_charge(
  p_ticket_id uuid,
  p_under_warranty boolean,
  p_charge_amount numeric default null
) returns tickets
language plpgsql security definer set search_path = public as $$
declare
  v_items uuid[];
begin
  select array_agg(id) into v_items from ticket_items where ticket_id = p_ticket_id;
  if v_items is null then
    raise exception 'Ticket not found';
  end if;
  if array_length(v_items, 1) > 1 then
    raise exception 'This ticket has several products. Set warranty for each one.';
  end if;
  return set_item_charge(v_items[1], p_under_warranty, p_charge_amount);
end $$;

-- ---------------------------------------------------------------------------
-- Status changes. New optional p_outcomes for the plant step:
--   [{ "item_id": uuid, "resolution": "repair" | "replace", "replacement_serial": text }, ...]
-- With it, p_to may be REPAIRED or REPLACED; the ticket ends up REPLACED only if
-- every product was replaced. Without it the old behaviour applies (one product).
-- ---------------------------------------------------------------------------
drop function transition_ticket(uuid, ticket_status, text, uuid, text);

create function transition_ticket(
  p_ticket_id uuid,
  p_to ticket_status,
  p_note text default null,
  p_dispatcher_id uuid default null,
  p_replacement_serial text default null,
  p_outcomes jsonb default null
) returns tickets
language plpgsql security definer set search_path = public as $$
declare
  t tickets;
  v_from ticket_status;
  v_to ticket_status := p_to;
  allowed ticket_status[];
  it ticket_items;
  o jsonb;
  v_note text := nullif(trim(p_note), '');
  v_summary text;
begin
  select * into t from tickets where id = p_ticket_id for update;
  if not found then
    raise exception 'Ticket not found';
  end if;
  v_from := t.status;

  -- Review belongs to the store's area rep (or a manager); every later step to support (or a manager).
  if p_to in ('APPROVED', 'REJECTED') then
    if not can_review_store(t.store_id) then
      raise exception 'Only the area rep for this store or a manager can review this request';
    end if;
  elsif not is_staff() then
    raise exception 'Only the support team can update this step';
  end if;

  allowed := case t.status
    when 'SUBMITTED'         then array['APPROVED', 'REJECTED']::ticket_status[]
    when 'APPROVED'          then array['PICKUP_SCHEDULED']::ticket_status[]
    when 'PICKUP_SCHEDULED'  then array['PICKED_UP']::ticket_status[]
    when 'PICKED_UP'         then array['RECEIVED_AT_PLANT']::ticket_status[]
    when 'RECEIVED_AT_PLANT' then array['REPAIRED', 'REPLACED']::ticket_status[]
    when 'REPAIRED'          then array['RETURN_SCHEDULED']::ticket_status[]
    when 'REPLACED'          then array['RETURN_SCHEDULED']::ticket_status[]
    when 'RETURN_SCHEDULED'  then array['DELIVERED']::ticket_status[]
    else array[]::ticket_status[]
  end;

  if not (p_to = any (allowed)) then
    raise exception 'Cannot move ticket from % to %', t.status, p_to;
  end if;

  if p_to = 'APPROVED' and exists (select 1 from ticket_items where ticket_id = p_ticket_id and under_warranty is null) then
    raise exception 'Choose whether each unit is under warranty before approving';
  end if;
  if p_to = 'REJECTED' and v_note is null then
    raise exception 'A reason is required to reject';
  end if;
  if p_to in ('PICKUP_SCHEDULED', 'RETURN_SCHEDULED') and p_dispatcher_id is null then
    raise exception 'Choose a dispatcher';
  end if;

  if p_to in ('REPAIRED', 'REPLACED') then
    if p_outcomes is null then
      if p_to = 'REPAIRED' then
        update ticket_items set resolution = 'repair', replacement_serial_no = null where ticket_id = p_ticket_id;
      else
        if t.item_count > 1 then
          raise exception 'Choose repaired or replaced for each product';
        end if;
        if coalesce(trim(p_replacement_serial), '') = '' then
          raise exception 'Enter the replacement unit serial number';
        end if;
        update ticket_items set resolution = 'replace', replacement_serial_no = upper(trim(p_replacement_serial))
        where ticket_id = p_ticket_id;
      end if;
    else
      for it in select * from ticket_items where ticket_id = p_ticket_id order by position loop
        select e into o from jsonb_array_elements(p_outcomes) e where e ->> 'item_id' = it.id::text limit 1;
        if o is null or coalesce(o ->> 'resolution', '') not in ('repair', 'replace') then
          raise exception 'Choose repaired or replaced for each product';
        end if;
        if o ->> 'resolution' = 'replace' and coalesce(trim(o ->> 'replacement_serial'), '') = '' then
          raise exception 'Enter the replacement serial number for %', it.serial_no;
        end if;
        update ticket_items set
          resolution = (o ->> 'resolution')::resolution_type,
          replacement_serial_no = case when o ->> 'resolution' = 'replace' then upper(trim(o ->> 'replacement_serial')) end
        where id = it.id;
      end loop;
    end if;

    v_to := case when exists (select 1 from ticket_items where ticket_id = p_ticket_id and resolution = 'repair')
                 then 'REPAIRED' else 'REPLACED' end;

    -- With several products the timeline says what happened to each.
    if t.item_count > 1 then
      select string_agg(
               m.model_code || ' ' || i.serial_no || ': ' ||
               case when i.resolution = 'replace' then 'replaced with ' || i.replacement_serial_no else 'repaired' end,
               '; ' order by i.position)
        into v_summary
      from ticket_items i join product_models m on m.id = i.product_model_id
      where i.ticket_id = p_ticket_id;
      v_note := concat_ws(' · ', v_summary, v_note);
    end if;
  end if;

  update tickets set
    status = v_to,
    updated_at = now(),
    rejection_reason      = case when v_to = 'REJECTED' then v_note else rejection_reason end,
    approved_by           = case when v_to = 'APPROVED' then auth.uid() else approved_by end,
    pickup_dispatcher_id  = case when v_to = 'PICKUP_SCHEDULED' then p_dispatcher_id else pickup_dispatcher_id end,
    return_dispatcher_id  = case when v_to = 'RETURN_SCHEDULED' then p_dispatcher_id else return_dispatcher_id end,
    resolution            = case when v_to = 'REPAIRED' then 'repair'::resolution_type
                                 when v_to = 'REPLACED' then 'replace'::resolution_type
                                 else resolution end,
    replacement_serial_no = case when v_to in ('REPAIRED', 'REPLACED')
                                 then (select replacement_serial_no from ticket_items where ticket_id = p_ticket_id and position = 1)
                                 else replacement_serial_no end,
    closed_at             = case when v_to in ('REJECTED', 'DELIVERED') then now() else closed_at end
  where id = p_ticket_id
  returning * into t;

  insert into ticket_events (ticket_id, actor_id, from_status, to_status, note)
  values (p_ticket_id, auth.uid(), v_from, v_to, v_note);

  return t;
end $$;

-- Public QR page: the products on a ticket (get_ticket_by_token keeps returning the first one).
create or replace function get_ticket_items_by_token(p_token uuid)
returns table (
  "position" int,
  product_name text,
  model_code text,
  serial_no text,
  resolution resolution_type,
  replacement_serial_no text
)
language sql stable security definer set search_path = public as $$
  select i.position, p.name, p.model_code, i.serial_no, i.resolution, i.replacement_serial_no
  from tickets t
  join ticket_items i on i.ticket_id = t.id
  join product_models p on p.id = i.product_model_id
  where t.verify_token = p_token
  order by i.position
$$;

-- ---------------------------------------------------------------------------
-- Grants and row-level security
-- ---------------------------------------------------------------------------
revoke execute on function ticket_first_item() from public, anon, authenticated;
revoke execute on function ticket_item_added() from public, anon, authenticated;
revoke execute on function sync_ticket_charge(uuid) from public, anon, authenticated;
revoke execute on function create_ticket(uuid, text, jsonb) from public, anon;
revoke execute on function set_item_charge(uuid, boolean, numeric) from public, anon;
revoke execute on function transition_ticket(uuid, ticket_status, text, uuid, text, jsonb) from public, anon;
revoke execute on function get_ticket_items_by_token(uuid) from public;

grant execute on function create_ticket(uuid, text, jsonb) to authenticated;
grant execute on function set_item_charge(uuid, boolean, numeric) to authenticated;
grant execute on function transition_ticket(uuid, ticket_status, text, uuid, text, jsonb) to authenticated;
grant execute on function get_ticket_items_by_token(uuid) to anon, authenticated;

revoke all on ticket_items from anon;
grant select, insert on ticket_items to authenticated;
grant all on ticket_items to service_role;

alter table ticket_items enable row level security;

-- A product is visible exactly when its ticket is.
create policy "read ticket items" on ticket_items for select to authenticated
  using (exists (select 1 from tickets t where t.id = ticket_items.ticket_id));

-- Whoever logged the complaint can list more products on it until it is reviewed.
-- Warranty, charge and outcome are set only through the functions above.
create policy "add ticket items" on ticket_items for insert to authenticated
  with check (
    position > 1
    and under_warranty is null and charge_amount is null
    and resolution is null and replacement_serial_no is null
    and exists (
      select 1 from tickets t
      where t.id = ticket_items.ticket_id and t.created_by = (select auth.uid()) and t.status = 'SUBMITTED'
    )
  );
-- No update/delete policies.
