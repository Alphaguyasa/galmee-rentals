-- Test for 20261222180000_rn_deposits_daily.sql (run after it). Always rolls back; prints RESULTS: ...
do $test$
declare
  ta uuid := gen_random_uuid(); tb uuid := gen_random_uuid();
  uo uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid();
  d date := private.rn_today();
  p uuid; un uuid; un2 uuid; l uuid; l2 uuid; m uuid; m2 uuid; ref uuid := gen_random_uuid(); n int; j jsonb; v text; res text := '';
begin
  insert into public.tenants(id, name, vertical) values (ta, 'Rent A', 'rentals'), (tb, 'Rent B', 'rentals');
  if to_regclass('auth.users') is not null then
    insert into auth.users(id, aud, role, email) values (uo, 'authenticated', 'authenticated', 'rnd-o@test.invalid'),
      (us, 'authenticated', 'authenticated', 'rnd-s@test.invalid'), (ub, 'authenticated', 'authenticated', 'rnd-b@test.invalid');
  end if;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (uo, ta, 'Owner', 'owner'), (us, ta, 'Collector', 'staff'), (ub, tb, 'B owner', 'owner');
  insert into public.rn_properties(tenant_id, name) values (ta, 'Compound') returning id into p;
  insert into public.rn_units(tenant_id, property_id, label, monthly_rent) values (ta, p, '1', 3000) returning id into un;
  insert into public.rn_units(tenant_id, property_id, label, monthly_rent) values (ta, p, '2', 3000) returning id into un2;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
  l := public.rn_start_lease(un, 'Hana', '0911000001', d, 3000, 5, 6000);
  l2 := public.rn_start_lease(un2, 'Bekele', '0911000002', d, 3000, 5, 0);
  select received || '/' || held into v from public.rn_deposits where lease_id = l;
  res := res || format('new lease deposit=%s (expect 6000.00/6000.00); ', v);
  select count(*) into n from public.rn_deposits where lease_id = l2;
  res := res || format('no deposit no row=%s (expect 0); ', n);
  begin perform public.rn_deposit_move(l, 'kept', 500); v := 'kept'; exception when others then v := sqlerrm; end;
  res := res || format('kept without a reason=%s (expect reason_required); ', v);
  m := public.rn_deposit_move(l, 'kept', 1500, null, 'Broken window', ref);
  m2 := public.rn_deposit_move(l, 'kept', 1500, null, 'Broken window', ref);
  res := res || format('retry same row=%s (expect t); ', m = m2);
  begin perform public.rn_deposit_move(l, 'returned', 4500.01); v := 'returned'; exception when others then v := sqlerrm; end;
  res := res || format('return too much=%s (expect more_than_held); ', v);
  m2 := public.rn_deposit_move(l, 'returned', 4500);
  select received || '/' || returned || '/' || kept || '/' || held into v from public.rn_deposits where lease_id = l;
  res := res || format('after return=%s (expect 6000.00/4500.00/1500.00/0.00); ', v);
  begin perform public.rn_void_deposit_move((select id from public.rn_deposit_moves where lease_id = l and kind = 'received'), 'mistake'); v := 'voided'; exception when others then v := sqlerrm; end;
  res := res || format('void money already out=%s (expect more_than_held); ', v);
  perform public.rn_void_deposit_move(m2, 'Typed on the wrong renter');
  select held::text into v from public.rn_deposits where lease_id = l;
  res := res || format('void return held=%s (expect 4500.00); ', v);
  begin perform public.rn_void_deposit_move(m2, 'again'); v := 'voided'; exception when others then v := sqlerrm; end;
  res := res || format('void twice=%s (expect already_voided); ', v);
  begin perform public.rn_deposit_move(l, 'returned', 1, d + 1); v := 'future'; exception when others then v := sqlerrm; end;
  res := res || format('future day=%s (expect bad_date); ', v);
  begin insert into public.rn_deposit_moves(lease_id, kind, amount, moved_on) values (l, 'received', 1, d); v := 'written'; exception when others then v := 'denied'; end;
  res := res || format('direct write=%s (expect denied); ', v);

  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);
  begin perform public.rn_deposit_move(l, 'returned', 100); v := 'returned'; exception when others then v := sqlerrm; end;
  res := res || format('collector returns=%s (expect not_allowed); ', v);
  begin insert into public.rn_settings(reminders) values (true); v := 'saved'; exception when others then v := 'denied'; end;
  res := res || format('collector settings=%s (expect denied); ', v);
  begin perform private.rn_daily(); v := 'ran'; exception when others then v := 'denied'; end;
  res := res || format('user runs daily=%s (expect denied); ', v);

  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  select count(*) into n from public.rn_deposit_moves; v := n::text;
  begin perform public.rn_deposit_move(l, 'returned', 1); v := v || ' returned'; exception when others then v := v || ' ' || sqlerrm; end;
  res := res || format('B=%s (expect 0 lease_not_found); ', v);

  perform set_config('role', 'postgres', true);
  delete from public.credit_ledger where ref_table = 'rn_rent_invoices' and tenant_id = ta;
  delete from public.rn_rent_invoices where tenant_id = ta;
  j := private.rn_daily();
  res := res || format('daily bills>=2 %s, reminders off %s, failed %s (expect t 0 0); ', (j ->> 'bills')::int >= 2, j ->> 'reminders', j ->> 'failed');
  j := private.rn_daily();
  res := res || format('daily again bills=%s (expect 0); ', j ->> 'bills');
  update public.rn_rent_invoices set due_on = d where tenant_id = ta;
  insert into public.rn_settings(tenant_id, reminders) values (ta, true);
  j := private.rn_daily();
  res := res || format('reminders on=%s failed=%s (expect 2 0); ', j ->> 'reminders', j ->> 'failed');
  perform set_config('role', 'anon', true);
  begin perform 1 from public.rn_deposits; v := 'read'; exception when others then v := 'denied'; end;
  res := res || format('anon=%s (expect denied)', v);
  raise exception 'RESULTS: %', res;
end $test$;
