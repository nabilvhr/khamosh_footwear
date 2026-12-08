-- Khamosh Footwear ERP: phase 1 schema (inventory, labels, receiving, transfers)
-- All stock logic lives here. The app only calls the functions at the bottom.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Roles, locations, users
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('owner', 'store_manager', 'dept_manager', 'warehouse', 'biller');
create type public.location_kind as enum ('warehouse', 'department');

create table public.locations (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  name        text not null,
  kind        public.location_kind not null,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  full_name    text not null,
  role         public.user_role not null default 'biller',
  location_id  uuid references public.locations (id),
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

-- Salespeople have no login; they are picked by name on a bill.
create table public.salespersons (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  phone       text,
  location_id uuid references public.locations (id),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Helpers used by RLS and functions
create or replace function public.current_role()
returns public.user_role language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;

create or replace function public.current_location()
returns uuid language sql stable security definer set search_path = public as $$
  select location_id from public.profiles where id = auth.uid() and active
$$;

create or replace function public.is_manager()
returns boolean language sql stable as $$
  select public.current_role() in ('owner', 'store_manager', 'dept_manager')
$$;

create or replace function public.can_see_cost()
returns boolean language sql stable as $$
  select public.current_role() in ('owner', 'store_manager', 'warehouse')
$$;

-- ---------------------------------------------------------------------------
-- Masters
-- ---------------------------------------------------------------------------
create table public.suppliers (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  gstin          text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  state_code     text,            -- first two digits of the GSTIN
  address        text,
  phone          text,
  email          text,
  payment_terms  text,
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);

create table public.size_sets (
  id     uuid primary key default gen_random_uuid(),
  name   text not null unique,     -- e.g. "Men UK 6-11"
  sizes  text[] not null           -- ordered, e.g. {'6','7','8','9','10','11'}
);

create table public.articles (
  id             uuid primary key default gen_random_uuid(),
  article_no     text not null unique,   -- supplier/brand article number
  name           text not null,
  brand          text,
  category       text not null,          -- men, women, kids
  footwear_type  text not null,          -- sandal, sports, formal, casual, slipper, boot
  hsn_code       text not null check (hsn_code ~ '^64[0-9]{4}$'),  -- 6 digits, chapter 64
  mrp            numeric(10,2) not null check (mrp > 0),
  cost_price     numeric(10,2) check (cost_price >= 0),
  size_set_id    uuid not null references public.size_sets (id),
  colours        text[] not null default '{}',
  photo_url      text,
  active         boolean not null default true,
  created_by     uuid references public.profiles (id),
  created_at     timestamptz not null default now()
);

-- One SKU = article + colour + size. One barcode per SKU.
create table public.skus (
  id          uuid primary key default gen_random_uuid(),
  article_id  uuid not null references public.articles (id) on delete cascade,
  colour      text not null,
  size        text not null,
  barcode     text not null unique,
  mrp         numeric(10,2) not null,
  cost_price  numeric(10,2),
  active      boolean not null default true,
  unique (article_id, colour, size)
);
create index skus_article_idx on public.skus (article_id);

-- EAN-13 in-store numbers: prefix 20, 10-digit sequence, check digit.
create sequence public.barcode_seq start 1;

create or replace function public.ean13_check_digit(body text)
returns text language plpgsql immutable as $$
declare s int := 0; i int; d int;
begin
  for i in 1..12 loop
    d := substr(body, i, 1)::int;
    s := s + case when i % 2 = 1 then d else d * 3 end;
  end loop;
  return ((10 - (s % 10)) % 10)::text;
end $$;

create or replace function public.next_barcode()
returns text language sql volatile as $$
  with b as (select '20' || lpad(nextval('public.barcode_seq')::text, 10, '0') as body)
  select body || public.ean13_check_digit(body) from b
$$;

-- Creates the SKUs for an article from its size set x colours (idempotent).
create or replace function public.generate_skus(p_article_id uuid)
returns int language plpgsql security definer set search_path = public as $$
declare a record; c text; s text; n int := 0;
begin
  select ar.*, ss.sizes into a from public.articles ar join public.size_sets ss on ss.id = ar.size_set_id where ar.id = p_article_id;
  if a is null then raise exception 'article not found'; end if;
  foreach c in array a.colours loop
    foreach s in array a.sizes loop
      insert into public.skus (article_id, colour, size, barcode, mrp, cost_price)
      values (p_article_id, c, s, public.next_barcode(), a.mrp, a.cost_price)
      on conflict (article_id, colour, size) do nothing;
      if found then n := n + 1; end if;
    end loop;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- Document numbering: one continuous series per financial year (Apr-Mar)
-- ---------------------------------------------------------------------------
create table public.doc_counters (
  doc_type text not null,
  fy       text not null,
  last_no  int not null default 0,
  primary key (doc_type, fy)
);

create or replace function public.fy_label(d date default current_date)
returns text language sql immutable as $$
  select case when extract(month from d) >= 4
    then to_char(d, 'YY') || '-' || to_char(d + interval '1 year', 'YY')
    else to_char(d - interval '1 year', 'YY') || '-' || to_char(d, 'YY') end
$$;

create or replace function public.next_doc_no(p_type text, p_prefix text)
returns text language plpgsql volatile as $$
declare fy text := public.fy_label(); n int;
begin
  insert into public.doc_counters (doc_type, fy, last_no) values (p_type, fy, 1)
  on conflict (doc_type, fy) do update set last_no = public.doc_counters.last_no + 1
  returning last_no into n;
  return p_prefix || '/' || fy || '/' || lpad(n::text, 5, '0');
end $$;

-- ---------------------------------------------------------------------------
-- Stock ledger (the single source of truth) and balances
-- ---------------------------------------------------------------------------
create type public.stock_reason as enum (
  'opening', 'grn', 'transfer_out', 'transfer_in', 'sale', 'sale_return',
  'adjustment', 'supplier_return', 'count'
);

create table public.stock_ledger (
  id           bigserial primary key,
  sku_id       uuid not null references public.skus (id),
  location_id  uuid not null references public.locations (id),
  qty          int not null check (qty <> 0),        -- + in, - out
  reason       public.stock_reason not null,
  ref_type     text,
  ref_id       uuid,
  unit_cost    numeric(10,2),
  note         text,
  created_by   uuid references public.profiles (id),
  created_at   timestamptz not null default now()
);
create index stock_ledger_sku_loc_idx on public.stock_ledger (sku_id, location_id);
create index stock_ledger_created_idx on public.stock_ledger (created_at);

create table public.stock_balances (
  sku_id       uuid not null references public.skus (id),
  location_id  uuid not null references public.locations (id),
  qty          int not null default 0,
  updated_at   timestamptz not null default now(),
  primary key (sku_id, location_id)
);

create or replace function public.apply_ledger_row()
returns trigger language plpgsql as $$
begin
  insert into public.stock_balances (sku_id, location_id, qty, updated_at)
  values (new.sku_id, new.location_id, new.qty, now())
  on conflict (sku_id, location_id) do update
    set qty = public.stock_balances.qty + excluded.qty, updated_at = now();
  if (select qty from public.stock_balances where sku_id = new.sku_id and location_id = new.location_id) < 0 then
    raise exception 'stock would go negative for sku % at location %', new.sku_id, new.location_id;
  end if;
  return new;
end $$;
create trigger stock_ledger_apply after insert on public.stock_ledger
for each row execute function public.apply_ledger_row();

-- Ledger rows are never updated or deleted; corrections are new rows.
create or replace function public.forbid_change() returns trigger language plpgsql as $$
begin raise exception 'stock ledger rows are immutable'; end $$;
create trigger stock_ledger_immutable before update or delete on public.stock_ledger
for each row execute function public.forbid_change();

-- ---------------------------------------------------------------------------
-- Purchase orders, labels, receiving
-- ---------------------------------------------------------------------------
create type public.po_status as enum ('open', 'partly_received', 'closed', 'cancelled');

create table public.purchase_orders (
  id           uuid primary key default gen_random_uuid(),
  po_no        text not null unique,
  supplier_id  uuid not null references public.suppliers (id),
  status       public.po_status not null default 'open',
  expected_on  date,
  notes        text,
  created_by   uuid references public.profiles (id),
  created_at   timestamptz not null default now()
);

create table public.purchase_order_lines (
  id            uuid primary key default gen_random_uuid(),
  po_id         uuid not null references public.purchase_orders (id) on delete cascade,
  sku_id        uuid not null references public.skus (id),
  qty_ordered   int not null check (qty_ordered > 0),
  qty_received  int not null default 0,
  unit_cost     numeric(10,2),
  unique (po_id, sku_id)
);

create table public.label_print_runs (
  id             uuid primary key default gen_random_uuid(),
  po_id          uuid references public.purchase_orders (id),
  grn_id         uuid,
  sticker_count  int not null,
  lines          jsonb not null,     -- [{sku_id, qty}]
  printed_by     uuid references public.profiles (id),
  created_at     timestamptz not null default now()
);

create type public.grn_status as enum ('draft', 'confirmed');

create table public.grns (
  id                   uuid primary key default gen_random_uuid(),
  grn_no               text not null unique,
  po_id                uuid not null references public.purchase_orders (id),
  location_id          uuid not null references public.locations (id),
  status               public.grn_status not null default 'draft',
  supplier_bill_no     text,
  supplier_bill_date   date,
  supplier_bill_amount numeric(12,2),
  notes                text,
  received_by          uuid references public.profiles (id),
  created_at           timestamptz not null default now(),
  confirmed_at         timestamptz
);

create table public.grn_lines (
  id        uuid primary key default gen_random_uuid(),
  grn_id    uuid not null references public.grns (id) on delete cascade,
  sku_id    uuid not null references public.skus (id),
  qty       int not null check (qty > 0),
  unit_cost numeric(10,2),
  unique (grn_id, sku_id)
);

-- Create a PO with its lines in one call. lines = [{sku_id, qty, unit_cost}]
create or replace function public.create_purchase_order(p_supplier_id uuid, p_lines jsonb, p_expected_on date default null, p_notes text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; l jsonb;
begin
  if public.current_role() not in ('owner', 'store_manager', 'warehouse') then raise exception 'not allowed'; end if;
  if jsonb_array_length(coalesce(p_lines, '[]')) = 0 then raise exception 'a PO needs at least one line'; end if;
  insert into public.purchase_orders (po_no, supplier_id, expected_on, notes, created_by)
  values (public.next_doc_no('po', 'PO'), p_supplier_id, p_expected_on, p_notes, auth.uid())
  returning id into v_id;
  for l in select * from jsonb_array_elements(p_lines) loop
    insert into public.purchase_order_lines (po_id, sku_id, qty_ordered, unit_cost)
    values (v_id, (l->>'sku_id')::uuid, (l->>'qty')::int, (l->>'unit_cost')::numeric);
  end loop;
  return v_id;
end $$;

-- Start a GRN against a PO (draft). lines = [{sku_id, qty}]
create or replace function public.create_grn(p_po_id uuid, p_location_id uuid, p_lines jsonb, p_bill_no text default null, p_bill_date date default null, p_bill_amount numeric default null, p_notes text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; l jsonb;
begin
  if public.current_role() not in ('owner', 'store_manager', 'warehouse') then raise exception 'not allowed'; end if;
  if (select status from public.purchase_orders where id = p_po_id) in ('closed', 'cancelled') then raise exception 'PO is closed'; end if;
  insert into public.grns (grn_no, po_id, location_id, supplier_bill_no, supplier_bill_date, supplier_bill_amount, notes, received_by)
  values (public.next_doc_no('grn', 'GRN'), p_po_id, p_location_id, p_bill_no, p_bill_date, p_bill_amount, p_notes, auth.uid())
  returning id into v_id;
  for l in select * from jsonb_array_elements(p_lines) loop
    insert into public.grn_lines (grn_id, sku_id, qty, unit_cost)
    values (v_id, (l->>'sku_id')::uuid, (l->>'qty')::int,
      (select unit_cost from public.purchase_order_lines where po_id = p_po_id and sku_id = (l->>'sku_id')::uuid));
  end loop;
  return v_id;
end $$;

-- Confirm a GRN: stock in, PO lines updated, PO status rolled up. One transaction.
create or replace function public.confirm_grn(p_grn_id uuid, p_close_po boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare g record; l record; v_total int; v_recv int;
begin
  if public.current_role() not in ('owner', 'store_manager', 'warehouse') then raise exception 'not allowed'; end if;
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
  update public.purchase_orders set status = case when p_close_po or v_recv >= v_total then 'closed' else 'partly_received' end where id = g.po_id;
end $$;

-- Opening stock: lines = [{sku_id, qty, unit_cost}]
create or replace function public.post_opening_stock(p_location_id uuid, p_lines jsonb, p_note text default 'opening stock')
returns int language plpgsql security definer set search_path = public as $$
declare l jsonb; n int := 0;
begin
  if public.current_role() not in ('owner', 'store_manager', 'warehouse') then raise exception 'not allowed'; end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    insert into public.stock_ledger (sku_id, location_id, qty, reason, unit_cost, note, created_by)
    values ((l->>'sku_id')::uuid, p_location_id, (l->>'qty')::int, 'opening', (l->>'unit_cost')::numeric, p_note, auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;

-- Adjustments (manager): lines = [{sku_id, qty (+/-), note}]
create or replace function public.post_adjustment(p_location_id uuid, p_lines jsonb, p_reason text)
returns int language plpgsql security definer set search_path = public as $$
declare l jsonb; n int := 0;
begin
  if not public.is_manager() then raise exception 'manager only'; end if;
  if coalesce(p_reason, '') = '' then raise exception 'reason is required'; end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    insert into public.stock_ledger (sku_id, location_id, qty, reason, note, created_by)
    values ((l->>'sku_id')::uuid, p_location_id, (l->>'qty')::int, 'adjustment', p_reason || coalesce(': ' || (l->>'note'), ''), auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- Stock transfers between locations
-- ---------------------------------------------------------------------------
create type public.transfer_status as enum ('draft', 'in_transit', 'received', 'discrepancy', 'cancelled');

create table public.stock_transfers (
  id                uuid primary key default gen_random_uuid(),
  transfer_no       text not null unique,
  from_location_id  uuid not null references public.locations (id),
  to_location_id    uuid not null references public.locations (id),
  status            public.transfer_status not null default 'draft',
  notes             text,
  sent_by           uuid references public.profiles (id),
  sent_at           timestamptz,
  received_by       uuid references public.profiles (id),
  received_at       timestamptz,
  created_at        timestamptz not null default now(),
  check (from_location_id <> to_location_id)
);

create table public.stock_transfer_lines (
  id            uuid primary key default gen_random_uuid(),
  transfer_id   uuid not null references public.stock_transfers (id) on delete cascade,
  sku_id        uuid not null references public.skus (id),
  qty_sent      int not null check (qty_sent > 0),
  qty_received  int,
  unique (transfer_id, sku_id)
);

-- Send: stock leaves the source now and sits in transit. lines = [{sku_id, qty}]
create or replace function public.send_transfer(p_from uuid, p_to uuid, p_lines jsonb, p_notes text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; l jsonb;
begin
  if public.current_role() not in ('owner', 'store_manager', 'warehouse', 'dept_manager') then raise exception 'not allowed'; end if;
  insert into public.stock_transfers (transfer_no, from_location_id, to_location_id, status, notes, sent_by, sent_at)
  values (public.next_doc_no('tr', 'TR'), p_from, p_to, 'in_transit', p_notes, auth.uid(), now())
  returning id into v_id;
  for l in select * from jsonb_array_elements(p_lines) loop
    insert into public.stock_transfer_lines (transfer_id, sku_id, qty_sent) values (v_id, (l->>'sku_id')::uuid, (l->>'qty')::int);
    insert into public.stock_ledger (sku_id, location_id, qty, reason, ref_type, ref_id, created_by)
    values ((l->>'sku_id')::uuid, p_from, -((l->>'qty')::int), 'transfer_out', 'transfer', v_id, auth.uid());
  end loop;
  return v_id;
end $$;

-- Receive: lines = [{sku_id, qty}] actually scanned in. Differences flag the transfer.
create or replace function public.receive_transfer(p_transfer_id uuid, p_lines jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare t record; l jsonb; v_diff boolean := false; q int;
begin
  select * into t from public.stock_transfers where id = p_transfer_id for update;
  if t.status <> 'in_transit' then raise exception 'transfer is not in transit'; end if;
  if public.current_role() not in ('owner', 'store_manager') and public.current_location() is distinct from t.to_location_id then
    raise exception 'only the receiving location can accept this transfer';
  end if;
  update public.stock_transfer_lines set qty_received = 0 where transfer_id = p_transfer_id;
  for l in select * from jsonb_array_elements(p_lines) loop
    q := (l->>'qty')::int;
    update public.stock_transfer_lines set qty_received = q where transfer_id = p_transfer_id and sku_id = (l->>'sku_id')::uuid;
    if not found then
      insert into public.stock_transfer_lines (transfer_id, sku_id, qty_sent, qty_received) values (p_transfer_id, (l->>'sku_id')::uuid, 1, q);
      update public.stock_transfer_lines set qty_sent = 0 where transfer_id = p_transfer_id and sku_id = (l->>'sku_id')::uuid;
    end if;
    if q > 0 then
      insert into public.stock_ledger (sku_id, location_id, qty, reason, ref_type, ref_id, created_by)
      values ((l->>'sku_id')::uuid, t.to_location_id, q, 'transfer_in', 'transfer', p_transfer_id, auth.uid());
    end if;
  end loop;
  select exists (select 1 from public.stock_transfer_lines where transfer_id = p_transfer_id and qty_sent <> coalesce(qty_received, 0)) into v_diff;
  update public.stock_transfers set status = case when v_diff then 'discrepancy' else 'received' end, received_by = auth.uid(), received_at = now()
  where id = p_transfer_id;
end $$;

-- ---------------------------------------------------------------------------
-- Views for the app
-- ---------------------------------------------------------------------------
create or replace view public.v_stock as
select b.sku_id, s.barcode, s.colour, s.size, s.mrp,
       case when public.can_see_cost() then s.cost_price end as cost_price,
       a.id as article_id, a.article_no, a.name as article_name, a.brand, a.category, a.footwear_type, a.photo_url,
       b.location_id, l.code as location_code, l.name as location_name, b.qty
from public.stock_balances b
join public.skus s on s.id = b.sku_id
join public.articles a on a.id = s.article_id
join public.locations l on l.id = b.location_id;

create or replace view public.v_sku_lookup as
select s.id as sku_id, s.barcode, s.colour, s.size, s.mrp, a.id as article_id, a.article_no, a.name as article_name, a.brand, a.hsn_code, a.photo_url
from public.skus s join public.articles a on a.id = s.article_id where s.active and a.active;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.locations enable row level security;
alter table public.profiles enable row level security;
alter table public.salespersons enable row level security;
alter table public.suppliers enable row level security;
alter table public.size_sets enable row level security;
alter table public.articles enable row level security;
alter table public.skus enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_lines enable row level security;
alter table public.label_print_runs enable row level security;
alter table public.grns enable row level security;
alter table public.grn_lines enable row level security;
alter table public.stock_ledger enable row level security;
alter table public.stock_balances enable row level security;
alter table public.stock_transfers enable row level security;
alter table public.stock_transfer_lines enable row level security;
alter table public.doc_counters enable row level security;

-- Everyone signed in can read masters; writes go through roles.
create policy read_all on public.locations for select to authenticated using (true);
create policy read_all on public.size_sets for select to authenticated using (true);
create policy read_all on public.articles for select to authenticated using (true);
create policy read_all on public.skus for select to authenticated using (true);
create policy read_all on public.salespersons for select to authenticated using (true);
create policy read_profiles on public.profiles for select to authenticated using (id = auth.uid() or public.is_manager() or public.current_role() = 'owner');

create policy owner_all on public.locations for all to authenticated using (public.current_role() = 'owner') with check (public.current_role() = 'owner');
create policy owner_all on public.profiles for all to authenticated using (public.current_role() = 'owner') with check (public.current_role() = 'owner');
create policy mgr_all on public.salespersons for all to authenticated using (public.current_role() in ('owner','store_manager')) with check (public.current_role() in ('owner','store_manager'));
create policy mgr_all on public.size_sets for all to authenticated using (public.current_role() in ('owner','store_manager')) with check (public.current_role() in ('owner','store_manager'));
create policy mgr_all on public.articles for all to authenticated using (public.current_role() in ('owner','store_manager')) with check (public.current_role() in ('owner','store_manager'));
create policy mgr_all on public.skus for all to authenticated using (public.current_role() in ('owner','store_manager')) with check (public.current_role() in ('owner','store_manager'));

-- Suppliers and purchasing: warehouse and managers. Billers never see them.
create policy purchasing_read on public.suppliers for select to authenticated using (public.current_role() in ('owner','store_manager','warehouse','dept_manager'));
create policy purchasing_write on public.suppliers for all to authenticated using (public.current_role() in ('owner','store_manager','warehouse')) with check (public.current_role() in ('owner','store_manager','warehouse'));
create policy purchasing_read on public.purchase_orders for select to authenticated using (public.current_role() in ('owner','store_manager','warehouse'));
create policy purchasing_read on public.purchase_order_lines for select to authenticated using (public.current_role() in ('owner','store_manager','warehouse'));
create policy purchasing_read on public.grns for select to authenticated using (public.current_role() in ('owner','store_manager','warehouse'));
create policy purchasing_read on public.grn_lines for select to authenticated using (public.current_role() in ('owner','store_manager','warehouse'));
create policy purchasing_read on public.label_print_runs for select to authenticated using (public.current_role() in ('owner','store_manager','warehouse'));
create policy purchasing_insert on public.label_print_runs for insert to authenticated with check (public.current_role() in ('owner','store_manager','warehouse'));

-- Stock: billers see their own department only; warehouse sees warehouse; managers see all.
create policy stock_read on public.stock_balances for select to authenticated
  using (public.current_role() in ('owner','store_manager') or location_id = public.current_location());
create policy ledger_read on public.stock_ledger for select to authenticated
  using (public.current_role() in ('owner','store_manager') or location_id = public.current_location());

create policy transfer_read on public.stock_transfers for select to authenticated
  using (public.current_role() in ('owner','store_manager') or from_location_id = public.current_location() or to_location_id = public.current_location());
create policy transfer_lines_read on public.stock_transfer_lines for select to authenticated
  using (exists (select 1 from public.stock_transfers t where t.id = transfer_id and (public.current_role() in ('owner','store_manager') or t.from_location_id = public.current_location() or t.to_location_id = public.current_location())));

-- All writes to documents and the ledger go through the security-definer functions above.

-- ---------------------------------------------------------------------------
-- Seed: locations and common size sets
-- ---------------------------------------------------------------------------
insert into public.locations (code, name, kind) values
  ('WH', 'Warehouse', 'warehouse'),
  ('MEN', 'Men', 'department'),
  ('LAD', 'Ladies', 'department'),
  ('KID', 'Kids', 'department'),
  ('D4', 'Department 4', 'department');

insert into public.size_sets (name, sizes) values
  ('Men UK 6-11', '{6,7,8,9,10,11}'),
  ('Ladies UK 3-8', '{3,4,5,6,7,8}'),
  ('Kids UK 5-13', '{5,6,7,8,9,10,11,12,13}'),
  ('Kids UK 1-5', '{1,2,3,4,5}');
