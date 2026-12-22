-- Deposits ledger, and the daily run that bills rent and queues reminders.
--
-- * rn_deposit_moves: what happened to a renter's deposit: received, returned, or kept (for damage or unpaid rent,
--   with a reason). Rows are never edited; a mistake is cancelled by an owner or manager with a reason.
--   The agreed deposit on the lease (rn_leases.deposit) stays as it is; "held" is what the moves add up to.
-- * Existing leases with a deposit get one "received" row dated at the lease start, and a new lease with a
--   deposit gets its row by itself (trigger), so rn_start_lease does not change.
-- * rn_settings.reminders: rent reminder SMS are sent by the daily run only for a business that switched them on
--   (SMS costs money). The "Send rent reminders now" button keeps working for everyone.
-- * Daily at 00:05 Addis time: bills of the new Ethiopian month for every active lease, then the reminders.

create table public.rn_deposit_moves (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  lease_id uuid not null,
  kind text not null check (kind in ('received', 'returned', 'kept')),
  amount numeric(12,2) not null check (amount > 0),
  moved_on date not null,
  note text check (char_length(note) <= 200),
  client_ref uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid,
  void_reason text check (char_length(void_reason) <= 200),
  unique (tenant_id, client_ref),
  foreign key (tenant_id, lease_id) references public.rn_leases(tenant_id, id),
  check (kind <> 'kept' or char_length(btrim(coalesce(note, ''))) >= 2),
  check ((voided_at is null) = (void_reason is null))
);
create index rn_deposit_moves_lease_idx on public.rn_deposit_moves (tenant_id, lease_id, created_at);
alter table public.rn_deposit_moves enable row level security;
create policy rn_deposit_moves_sel on public.rn_deposit_moves for select to authenticated
  using (tenant_id = (select private.current_tenant()));
revoke all on public.rn_deposit_moves from anon, authenticated;
grant select on public.rn_deposit_moves to authenticated;

insert into public.rn_deposit_moves (tenant_id, lease_id, kind, amount, moved_on, created_by, created_at)
  select tenant_id, id, 'received', deposit, start_on, created_by, created_at from public.rn_leases where deposit > 0;

create function private.rn_lease_deposit_received() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  insert into rn_deposit_moves (tenant_id, lease_id, kind, amount, moved_on, created_by)
    values (new.tenant_id, new.id, 'received', new.deposit, new.start_on, new.created_by);
  return new;
end $$;
revoke all on function private.rn_lease_deposit_received() from public, anon, authenticated;
create trigger rn_leases_deposit_received after insert on public.rn_leases
  for each row when (new.deposit > 0) execute function private.rn_lease_deposit_received();

-- One line per lease that ever had a deposit.
create view public.rn_deposits with (security_invoker = true) as
select m.tenant_id, m.lease_id,
  coalesce(sum(m.amount) filter (where m.kind = 'received'), 0) as received,
  coalesce(sum(m.amount) filter (where m.kind = 'returned'), 0) as returned,
  coalesce(sum(m.amount) filter (where m.kind = 'kept'), 0) as kept,
  coalesce(sum(case when m.kind = 'received' then m.amount else -m.amount end), 0) as held
from public.rn_deposit_moves m
where m.voided_at is null
group by m.tenant_id, m.lease_id;
revoke all on public.rn_deposits from anon, authenticated;
grant select on public.rn_deposits to authenticated;

-- Owners and managers. Money can only go out up to what is held. Safe to retry with the same client_ref.
create function private.rn_deposit_move(p_lease uuid, p_kind text, p_amount numeric, p_day date, p_note text, p_client_ref uuid) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.rn_require_tenant();
  v_lease rn_leases%rowtype; v_held numeric; v_id uuid;
  v_day date := coalesce(p_day, private.rn_today());
begin
  perform private.rn_require_manager();
  if p_client_ref is not null then
    select id into v_id from rn_deposit_moves where tenant_id = v_tenant and client_ref = p_client_ref;
    if found then return v_id; end if;
  end if;
  if p_kind is null or p_kind not in ('received', 'returned', 'kept') then raise exception 'bad_kind'; end if;
  if p_amount is null or round(p_amount, 2) <= 0 or p_amount > 100000000 then raise exception 'bad_amount'; end if;
  if p_kind = 'kept' and char_length(btrim(coalesce(p_note, ''))) < 2 then raise exception 'reason_required'; end if;
  select * into v_lease from rn_leases where id = p_lease and tenant_id = v_tenant for update;
  if not found then raise exception 'lease_not_found'; end if;
  if v_day > private.rn_today() or v_day < v_lease.start_on - 365 then raise exception 'bad_date'; end if;
  if p_kind <> 'received' then
    select coalesce(sum(held), 0) into v_held from rn_deposits where lease_id = p_lease and tenant_id = v_tenant;
    if round(p_amount, 2) > v_held then raise exception 'more_than_held'; end if;
  end if;
  insert into rn_deposit_moves (tenant_id, lease_id, kind, amount, moved_on, note, client_ref, created_by)
    values (v_tenant, p_lease, p_kind, round(p_amount, 2), v_day, nullif(left(btrim(p_note), 200), ''), p_client_ref, auth.uid())
    returning id into v_id;
  return v_id;
end $$;

-- Cancels a wrong row; it stays in the list. Cancelling money that came in is refused when it has already gone out.
create function private.rn_void_deposit_move(p_move uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, private as $$
declare v_tenant uuid := private.rn_require_tenant(); v_row rn_deposit_moves%rowtype; v_held numeric;
begin
  perform private.rn_require_manager();
  if char_length(btrim(coalesce(p_reason, ''))) < 2 then raise exception 'reason_required'; end if;
  select * into v_row from rn_deposit_moves where id = p_move and tenant_id = v_tenant;
  if not found then raise exception 'move_not_found'; end if;
  perform 1 from rn_leases where id = v_row.lease_id for update;
  select * into v_row from rn_deposit_moves where id = p_move for update;
  if v_row.voided_at is not null then raise exception 'already_voided'; end if;
  if v_row.kind = 'received' then
    select coalesce(sum(held), 0) into v_held from rn_deposits where lease_id = v_row.lease_id and tenant_id = v_tenant;
    if v_held < v_row.amount then raise exception 'more_than_held'; end if;
  end if;
  update rn_deposit_moves set voided_at = now(), voided_by = auth.uid(), void_reason = left(btrim(p_reason), 200) where id = p_move;
end $$;

create function public.rn_deposit_move(p_lease uuid, p_kind text, p_amount numeric, p_day date default null, p_note text default null, p_client_ref uuid default null) returns uuid
language sql security invoker set search_path = public, private as $$ select private.rn_deposit_move(p_lease, p_kind, p_amount, p_day, p_note, p_client_ref) $$;
create function public.rn_void_deposit_move(p_move uuid, p_reason text) returns void
language sql security invoker set search_path = public, private as $$ select private.rn_void_deposit_move(p_move, p_reason) $$;
revoke all on function private.rn_deposit_move(uuid, text, numeric, date, text, uuid) from public, anon;
revoke all on function public.rn_deposit_move(uuid, text, numeric, date, text, uuid) from public, anon;
revoke all on function private.rn_void_deposit_move(uuid, text) from public, anon;
revoke all on function public.rn_void_deposit_move(uuid, text) from public, anon;
grant execute on function private.rn_deposit_move(uuid, text, numeric, date, text, uuid) to authenticated;
grant execute on function public.rn_deposit_move(uuid, text, numeric, date, text, uuid) to authenticated;
grant execute on function private.rn_void_deposit_move(uuid, text) to authenticated;
grant execute on function public.rn_void_deposit_move(uuid, text) to authenticated;

create table public.rn_settings (
  tenant_id uuid primary key default private.current_tenant() references public.tenants(id) on delete cascade,
  reminders boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.rn_settings enable row level security;
create policy rn_settings_sel on public.rn_settings for select to authenticated
  using (tenant_id = (select private.current_tenant()));
create policy rn_settings_ins on public.rn_settings for insert to authenticated
  with check (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) in ('owner','manager'));
create policy rn_settings_upd on public.rn_settings for update to authenticated
  using (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) in ('owner','manager'))
  with check (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) in ('owner','manager'));
revoke all on public.rn_settings from anon, authenticated;
grant select, insert, update on public.rn_settings to authenticated;

-- One business failing must not stop the others, so each lease and each business runs in its own block.
create function private.rn_daily() returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare r record; v_bills int := 0; v_sms int := 0; v_failed int := 0; v_today date := private.rn_today();
begin
  for r in select id from rn_leases where status = 'active' loop
    begin
      v_bills := v_bills + private.rn_generate_for_lease(r.id, v_today);
    exception when others then v_failed := v_failed + 1; raise warning 'rn_daily lease %: %', r.id, sqlerrm;
    end;
  end loop;
  for r in select s.tenant_id from rn_settings s join tenants t on t.id = s.tenant_id and t.status in ('active', 'trial') where s.reminders loop
    begin
      v_sms := v_sms + private.rn_queue_reminders_for(r.tenant_id, v_today);
    exception when others then v_failed := v_failed + 1; raise warning 'rn_daily business %: %', r.tenant_id, sqlerrm;
    end;
  end loop;
  return jsonb_build_object('bills', v_bills, 'reminders', v_sms, 'failed', v_failed);
end $$;
revoke all on function private.rn_daily() from public, anon, authenticated;

-- 21:05 UTC = 00:05 in Addis Ababa. (No cron on a local test database.)
do $cron$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('rn-daily', '5 21 * * *', 'select private.rn_daily()');
  end if;
end $cron$;
