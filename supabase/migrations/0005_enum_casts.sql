-- Enum casts: a CASE of text literals cannot be assigned to an enum column without an explicit cast.
create or replace function public.confirm_grn(p_grn_id uuid, p_close_po boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare g record; l record; v_total int; v_recv int;
begin
  if public.app_role() not in ('owner', 'store_manager', 'warehouse') then raise exception 'not allowed'; end if;
  select * into g from public.grns where id = p_grn_id for update;
  if g.status <> 'draft' then raise exception 'GRN already confirmed'; end if;
  for l in select * from public.grn_lines where grn_id = p_grn_id loop
    insert into public.stock_ledger (sku_id, location_id, qty, reason, ref_type, ref_id, unit_cost, created_by)
    values (l.sku_id, g.location_id, l.qty, 'grn', 'grn', p_grn_id, l.unit_cost, auth.uid());
    -- lines not on the PO are added to it with qty_ordered 0 is not allowed; record as excess on the PO line if present
    update public.purchase_order_lines set qty_received = qty_received + l.qty where po_id = g.po_id and sku_id = l.sku_id;
    if not found then
      insert into public.purchase_order_lines (po_id, sku_id, qty_ordered, qty_received, unit_cost)
      values (g.po_id, l.sku_id, 1, l.qty, l.unit_cost);
    end if;
  end loop;
  update public.grns set status = 'confirmed', confirmed_at = now() where id = p_grn_id;
  select sum(qty_ordered), sum(qty_received) into v_total, v_recv from public.purchase_order_lines where po_id = g.po_id;
  update public.purchase_orders set status = (case when p_close_po or v_recv >= v_total then 'closed' else 'partly_received' end)::public.po_status where id = g.po_id;
end $$;

create or replace function public.receive_transfer(p_transfer_id uuid, p_lines jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare t record; l jsonb; v_diff boolean := false; q int;
begin
  select * into t from public.stock_transfers where id = p_transfer_id for update;
  if t.status <> 'in_transit' then raise exception 'transfer is not in transit'; end if;
  if public.app_role() not in ('owner', 'store_manager') and public.app_location() is distinct from t.to_location_id then
    raise exception 'only the receiving location can accept this transfer';
  end if;
  update public.stock_transfer_lines set qty_received = 0 where transfer_id = p_transfer_id;
  for l in select * from jsonb_array_elements(p_lines) loop
    q := (l->>'qty')::int;
    update public.stock_transfer_lines set qty_received = q where transfer_id = p_transfer_id and sku_id = (l->>'sku_id')::uuid;
    if not found then
      insert into public.stock_transfer_lines (transfer_id, sku_id, qty_sent, qty_received) values (p_transfer_id, (l->>'sku_id')::uuid, 0, q);
    end if;
    if q > 0 then
      insert into public.stock_ledger (sku_id, location_id, qty, reason, ref_type, ref_id, created_by)
      values ((l->>'sku_id')::uuid, t.to_location_id, q, 'transfer_in', 'transfer', p_transfer_id, auth.uid());
    end if;
  end loop;
  select exists (select 1 from public.stock_transfer_lines where transfer_id = p_transfer_id and qty_sent <> coalesce(qty_received, 0)) into v_diff;
  update public.stock_transfers set status = (case when v_diff then 'discrepancy' else 'received' end)::public.transfer_status, received_by = auth.uid(), received_at = now()
  where id = p_transfer_id;
end $$;
