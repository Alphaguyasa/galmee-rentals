-- rn_rents_bills: rents that change, bills beside the rent, and a payment taken back.
--
-- 1. rn_change_rent(lease, rent, year, month): a new rent from an Ethiopian month on (this month up to two years ahead).
--    Every change is kept in rn_rent_changes. Bills already made for earlier months never change. This month's bill is
--    corrected when no more than the new rent was paid on it. The nightly run bills each month at the rent of that month.
-- 2. rn_add_charge(lease, kind, amount, due, note, client_ref): water, electricity or another bill on a renter. It is a row
--    beside the rent in rn_rent_invoices (kind, note), so payments, "late", reminders and reports count it by themselves.
--    Also after the renter left. rn_void_charge(invoice, reason) takes back a wrong one nothing was paid on. Ending a
--    rental no longer cancels these bills: the water was used.
-- 3. rn_cancel_payment(payment, reason): a payment recorded by mistake. The payment and its receipt never change; the
--    cancellation is its own row, one per payment, on its own day. Prepaid rent goes down first, then the newest paid
--    months open again, which is the state as if the payment had never been made (payments fill the oldest month first).
-- All owner and managers only. rn_owner_summary: money is net of today's cancellations.

create table public.rn_rent_changes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  lease_id uuid not null,
  from_year int not null,
  from_month int not null check (from_month between 1 and 12),
  old_rent numeric(12,2) not null check (old_rent > 0),
  new_rent numeric(12,2) not null check (new_rent > 0),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (lease_id, from_year, from_month),
  foreign key (tenant_id, lease_id) references public.rn_leases(tenant_id, id) on delete cascade
);
create index rn_rent_changes_lease_idx on public.rn_rent_changes (tenant_id, lease_id);

create table public.rn_payment_cancellations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  payment_id uuid not null unique references public.rn_payments(id) on delete cascade,
  lease_id uuid not null,
  amount numeric(12,2) not null check (amount > 0),
  method public.pay_method not null,
  reason text not null check (char_length(btrim(reason)) between 3 and 200),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (tenant_id, lease_id) references public.rn_leases(tenant_id, id) on delete cascade
);
create index rn_payment_cancellations_day_idx on public.rn_payment_cancellations (tenant_id, created_at);
create index rn_payment_cancellations_lease_idx on public.rn_payment_cancellations (tenant_id, lease_id);

alter table public.rn_rent_changes enable row level security;
alter table public.rn_payment_cancellations enable row level security;
revoke all on public.rn_rent_changes, public.rn_payment_cancellations from anon, authenticated;
grant select on public.rn_rent_changes, public.rn_payment_cancellations to authenticated, service_role;
create policy rn_rent_changes_sel on public.rn_rent_changes for select to authenticated using (tenant_id = (select private.current_tenant()));
create policy rn_payment_cancellations_sel on public.rn_payment_cancellations for select to authenticated using (tenant_id = (select private.current_tenant()));

alter table public.rn_rent_invoices
  add column kind text not null default 'rent' check (kind in ('rent', 'water', 'electricity', 'other')),
  add column note text check (char_length(note) <= 200),
  add column client_ref uuid,
  add column void_reason text check (char_length(void_reason) <= 200),
  drop constraint rn_rent_invoices_lease_id_eth_year_eth_month_key;
-- One rent bill per month and renter; any number of other bills.
create unique index rn_rent_invoices_month_key on public.rn_rent_invoices (lease_id, eth_year, eth_month) where kind = 'rent';
create unique index rn_rent_invoices_client_ref_key on public.rn_rent_invoices (tenant_id, client_ref) where client_ref is not null;

create or replace view public.rn_invoice_board with (security_invoker = true) as
select
  i.id, i.tenant_id, i.lease_id, i.eth_year, i.eth_month, i.due_on, i.amount, i.paid, i.balance,
  c.name as tenant_name, u.label as unit_label, p.name as property_name, i.kind, i.note
from public.rn_rent_invoices i
join public.rn_leases l on l.id = i.lease_id
join public.customers c on c.id = l.customer_id
join public.rn_units u on u.id = l.unit_id
join public.rn_properties p on p.id = u.property_id
where not i.voided;

-- The rent of one month: the last change that had started by then; before the first change, the rent it replaced.
create function private.rn_rent_for(p_lease uuid, p_current numeric, p_year int, p_month int) returns numeric
language sql stable set search_path = public, private as $$
  select coalesce(
    (select new_rent from rn_rent_changes where lease_id = p_lease and (from_year, from_month) <= (p_year, p_month) order by from_year desc, from_month desc limit 1),
    (select old_rent from rn_rent_changes where lease_id = p_lease order by from_year, from_month limit 1),
    p_current)
$$;
revoke all on function private.rn_rent_for(uuid, numeric, int, int) from public, anon, authenticated;

-- Bills as before, each month at the rent of that month.
create or replace function private.rn_generate_for_lease(p_lease uuid, p_today date) returns int
language plpgsql set search_path = public, private as $$
declare
  v_lease rn_leases%rowtype;
  v_start int[]; v_now int[]; v_y int; v_m int;
  v_due date; v_id uuid; v_take numeric; v_count int := 0; v_rent numeric;
begin
  select * into v_lease from rn_leases where id = p_lease for update;
  if not found or v_lease.status <> 'active' then return 0; end if;
  v_start := private.rn_to_ethiopian(v_lease.start_on);
  v_now := private.rn_to_ethiopian(p_today);
  v_y := v_start[1]; v_m := least(v_start[2], 12);
  while (v_y, v_m) <= (v_now[1], least(v_now[2], 12)) loop
    v_rent := private.rn_rent_for(v_lease.id, v_lease.monthly_rent, v_y, v_m);
    v_due := greatest(private.rn_from_ethiopian(v_y, v_m, v_lease.due_day), v_lease.start_on);
    insert into rn_rent_invoices(tenant_id, lease_id, eth_year, eth_month, due_on, amount)
    values (v_lease.tenant_id, v_lease.id, v_y, v_m, v_due, v_rent)
    on conflict (lease_id, eth_year, eth_month) where kind = 'rent' do nothing
    returning id into v_id;
    if v_id is not null then
      insert into credit_ledger(tenant_id, customer_id, type, amount, due_date, ref_table, ref_id, user_id)
      values (v_lease.tenant_id, v_lease.customer_id, 'debt', v_rent, v_due, 'rn_rent_invoices', v_id, auth.uid());
      v_take := least(v_lease.advance, v_rent);
      if v_take > 0 then
        update rn_rent_invoices set paid = paid + v_take where id = v_id;
        insert into credit_ledger(tenant_id, customer_id, type, amount, ref_table, ref_id, user_id)
        values (v_lease.tenant_id, v_lease.customer_id, 'repayment', v_take, 'rn_rent_invoices', v_id, auth.uid());
        v_lease.advance := v_lease.advance - v_take;
      end if;
      v_count := v_count + 1;
    end if;
    v_id := null;
    if v_m >= 12 then v_y := v_y + 1; v_m := 1; else v_m := v_m + 1; end if;
  end loop;
  update rn_leases set advance = v_lease.advance where id = v_lease.id and advance <> v_lease.advance;
  -- From its first month on, a new rent is the rent of the lease.
  v_rent := private.rn_rent_for(v_lease.id, v_lease.monthly_rent, v_now[1], least(v_now[2], 12));
  update rn_leases set monthly_rent = v_rent where id = v_lease.id and monthly_rent <> v_rent;
  return v_count;
end $$;

-- As before; only rent that falls due after the end is cancelled, not water or electricity.
create or replace function private.rn_end_lease(p_lease uuid, p_end date) returns void
language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.rn_require_tenant();
  v_lease rn_leases%rowtype;
  i record;
begin
  perform private.rn_require_manager();
  select * into v_lease from rn_leases where id = p_lease and tenant_id = v_tenant for update;
  if not found then raise exception 'lease_not_found'; end if;
  if v_lease.status <> 'active' then raise exception 'lease_not_active'; end if;
  if p_end is null or p_end < v_lease.start_on or p_end > private.rn_today() + 90 then raise exception 'bad_date'; end if;
  for i in select id, amount from rn_rent_invoices where lease_id = p_lease and due_on > p_end and paid = 0 and not voided and kind = 'rent' for update loop
    update rn_rent_invoices set voided = true where id = i.id;
    insert into credit_ledger(tenant_id, customer_id, type, amount, note, ref_table, ref_id, user_id)
    values (v_tenant, v_lease.customer_id, 'repayment', i.amount, 'cancelled rent after lease end', 'rn_rent_invoices', i.id, auth.uid());
  end loop;
  update rn_leases set status = 'ended', end_on = p_end where id = p_lease;
end $$;

-- As before; the receipt also says what kind of bill each part paid ('k').
create or replace function private.rn_record_payment(p_lease uuid, p_amount numeric, p_method pay_method, p_reference text, p_client_ref uuid)
returns uuid language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.rn_require_tenant();
  v_lease rn_leases%rowtype;
  v_open numeric;
  v_left numeric := p_amount;
  v_take numeric;
  v_pay uuid;
  v_id uuid;
  v_no text;
  v_months jsonb := '[]'::jsonb;
  i record;
begin
  if p_client_ref is not null then
    select id into v_id from rn_payments where tenant_id = v_tenant and client_ref = p_client_ref;
    if found then return v_id; end if;
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000 then raise exception 'bad_amount'; end if;
  select * into v_lease from rn_leases where id = p_lease and tenant_id = v_tenant for update;
  if not found then raise exception 'lease_not_found'; end if;
  select coalesce(sum(balance), 0) into v_open from rn_rent_invoices where lease_id = p_lease and not voided;
  if v_lease.status <> 'active' and p_amount > v_open then raise exception 'overpayment'; end if;

  v_no := private.rn_next_receipt_no('rent');
  insert into payments(tenant_id, customer_id, amount, method, reference, ref_table, ref_id, user_id)
  values (v_tenant, v_lease.customer_id, p_amount, p_method, nullif(btrim(p_reference), ''), 'rn_leases', p_lease, auth.uid())
  returning id into v_pay;
  insert into rn_payments(tenant_id, lease_id, payment_id, amount, method, reference, client_ref, receipt_no)
  values (v_tenant, p_lease, v_pay, p_amount, p_method, nullif(btrim(p_reference), ''), p_client_ref, v_no) returning id into v_id;

  for i in select id, eth_year, eth_month, balance, kind from rn_rent_invoices where lease_id = p_lease and balance > 0 and not voided order by due_on for update loop
    exit when v_left <= 0;
    v_take := least(v_left, i.balance);
    update rn_rent_invoices set paid = paid + v_take where id = i.id;
    insert into credit_ledger(tenant_id, customer_id, type, amount, ref_table, ref_id, user_id)
    values (v_tenant, v_lease.customer_id, 'repayment', v_take, 'rn_rent_invoices', i.id, auth.uid());
    v_months := v_months || jsonb_build_object('y', i.eth_year, 'm', i.eth_month, 'amount', v_take, 'k', i.kind);
    v_left := v_left - v_take;
  end loop;
  if v_left > 0 then update rn_leases set advance = advance + v_left where id = p_lease; end if;

  update rn_payments set receipt = jsonb_build_object(
    'months', v_months,
    'advance', greatest(v_left, 0),
    'balance_after', (select coalesce(sum(balance), 0) from rn_rent_invoices where lease_id = p_lease and not voided)
  ) where id = v_id;
  return v_id;
end $$;

-- As before; the SMS names the bill (rent, water, electricity, extra charge).
create or replace function private.rn_queue_reminders_for(p_tenant uuid, p_today date) returns integer
language plpgsql security definer set search_path = public, private as $$
declare
  v_business text;
  v_count integer := 0;
  v_note uuid;
  v_kind text;
  i record;
begin
  select name into v_business from tenants where id = p_tenant;
  for i in
    select ri.id, ri.due_on, ri.balance,
           case ri.kind when 'water' then 'የውሃ' when 'electricity' then 'የመብራት' when 'other' then 'ተጨማሪ' else 'ኪራይ' end as am,
           case ri.kind when 'water' then 'Water bill' when 'electricity' then 'Electricity bill' when 'other' then 'Extra charge' else 'Rent' end as en, c.phone, u.label as unit_label, p.name as property_name
    from rn_rent_invoices ri
    join rn_leases l on l.id = ri.lease_id and l.tenant_id = ri.tenant_id and l.status = 'active'
    join customers c on c.id = l.customer_id
    join rn_units u on u.id = l.unit_id
    join rn_properties p on p.id = u.property_id
    where ri.tenant_id = p_tenant and not ri.voided and ri.balance > 0
      and ri.due_on between p_today and p_today + 3
      and c.phone is not null and length(trim(c.phone)) > 0
    order by ri.due_on
  loop
    v_kind := case when i.due_on = p_today then 'due' else 'before' end;
    continue when exists (select 1 from rn_reminders where invoice_id = i.id and kind = v_kind);
    insert into notifications (tenant_id, channel, to_addr, body, status)
    values (p_tenant, 'sms', i.phone,
      left(case v_kind
        when 'due' then format('%s: የ%s %s %s %s ብር ዛሬ ይከፈላል። %s for %s %s, %s birr, is due today.',
          v_business, i.property_name, i.unit_label, i.am, to_char(i.balance, 'FM999G999G990'),
          i.en, i.property_name, i.unit_label, to_char(i.balance, 'FM999G999G990'))
        else format('%s: የ%s %s %s %s ብር በ%s ቀን ይከፈላል። %s for %s %s, %s birr, is due in %s days.',
          v_business, i.property_name, i.unit_label, i.am, to_char(i.balance, 'FM999G999G990'), i.due_on - p_today,
          i.en, i.property_name, i.unit_label, to_char(i.balance, 'FM999G999G990'), i.due_on - p_today)
        end, 300),
      'queued')
    returning id into v_note;
    insert into rn_reminders (tenant_id, invoice_id, kind, notification_id) values (p_tenant, i.id, v_kind, v_note);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

create function private.rn_change_rent(p_lease uuid, p_rent numeric, p_year int, p_month int)
returns void language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.rn_require_tenant();
  v_lease rn_leases%rowtype;
  v_now int[] := private.rn_to_ethiopian(private.rn_today());
  v_rent numeric := round(p_rent, 2);
  v_ahead int;
  v_inv rn_rent_invoices%rowtype;
  v_take numeric;
begin
  perform private.rn_require_manager();
  if v_rent is null or v_rent <= 0 or v_rent > 100000000 then raise exception 'bad_amount'; end if;
  if p_year is null or p_month is null or p_month not between 1 and 12 then raise exception 'bad_month'; end if;
  v_ahead := (p_year - v_now[1]) * 12 + p_month - least(v_now[2], 12);
  if v_ahead not between 0 and 24 then raise exception 'bad_month'; end if;
  select * into v_lease from rn_leases where id = p_lease and tenant_id = v_tenant for update;
  if not found then raise exception 'lease_not_found'; end if;
  if v_lease.status <> 'active' then raise exception 'lease_not_active'; end if;

  select * into v_inv from rn_rent_invoices where lease_id = p_lease and eth_year = p_year and eth_month = p_month and kind = 'rent' and not voided for update;
  if found and v_inv.amount <> v_rent then
    if v_inv.paid > v_rent then raise exception 'month_paid'; end if;
    update rn_rent_invoices set amount = v_rent where id = v_inv.id;
    insert into credit_ledger (tenant_id, customer_id, type, amount, due_date, note, ref_table, ref_id, user_id)
    values (v_tenant, v_lease.customer_id, case when v_rent > v_inv.amount then 'debt' else 'repayment' end, abs(v_rent - v_inv.amount),
            v_inv.due_on, 'rent changed', 'rn_rent_invoices', v_inv.id, auth.uid());
    v_take := least(v_lease.advance, v_rent - v_inv.paid);
    if v_take > 0 then
      update rn_rent_invoices set paid = paid + v_take where id = v_inv.id;
      update rn_leases set advance = advance - v_take where id = p_lease;
      insert into credit_ledger (tenant_id, customer_id, type, amount, ref_table, ref_id, user_id)
      values (v_tenant, v_lease.customer_id, 'repayment', v_take, 'rn_rent_invoices', v_inv.id, auth.uid());
    end if;
  end if;

  insert into rn_rent_changes (tenant_id, lease_id, from_year, from_month, old_rent, new_rent, created_by)
  values (v_tenant, p_lease, p_year, p_month, private.rn_rent_for(p_lease, v_lease.monthly_rent, p_year, p_month), v_rent, auth.uid())
  on conflict (lease_id, from_year, from_month) do update set new_rent = excluded.new_rent, created_by = excluded.created_by, created_at = now();
  if v_ahead = 0 then update rn_leases set monthly_rent = v_rent where id = p_lease; end if;
end $$;

create function private.rn_add_charge(p_lease uuid, p_kind text, p_amount numeric, p_due date, p_note text, p_client_ref uuid)
returns uuid language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.rn_require_tenant();
  v_lease rn_leases%rowtype;
  v_amount numeric := round(p_amount, 2);
  v_eth int[];
  v_id uuid;
  v_take numeric;
begin
  perform private.rn_require_manager();
  if p_client_ref is null then raise exception 'bad_ref'; end if;
  if p_kind is null or p_kind not in ('water', 'electricity', 'other') then raise exception 'bad_kind'; end if;
  if p_kind = 'other' and char_length(btrim(coalesce(p_note, ''))) < 2 then raise exception 'reason_required'; end if;
  if v_amount is null or v_amount <= 0 or v_amount > 100000000 then raise exception 'bad_amount'; end if;
  if p_due is null or p_due not between private.rn_today() - 365 and private.rn_today() + 90 then raise exception 'bad_date'; end if;
  select * into v_lease from rn_leases where id = p_lease and tenant_id = v_tenant for update;
  if not found then raise exception 'lease_not_found'; end if;
  select id into v_id from rn_rent_invoices where tenant_id = v_tenant and client_ref = p_client_ref;
  if found then return v_id; end if;
  v_eth := private.rn_to_ethiopian(p_due);
  insert into rn_rent_invoices (tenant_id, lease_id, eth_year, eth_month, due_on, amount, kind, note, client_ref)
  values (v_tenant, p_lease, v_eth[1], least(v_eth[2], 12), p_due, v_amount, p_kind, nullif(left(btrim(coalesce(p_note, '')), 200), ''), p_client_ref) returning id into v_id;
  insert into credit_ledger (tenant_id, customer_id, type, amount, due_date, note, ref_table, ref_id, user_id)
  values (v_tenant, v_lease.customer_id, 'debt', v_amount, p_due, p_kind, 'rn_rent_invoices', v_id, auth.uid());
  v_take := least(v_lease.advance, v_amount);
  if v_take > 0 then
    update rn_rent_invoices set paid = v_take where id = v_id;
    update rn_leases set advance = advance - v_take where id = p_lease;
    insert into credit_ledger (tenant_id, customer_id, type, amount, ref_table, ref_id, user_id)
    values (v_tenant, v_lease.customer_id, 'repayment', v_take, 'rn_rent_invoices', v_id, auth.uid());
  end if;
  return v_id;
end $$;

create function private.rn_void_charge(p_invoice uuid, p_reason text)
returns void language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.rn_require_tenant();
  v_lease rn_leases%rowtype;
  v_inv rn_rent_invoices%rowtype;
begin
  perform private.rn_require_manager();
  if coalesce(char_length(btrim(p_reason)), 0) not between 2 and 200 then raise exception 'reason_required'; end if;
  -- The renter's row first, like a payment does, so the two never cross.
  select l.* into v_lease from rn_leases l join rn_rent_invoices i on i.lease_id = l.id where i.id = p_invoice and l.tenant_id = v_tenant for update of l;
  if not found then raise exception 'charge_not_found'; end if;
  select * into v_inv from rn_rent_invoices where id = p_invoice for update;
  if v_inv.kind = 'rent' then raise exception 'charge_not_found'; end if;
  if v_inv.voided then return; end if;
  if v_inv.paid > 0 then raise exception 'charge_paid'; end if;
  update rn_rent_invoices set voided = true, void_reason = btrim(p_reason) where id = p_invoice;
  insert into credit_ledger (tenant_id, customer_id, type, amount, note, ref_table, ref_id, user_id)
  values (v_tenant, v_lease.customer_id, 'repayment', v_inv.amount, 'bill taken back', 'rn_rent_invoices', p_invoice, auth.uid());
end $$;

create function private.rn_cancel_payment(p_payment uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.rn_require_tenant();
  p rn_payments%rowtype;
  v_lease rn_leases%rowtype;
  v_id uuid;
  v_left numeric;
  v_take numeric;
  i record;
begin
  perform private.rn_require_manager();
  if coalesce(char_length(btrim(p_reason)), 0) not between 3 and 200 then raise exception 'reason_required'; end if;
  select * into p from rn_payments where id = p_payment and tenant_id = v_tenant;
  if not found then raise exception 'payment_not_found'; end if;
  select * into v_lease from rn_leases where id = p.lease_id and tenant_id = v_tenant for update;
  -- After the lock, so two people pressing at once get one cancellation.
  select id into v_id from rn_payment_cancellations where payment_id = p_payment;
  if found then return v_id; end if;

  insert into rn_payment_cancellations (tenant_id, payment_id, lease_id, amount, method, reason, created_by)
  values (v_tenant, p.id, p.lease_id, p.amount, p.method, btrim(p_reason), auth.uid()) returning id into v_id;
  v_left := p.amount;
  v_take := least(v_left, v_lease.advance);
  if v_take > 0 then
    update rn_leases set advance = advance - v_take where id = v_lease.id;
    v_left := v_left - v_take;
  end if;
  for i in select id, paid, due_on from rn_rent_invoices where lease_id = v_lease.id and paid > 0 and not voided order by due_on desc, created_at desc, id for update loop
    exit when v_left <= 0;
    v_take := least(v_left, i.paid);
    update rn_rent_invoices set paid = paid - v_take where id = i.id;
    insert into credit_ledger (tenant_id, customer_id, type, amount, due_date, note, ref_table, ref_id, user_id)
    values (v_tenant, v_lease.customer_id, 'debt', v_take, i.due_on, 'payment cancelled', 'rn_rent_invoices', i.id, auth.uid());
    v_left := v_left - v_take;
  end loop;
  return v_id;
end $$;

create function public.rn_change_rent(p_lease uuid, p_rent numeric, p_year int, p_month int) returns void language sql security invoker set search_path = public, private as
$$ select private.rn_change_rent(p_lease, p_rent, p_year, p_month) $$;
create function public.rn_add_charge(p_lease uuid, p_kind text, p_amount numeric, p_due date, p_note text, p_client_ref uuid) returns uuid language sql security invoker set search_path = public, private as
$$ select private.rn_add_charge(p_lease, p_kind, p_amount, p_due, p_note, p_client_ref) $$;
create function public.rn_void_charge(p_invoice uuid, p_reason text) returns void language sql security invoker set search_path = public, private as
$$ select private.rn_void_charge(p_invoice, p_reason) $$;
create function public.rn_cancel_payment(p_payment uuid, p_reason text) returns uuid language sql security invoker set search_path = public, private as
$$ select private.rn_cancel_payment(p_payment, p_reason) $$;

do $$
declare f text;
begin
  foreach f in array array['rn_change_rent(uuid,numeric,int,int)', 'rn_add_charge(uuid,text,numeric,date,text,uuid)', 'rn_void_charge(uuid,text)', 'rn_cancel_payment(uuid,text)'] loop
    execute format('revoke all on function private.%s from public, anon', f);
    execute format('grant execute on function private.%s to authenticated', f);
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  -- An unpaid or held business cannot change these either (core_bill_03), nor write around it (hold policies).
  if to_regprocedure('private.apply_write_locks()') is not null then perform private.apply_write_locks(); end if;
  if to_regprocedure('private.apply_hold_policies()') is not null then perform private.apply_hold_policies(); end if;
end $$;

create or replace view public.rn_owner_summary with (security_invoker = true) as
with bounds as (
  select x.d as day,
         (x.d::timestamp at time zone 'Africa/Addis_Ababa') as t0,
         ((x.d + 1)::timestamp at time zone 'Africa/Addis_Ababa') as t1
    from (select (now() at time zone 'Africa/Addis_Ababa')::date as d) x
)
select t.id as tenant_id,
       b.day,
       coalesce(pa.n, 0)::integer as tx_count,
       (coalesce(pa.total, 0) - coalesce(ca.total, 0))::numeric(14,2) as sales_total,
       (coalesce(pa.cash, 0) - coalesce(ca.cash, 0))::numeric(14,2) as cash_total,
       0::numeric(14,2) as credit_total,
       coalesce(iv.due, 0)::numeric(14,2) as owed_total,
       coalesce(iv.overdue_leases, 0)::integer as attention_count,
       jsonb_build_object(
         'telebirr_total', (coalesce(pa.telebirr, 0) - coalesce(ca.telebirr, 0))::numeric(14,2),
         'other_total', (coalesce(pa.other, 0) - coalesce(ca.other, 0))::numeric(14,2),
         'overdue_total', coalesce(iv.overdue, 0)::numeric(14,2),
         'due_next_7d', coalesce(iv.next7, 0)::numeric(14,2),
         'occupied_units', coalesce(un.occupied, 0),
         'vacant_units', coalesce(un.vacant, 0),
         'leases_ending_30d', coalesce(ls.ending, 0),
         'cancelled_count', coalesce(ca.n, 0),
         'cancelled_total', coalesce(ca.total, 0)::numeric(14,2)
       ) as extra
  from public.tenants t
 cross join bounds b
  left join lateral (
    select count(*) as n, sum(p.amount) as total,
           sum(p.amount) filter (where p.method = 'cash') as cash,
           sum(p.amount) filter (where p.method = 'telebirr') as telebirr,
           sum(p.amount) filter (where p.method not in ('cash', 'telebirr')) as other
      from public.rn_payments p
     where p.tenant_id = t.id and p.created_at >= b.t0 and p.created_at < b.t1
  ) pa on true
  left join lateral (
    select count(*) as n, sum(c.amount) as total,
           sum(c.amount) filter (where c.method = 'cash') as cash,
           sum(c.amount) filter (where c.method = 'telebirr') as telebirr,
           sum(c.amount) filter (where c.method not in ('cash', 'telebirr')) as other
      from public.rn_payment_cancellations c
     where c.tenant_id = t.id and c.created_at >= b.t0 and c.created_at < b.t1
  ) ca on true
  left join lateral (
    select sum(i.balance) filter (where i.due_on <= b.day) as due,
           sum(i.balance) filter (where i.due_on < b.day) as overdue,
           sum(i.balance) filter (where i.due_on > b.day and i.due_on <= b.day + 7) as next7,
           count(distinct i.lease_id) filter (where i.due_on < b.day) as overdue_leases
      from public.rn_rent_invoices i
     where i.tenant_id = t.id and not i.voided and i.balance > 0
  ) iv on true
  left join lateral (
    select count(*) filter (where exists (select 1 from public.rn_leases l
                                          where l.tenant_id = u.tenant_id and l.unit_id = u.id and l.status = 'active')) as occupied,
           count(*) filter (where not exists (select 1 from public.rn_leases l
                                              where l.tenant_id = u.tenant_id and l.unit_id = u.id and l.status = 'active')) as vacant
      from public.rn_units u
     where u.tenant_id = t.id and u.active
  ) un on true
  left join lateral (
    select count(*) as ending from public.rn_leases l
     where l.tenant_id = t.id and l.status = 'active' and l.end_on is not null and l.end_on between b.day and b.day + 30
  ) ls on true
 where t.vertical = 'rentals';

revoke all on public.rn_owner_summary from public, anon, authenticated;
grant select on public.rn_owner_summary to authenticated, service_role;
