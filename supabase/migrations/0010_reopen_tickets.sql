-- "Reopen tickets" permission: holders (managers always) can send a closed ticket
-- (Rejected or Delivered) back to Submitted, so it is reviewed again. A reason is required
-- and goes on the timeline. Additive: one permission key, one column, one new function.
-- reopened_at: when the ticket was last reopened; the manager dashboard counts how long a
-- ticket has been open from here (or from created_at if it was never reopened).

alter table profiles drop constraint profiles_permissions_known;
alter table profiles add constraint profiles_permissions_known check (
  permissions <@ array[
    'stores.add', 'stores.delete', 'stores.assign_area_rep',
    'products.add', 'products.toggle', 'products.add_type',
    'tickets.review', 'tickets.edit', 'tickets.reopen'
  ]::text[]
);

alter table tickets add column if not exists reopened_at timestamptz;

-- Earlier results stay in the timeline. The ticket starts a fresh cycle:
--   - rejection reason, approver, dispatchers and closing time are cleared;
--   - each product's repaired / replaced result is cleared;
--   - warranty decisions and charges are kept (the reviewer can change them again),
--     and so is any payment already received.
create or replace function reopen_ticket(p_ticket_id uuid, p_reason text)
returns tickets
language plpgsql security definer set search_path = public as $$
declare
  t tickets;
  v_from ticket_status;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  select * into t from tickets where id = p_ticket_id for update;
  if not found then
    raise exception 'Ticket not found';
  end if;
  if not has_perm('tickets.reopen')
     or not (is_staff() or can_review_store(t.store_id) or (app_role() = 'rep' and t.store_id = app_store())) then
    raise exception 'You don''t have permission to reopen this ticket';
  end if;
  if t.status not in ('REJECTED', 'DELIVERED') then
    raise exception 'Only a rejected or delivered ticket can be reopened';
  end if;
  if v_reason is null then
    raise exception 'Give a reason for reopening';
  end if;
  if length(v_reason) > 500 then
    raise exception 'Keep the reason under 500 characters';
  end if;
  v_from := t.status;

  update ticket_items set resolution = null, replacement_serial_no = null
  where ticket_id = p_ticket_id;

  update tickets set
    status = 'SUBMITTED',
    rejection_reason = null,
    approved_by = null,
    pickup_dispatcher_id = null,
    return_dispatcher_id = null,
    resolution = null,
    replacement_serial_no = null,
    closed_at = null,
    reopened_at = now(),
    updated_at = now()
  where id = p_ticket_id
  returning * into t;

  insert into ticket_events (ticket_id, actor_id, from_status, to_status, kind, note)
  values (p_ticket_id, auth.uid(), v_from, 'SUBMITTED', 'status', 'Reopened: ' || v_reason);

  return t;
end $$;

revoke execute on function reopen_ticket(uuid, text) from public, anon;
grant execute on function reopen_ticket(uuid, text) to authenticated;

notify pgrst, 'reload schema';
