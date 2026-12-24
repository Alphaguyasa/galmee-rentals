-- Test for 20261224220000_rn_repairs.sql (run after it). Always rolls back; prints RESULTS: ...
do $test$
declare
  ta uuid := gen_random_uuid(); tb uuid := gen_random_uuid();
  uo uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid();
  d date := private.rn_today(); p uuid; p2 uuid; un uuid; un2 uuid; cu uuid; le uuid; r uuid; r2 uuid; r3 uuid; ref uuid := gen_random_uuid(); v text; n int; res text := '';
begin
  insert into auth.users(id, aud, role, email) select u, 'authenticated', 'authenticated', u || '@test.invalid' from unnest(array[uo, us, ub]) u;
  insert into public.tenants(id, name, vertical) values (ta, 'Rent A', 'rentals'), (tb, 'Rent B', 'rentals');
  insert into public.profiles(user_id, tenant_id, full_name, role) values (uo, ta, 'Owner', 'owner'), (us, ta, 'Collector', 'staff'), (ub, tb, 'B owner', 'owner');
  insert into public.rn_properties(tenant_id, name) values (ta, 'Compound') returning id into p;
  insert into public.rn_properties(tenant_id, name) values (ta, 'Shops') returning id into p2;
  insert into public.rn_units(tenant_id, property_id, label, monthly_rent) values (ta, p, '1', 3000) returning id into un;
  insert into public.rn_units(tenant_id, property_id, label, monthly_rent) values (ta, p2, '1', 3000) returning id into un2;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
  le := public.rn_start_lease(un, 'Hana', '0911000002', d - 10, 3000, 1, 0, gen_random_uuid());

  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);
  r := public.rn_log_report(p, un, '  The tap drips  ', true, ref);
  r2 := public.rn_log_report(p, un, 'again', false, ref);
  select format('%s/%s/%s/%s/%s', seq, body, urgent, lease_id = le, steps->0->>'by') into v from public.rn_maintenance_reports where id = r;
  res := res || format('written down=%s (expect 1/The tap drips/t/t/Collector); sent twice is one=%s (expect t); ', v, r = r2);
  r3 := public.rn_log_report(p, null, 'The gate does not close', null, gen_random_uuid());
  select format('%s/%s', seq, lease_id is null) into v from public.rn_maintenance_reports where id = r3; res := res || format('a whole building=%s (expect 2/t); ', v);
  begin perform public.rn_log_report(p, un2, 'Broken window', false, gen_random_uuid()); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('door of another building=%s (expect unit_not_found); ', v);
  begin perform public.rn_log_report(p, un, ' x ', false, gen_random_uuid()); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('no words=%s (expect reason_required); ', v);
  begin perform public.rn_set_report_status(r, 'assigned', ' ', null); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('given to nobody=%s (expect reason_required); ', v);
  perform public.rn_set_report_status(r, 'assigned', 'Plumber Ali', null);
  perform public.rn_set_report_status(r, 'assigned', 'Plumber Girma', null);
  begin perform public.rn_set_report_status(r, 'fixed', null, 500); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('staff write a cost=%s (expect not_allowed); ', v);
  select status || '/' || assigned_to into v from public.rn_maintenance_reports where id = r; res := res || format('still with=%s (expect assigned/Plumber Girma); ', v);
  perform public.rn_set_report_status(r3, 'fixed', 'New hinge', null);
  begin perform public.rn_set_report_status(r3, 'dismissed', 'Not ours', null); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('closed twice=%s (expect report_closed); ', v);

  perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
  begin perform public.rn_set_report_status(r, 'dismissed', null, null); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('dismissed without a word=%s (expect reason_required); ', v);
  begin perform public.rn_set_report_status(r, 'assigned', 'Ali', 100); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('a cost before it is fixed=%s (expect bad_amount); ', v);
  perform public.rn_set_report_status(r, 'fixed', 'New washer', 350.5);
  perform public.rn_set_report_status(r, 'fixed', 'New washer', 350.5);
  select format('%s/%s/%s/%s', (select count(*) from public.rn_costs), c.amount, c.kind, c.note) into v from public.rn_maintenance_reports m join public.rn_costs c on c.id = m.cost_id where m.id = r;
  res := res || format('the cost once=%s (expect 1/350.50/repair/#1 The tap drips); ', v);
  perform public.rn_set_report_status(r, 'open', 'Drips again', null);
  select format('%s/%s/%s', status, closed_at is null, jsonb_array_length(steps)) into v from public.rn_maintenance_reports where id = r; res := res || format('opened again=%s (expect open/t/5); ', v);
  begin update public.rn_maintenance_reports set body = 'x y z'; v := 'ok'; exception when insufficient_privilege then v := 'denied'; end; res := res || format('past the function=%s (expect denied); ', v);

  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  select count(*) into n from public.rn_maintenance_reports; res := res || format('other business sees=%s (expect 0); ', n);
  begin perform public.rn_set_report_status(r, 'fixed', null, null); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('other business closes=%s (expect report_not_found); ', v);
  begin perform public.rn_log_report(p, null, 'Broken window', false, gen_random_uuid()); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('other business writes=%s (expect property_not_found); ', v);
  perform set_config('role', 'anon', true); perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin perform public.rn_log_report(p, null, 'Broken window', false, gen_random_uuid()); v := 'ok'; exception when insufficient_privilege then v := 'denied'; end; res := res || format('signed out=%s (expect denied)', v);
  perform set_config('role', 'postgres', true);
  raise exception 'RESULTS: %', res;
end $test$;
