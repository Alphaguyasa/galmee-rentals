-- rn_lease_terms: until when the contract with a renter was agreed. The app knew the day a renter came, but not when the
-- contract runs out, so the talk about a new one (and a new rent) came too late or not at all.
--
-- * One row for a rental, only for active ones; the last day agreed on. Setting it again replaces it and keeps the old day in
--   `earlier`. Empty takes it off. Nothing happens by itself on that day: the rental goes on until somebody ends it.
-- * Owner and managers. No existing table or function changes.

create table public.rn_lease_terms (
  lease_id uuid primary key,
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  until date not null,
  earlier date[] not null default '{}',
  set_by uuid not null default auth.uid(),
  set_at timestamptz not null default now(),
  foreign key (tenant_id, lease_id) references public.rn_leases(tenant_id, id) on delete cascade
);
create index rn_lease_terms_until_idx on public.rn_lease_terms (tenant_id, until);
create index rn_lease_terms_lease_idx on public.rn_lease_terms (tenant_id, lease_id);
alter table public.rn_lease_terms enable row level security;
revoke all on public.rn_lease_terms from anon, authenticated;
grant select on public.rn_lease_terms to authenticated;
create policy rn_lease_terms_sel on public.rn_lease_terms for select to authenticated using (tenant_id = (select private.current_tenant()));

create function private.rn_set_lease_term(p_lease uuid, p_until date)
returns void language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.rn_require_tenant();
  v_lease rn_leases%rowtype;
begin
  perform private.rn_require_manager();
  select * into v_lease from rn_leases where id = p_lease and tenant_id = v_tenant for update;
  if not found then raise exception 'lease_not_found'; end if;
  if v_lease.status <> 'active' then raise exception 'lease_not_active'; end if;
  if p_until is null then
    delete from rn_lease_terms where lease_id = p_lease;
    return;
  end if;
  if p_until <= v_lease.start_on or p_until > private.rn_today() + 365 * 30 then raise exception 'bad_date'; end if;
  insert into rn_lease_terms as x (lease_id, tenant_id, until, set_by) values (p_lease, v_tenant, p_until, auth.uid())
  on conflict (lease_id) do update set
    earlier = case when x.until = excluded.until then x.earlier else x.earlier || x.until end,
    until = excluded.until, set_by = excluded.set_by, set_at = now();
end $$;
create function public.rn_set_lease_term(p_lease uuid, p_until date)
returns void language sql security invoker set search_path = public, private as $$ select private.rn_set_lease_term(p_lease, p_until) $$;
revoke all on function private.rn_set_lease_term(uuid, date), public.rn_set_lease_term(uuid, date) from public, anon;
grant execute on function private.rn_set_lease_term(uuid, date), public.rn_set_lease_term(uuid, date) to authenticated;

do $$
begin
  if to_regprocedure('private.apply_write_locks()') is not null then perform private.apply_write_locks(); end if;
  if to_regprocedure('private.apply_hold_policies()') is not null then perform private.apply_hold_policies(); end if;
end $$;
