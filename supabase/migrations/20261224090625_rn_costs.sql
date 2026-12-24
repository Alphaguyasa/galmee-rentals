-- rn_costs: what a property costs its owner: repairs, taxes, a guard, water the owner pays.
-- Until now the app knew what came in but not what was spent, so nobody could see what a building really brings, and the
-- owner statement of an agent could not take a repair off.
--
-- * Written by the owner or a manager, for a property and, when it is about one door, that door. Never edited: a wrong
--   line is cancelled with a reason and stays visible. Staff do not see costs.
-- * Safe to retry with the same client_ref. No existing table or function changes.

create table public.rn_costs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  property_id uuid not null,
  unit_id uuid,
  kind text not null check (kind in ('repair', 'tax', 'utilities', 'wages', 'other')),
  amount numeric(12,2) not null check (amount > 0),
  spent_on date not null,
  note text check (char_length(note) <= 200),
  client_ref uuid not null,
  created_by uuid not null,
  created_by_name text,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid,
  void_reason text check (char_length(void_reason) <= 200),
  unique (tenant_id, client_ref),
  foreign key (tenant_id, property_id) references public.rn_properties(tenant_id, id),
  foreign key (tenant_id, unit_id) references public.rn_units(tenant_id, id),
  check (kind <> 'other' or char_length(btrim(coalesce(note, ''))) >= 2),
  check ((voided_at is null) = (void_reason is null))
);
create index rn_costs_day_idx on public.rn_costs (tenant_id, spent_on);
create index rn_costs_property_idx on public.rn_costs (tenant_id, property_id, spent_on);
create index rn_costs_unit_idx on public.rn_costs (tenant_id, unit_id) where unit_id is not null;

alter table public.rn_costs enable row level security;
revoke all on public.rn_costs from anon, authenticated;
grant select on public.rn_costs to authenticated;
create policy rn_costs_sel on public.rn_costs for select to authenticated
  using (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) in ('owner', 'manager'));

create function private.rn_add_cost(p_property uuid, p_unit uuid, p_kind text, p_amount numeric, p_day date, p_note text, p_client_ref uuid)
returns uuid language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.rn_require_tenant();
  v_amount numeric := round(p_amount, 2);
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 200), '');
  v_id uuid;
begin
  perform private.rn_require_manager();
  if p_client_ref is null then raise exception 'bad_ref'; end if;
  select id into v_id from rn_costs where tenant_id = v_tenant and client_ref = p_client_ref;
  if found then return v_id; end if;
  if p_kind is null or p_kind not in ('repair', 'tax', 'utilities', 'wages', 'other') then raise exception 'bad_kind'; end if;
  if p_kind = 'other' and char_length(coalesce(v_note, '')) < 2 then raise exception 'reason_required'; end if;
  if v_amount is null or v_amount <= 0 or v_amount > 100000000 then raise exception 'bad_amount'; end if;
  if p_day is null or p_day not between private.rn_today() - 731 and private.rn_today() then raise exception 'bad_date'; end if;
  perform 1 from rn_properties where id = p_property and tenant_id = v_tenant;
  if not found then raise exception 'property_not_found'; end if;
  if p_unit is not null then
    perform 1 from rn_units where id = p_unit and tenant_id = v_tenant and property_id = p_property;
    if not found then raise exception 'unit_not_found'; end if;
  end if;
  insert into rn_costs (tenant_id, property_id, unit_id, kind, amount, spent_on, note, client_ref, created_by, created_by_name)
  values (v_tenant, p_property, p_unit, p_kind, v_amount, p_day, v_note, p_client_ref, auth.uid(), (select p.full_name from profiles p where p.user_id = auth.uid()))
  on conflict (tenant_id, client_ref) do nothing
  returning id into v_id;
  if v_id is null then select id into v_id from rn_costs where tenant_id = v_tenant and client_ref = p_client_ref; end if;
  return v_id;
end $$;

create function private.rn_void_cost(p_cost uuid, p_reason text)
returns void language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.rn_require_tenant();
  v_voided timestamptz;
begin
  perform private.rn_require_manager();
  if char_length(btrim(coalesce(p_reason, ''))) < 2 then raise exception 'reason_required'; end if;
  select voided_at into v_voided from rn_costs where id = p_cost and tenant_id = v_tenant for update;
  if not found then raise exception 'cost_not_found'; end if;
  if v_voided is not null then raise exception 'already_voided'; end if;
  update rn_costs set voided_at = now(), voided_by = auth.uid(), void_reason = left(btrim(p_reason), 200) where id = p_cost;
end $$;

create function public.rn_add_cost(p_property uuid, p_unit uuid, p_kind text, p_amount numeric, p_day date, p_note text, p_client_ref uuid)
returns uuid language sql security invoker set search_path = public, private as
$$ select private.rn_add_cost(p_property, p_unit, p_kind, p_amount, p_day, p_note, p_client_ref) $$;
create function public.rn_void_cost(p_cost uuid, p_reason text)
returns void language sql security invoker set search_path = public, private as $$ select private.rn_void_cost(p_cost, p_reason) $$;
revoke all on function private.rn_add_cost(uuid, uuid, text, numeric, date, text, uuid), public.rn_add_cost(uuid, uuid, text, numeric, date, text, uuid) from public, anon;
revoke all on function private.rn_void_cost(uuid, text), public.rn_void_cost(uuid, text) from public, anon;
grant execute on function private.rn_add_cost(uuid, uuid, text, numeric, date, text, uuid), public.rn_add_cost(uuid, uuid, text, numeric, date, text, uuid) to authenticated;
grant execute on function private.rn_void_cost(uuid, text), public.rn_void_cost(uuid, text) to authenticated;

do $$
begin
  if to_regprocedure('private.apply_write_locks()') is not null then perform private.apply_write_locks(); end if;
  if to_regprocedure('private.apply_hold_policies()') is not null then perform private.apply_hold_policies(); end if;
end $$;
