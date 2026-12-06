-- rn_owner_summary: the rentals business's row of the owner-summary contract (E3 step 12), read by the Telegram
-- bot's /today and /owed. One row per rentals tenant the caller can see (security_invoker), for today in
-- Africa/Addis_Ababa.
--   tx_count / sales_total = rent payments taken today and their total
--   cash_total             = of which cash
--   credit_total           = 0 (no credit sales)
--   owed_total             = unpaid rent already due (invoices due today or earlier, not voided)
--   attention_count        = leases with rent overdue (an invoice past its due day still unpaid)
--   extra                  = telebirr_total, other_total, overdue_total, due_next_7d, occupied_units, vacant_units,
--                            leases_ending_30d
-- Figures only: no renter names or phones cross this view.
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
       coalesce(pa.total, 0)::numeric(14,2) as sales_total,
       coalesce(pa.cash, 0)::numeric(14,2) as cash_total,
       0::numeric(14,2) as credit_total,
       coalesce(iv.due, 0)::numeric(14,2) as owed_total,
       coalesce(iv.overdue_leases, 0)::integer as attention_count,
       jsonb_build_object(
         'telebirr_total', coalesce(pa.telebirr, 0)::numeric(14,2),
         'other_total', coalesce(pa.other, 0)::numeric(14,2),
         'overdue_total', coalesce(iv.overdue, 0)::numeric(14,2),
         'due_next_7d', coalesce(iv.next7, 0)::numeric(14,2),
         'occupied_units', coalesce(un.occupied, 0),
         'vacant_units', coalesce(un.vacant, 0),
         'leases_ending_30d', coalesce(ls.ending, 0)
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
