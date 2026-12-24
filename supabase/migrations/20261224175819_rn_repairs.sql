-- rn_repairs: what is broken, for which door or building, and how far the repair is. Until now a leaking roof lived in a
-- phone call: nobody could see what is still open, how long a renter has waited, or what a door costs in repairs.
--
-- * rn_maintenance_reports: open -> assigned (who does it) -> fixed, or dismissed with the reason. Everybody in the business
--   may write one down and move it on. One closed by mistake can be opened again. Every step stays, with who and when.
-- * Fixed with an amount writes a cost of the kind "repair" in rn_costs, once, for owner and managers (staff do not see
--   costs and cannot add one).
-- * Each has a number of its own in the business (27), to say on the phone.
-- * The renter comes from the active rental of the door. `reported_via = 'bot'` and photo_paths are for reports by Telegram, later.
-- * No existing table or function changes.

create table public.rn_maintenance_reports (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  seq int not null,
  property_id uuid not null,
  unit_id uuid,
  lease_id uuid,
  body text not null check (char_length(btrim(body)) between 3 and 500),
  photo_paths text[] not null default '{}' check (cardinality(photo_paths) <= 3),
  urgent boolean not null default false,
  status text not null default 'open' check (status in ('open', 'assigned', 'fixed', 'dismissed')),
  assigned_to text check (char_length(assigned_to) <= 120),
  cost_id uuid,
  reported_via text not null default 'staff' check (reported_via in ('staff', 'bot')),
  steps jsonb not null default '[]',
  client_ref uuid not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  unique (tenant_id, seq),
  unique (tenant_id, client_ref),
  foreign key (tenant_id, property_id) references public.rn_properties(tenant_id, id),
  foreign key (tenant_id, unit_id) references public.rn_units(tenant_id, id),
  foreign key (tenant_id, lease_id) references public.rn_leases(tenant_id, id),
  foreign key (cost_id) references public.rn_costs(id) on delete set null,
  check ((status in ('fixed', 'dismissed')) = (closed_at is not null))
);
create index rn_maintenance_reports_open_idx on public.rn_maintenance_reports (tenant_id, created_at) where closed_at is null;
create index rn_maintenance_reports_property_idx on public.rn_maintenance_reports (tenant_id, property_id, created_at);
create index rn_maintenance_reports_unit_idx on public.rn_maintenance_reports (tenant_id, unit_id, created_at) where unit_id is not null;
create index rn_maintenance_reports_lease_idx on public.rn_maintenance_reports (tenant_id, lease_id) where lease_id is not null;
create index rn_maintenance_reports_cost_idx on public.rn_maintenance_reports (cost_id) where cost_id is not null;

alter table public.rn_maintenance_reports enable row level security;
revoke all on public.rn_maintenance_reports from anon, authenticated;
grant select on public.rn_maintenance_reports to authenticated;
create policy rn_maintenance_reports_sel on public.rn_maintenance_reports for select to authenticated using (tenant_id = (select private.current_tenant()));

create function private.rn_step(p_status text, p_note text) returns jsonb language sql stable security definer set search_path = public, private as $$
  select jsonb_strip_nulls(jsonb_build_object('status', p_status, 'note', p_note, 'by', (select full_name from profiles where user_id = auth.uid()), 'at', now())) $$;
revoke all on function private.rn_step(text, text) from public, anon, authenticated;

create function private.rn_log_report(p_property uuid, p_unit uuid, p_body text, p_urgent boolean, p_client_ref uuid)
returns uuid language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.rn_require_tenant();
  v_body text := btrim(coalesce(p_body, ''));
  v_lease uuid;
  v_id uuid;
begin
  if p_client_ref is null then raise exception 'bad_ref'; end if;
  if char_length(v_body) not between 3 and 500 then raise exception 'reason_required'; end if;
  -- One at a time in a business, so numbers have no gaps and a repeated tap finds the first one.
  perform pg_advisory_xact_lock(hashtext('rn_report:' || v_tenant::text));
  select id into v_id from rn_maintenance_reports where tenant_id = v_tenant and client_ref = p_client_ref;
  if found then return v_id; end if;
  perform 1 from rn_properties where id = p_property and tenant_id = v_tenant;
  if not found then raise exception 'property_not_found'; end if;
  if p_unit is not null then
    perform 1 from rn_units where id = p_unit and tenant_id = v_tenant and property_id = p_property;
    if not found then raise exception 'unit_not_found'; end if;
    select id into v_lease from rn_leases where unit_id = p_unit and tenant_id = v_tenant and status = 'active' limit 1;
  end if;
  insert into rn_maintenance_reports (tenant_id, seq, property_id, unit_id, lease_id, body, urgent, steps, client_ref, created_by)
  values (v_tenant, coalesce((select max(seq) from rn_maintenance_reports where tenant_id = v_tenant), 0) + 1, p_property, p_unit, v_lease, v_body, coalesce(p_urgent, false),
          jsonb_build_array(private.rn_step('open', null)), p_client_ref, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- What is written is what holds afterwards. p_note: who does it (assigned), why (dismissed), or what was done.
create function private.rn_set_report_status(p_report uuid, p_status text, p_note text, p_cost numeric)
returns void language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.rn_require_tenant();
  r rn_maintenance_reports%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_cost uuid;
begin
  if p_status is null or p_status not in ('open', 'assigned', 'fixed', 'dismissed') then raise exception 'bad_status'; end if;
  if char_length(v_note) > 120 then raise exception 'bad_note'; end if;
  select * into r from rn_maintenance_reports where id = p_report and tenant_id = v_tenant for update;
  if not found then raise exception 'report_not_found'; end if;
  if r.status = p_status and p_status <> 'assigned' then return; end if;
  -- A closed one has to be opened first, so that a late tap on an old screen does not close it a second time in another way.
  if r.closed_at is not null and p_status <> 'open' then raise exception 'report_closed'; end if;
  if p_status = 'assigned' and v_note is null then raise exception 'reason_required'; end if;
  if p_status = 'dismissed' and coalesce(char_length(v_note), 0) < 3 then raise exception 'reason_required'; end if;
  if coalesce(p_cost, 0) <> 0 then
    if p_status <> 'fixed' or p_cost < 0 then raise exception 'bad_amount'; end if;
    -- The row is locked and a second tap ends above, so this happens once; opened and fixed again is a second repair with its own cost.
    v_cost := private.rn_add_cost(r.property_id, r.unit_id, 'repair', p_cost, private.rn_today(), left(format('#%s %s', r.seq, r.body), 200), gen_random_uuid());
  end if;
  update rn_maintenance_reports set
    status = p_status,
    assigned_to = case when p_status = 'assigned' then v_note else assigned_to end,
    closed_at = case when p_status in ('fixed', 'dismissed') then now() end,
    cost_id = coalesce(v_cost, cost_id),
    steps = steps || private.rn_step(p_status, v_note)
  where id = r.id;
end $$;

create function public.rn_log_report(p_property uuid, p_unit uuid, p_body text, p_urgent boolean, p_client_ref uuid)
returns uuid language sql security invoker set search_path = public, private as $$ select private.rn_log_report(p_property, p_unit, p_body, p_urgent, p_client_ref) $$;
create function public.rn_set_report_status(p_report uuid, p_status text, p_note text, p_cost numeric)
returns void language sql security invoker set search_path = public, private as $$ select private.rn_set_report_status(p_report, p_status, p_note, p_cost) $$;

do $$
declare f text;
begin
  foreach f in array array['rn_log_report(uuid,uuid,text,boolean,uuid)', 'rn_set_report_status(uuid,text,text,numeric)'] loop
    execute format('revoke all on function private.%s from public, anon', f);
    execute format('grant execute on function private.%s to authenticated', f);
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  if to_regprocedure('private.apply_write_locks()') is not null then perform private.apply_write_locks(); end if;
  if to_regprocedure('private.apply_hold_policies()') is not null then perform private.apply_hold_policies(); end if;
end $$;
