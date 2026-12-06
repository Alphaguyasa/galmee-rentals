-- rn_owner_summary test. Run with Supabase `execute_sql` after the migration (or wrapped with it in one block);
-- it RAISES so everything rolls back. Uses the existing demo owners (no auth.users writes), adds a test property
-- and two units, and compares before/after.
do $$
declare
  tr uuid := '00b4b816-22b6-4180-b9a8-8a48c2c380c8';  -- Galmee Rentals Demo
  us uuid := 'be7a0fe8-3fe1-44d9-a8e4-29865d91a28f';  -- its owner
  up uuid := 'b2a3e6ed-0def-44d1-89da-37d08f451de2';  -- Galmee Pharmacy Demo owner
  pr uuid; u1 uuid; u2 uuid; le uuid; due_left numeric; b record; x record; r text := '';
  today date := (now() at time zone 'Africa/Addis_Ababa')::date;
begin
  insert into public.rn_properties(tenant_id, name) values (tr, 'Test house') returning id into pr;
  insert into public.rn_units(tenant_id, property_id, label, kind, monthly_rent) values (tr, pr, 'T-1', 'room', 3000) returning id into u1;
  insert into public.rn_units(tenant_id, property_id, label, kind, monthly_rent) values (tr, pr, 'T-2', 'room', 2500) returning id into u2;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);
  select * into b from public.rn_owner_summary;
  r := r || 'rows=' || (select count(*) from public.rn_owner_summary) || ' (expect 1); ';
  r := r || 'day=' || (b.day = today) || ' (expect true); ';

  le := public.rn_start_lease(u1, 'Summary Renter', '0911000951', today - 40, 3000, 1, 0, null);
  perform set_config('role', 'postgres', true);
  insert into public.rn_rent_invoices(tenant_id, lease_id, eth_year, eth_month, due_on, amount)
    values (tr, le, 2017, 12, today - 10, 3000);
  perform set_config('role', 'authenticated', true);
  perform public.rn_record_payment(le, 1000, 'cash', null, null);
  perform public.rn_record_payment(le, 500, 'telebirr', 'TX-R', null);
  select coalesce(sum(balance), 0) into due_left from public.rn_rent_invoices where lease_id = le and not voided and balance > 0 and due_on <= today;

  select * into x from public.rn_owner_summary;
  r := r || 'tx+' || (x.tx_count - b.tx_count) || ' sales+' || (x.sales_total - b.sales_total) || ' cash+' || (x.cash_total - b.cash_total)
       || ' credit=' || x.credit_total || ' (expect tx+2 sales+1500.00 cash+1000.00 credit=0.00); ';
  r := r || 'due left>0=' || (due_left > 0) || ' owed+ = due left: ' || ((x.owed_total - b.owed_total) = due_left)
       || ' attention+' || (x.attention_count - b.attention_count) || ' (expect true true attention+1); ';
  r := r || 'telebirr+' || ((x.extra->>'telebirr_total')::numeric - (b.extra->>'telebirr_total')::numeric)
       || ' occupied+' || ((x.extra->>'occupied_units')::int - (b.extra->>'occupied_units')::int)
       || ' vacant+' || ((x.extra->>'vacant_units')::int - (b.extra->>'vacant_units')::int)
       || ' (expect telebirr+500.00 occupied+1 vacant+-1); ';
  r := r || 'no names=' || (x.extra::text not like '%Summary%' and x.extra::text not like '%0911000951%') || ' (expect true); ';

  perform set_config('request.jwt.claims', json_build_object('sub', up, 'role', 'authenticated')::text, true);
  r := r || 'pharmacy owner sees rentals=' || (select count(*) from public.rn_owner_summary) || ' (expect 0); ';

  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin
    perform 1 from public.rn_owner_summary;
    r := r || 'anon=allowed (expect permission denied); ';
  exception when insufficient_privilege then r := r || 'anon=permission denied (expect permission denied); ';
  end;
  perform set_config('role', 'postgres', true);
  r := r || 'authenticated may write=' || (has_table_privilege('authenticated', 'public.rn_owner_summary', 'UPDATE')
       or has_table_privilege('authenticated', 'public.rn_owner_summary', 'INSERT')) || ' (expect false); ';
  raise exception 'RN_SUMMARY_TEST_RESULTS: %', r;
end $$;
