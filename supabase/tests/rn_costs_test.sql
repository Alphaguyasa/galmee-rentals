-- Test for 20261223153000_rn_costs.sql (run after it). Always rolls back; prints RESULTS: ...
do $test$
declare
  ta uuid := gen_random_uuid(); tb uuid := gen_random_uuid();
  uo uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid();
  d date := private.rn_today(); p uuid; p2 uuid; un uuid; un2 uuid; c uuid; c2 uuid; ref uuid := gen_random_uuid(); v text; n int; res text := '';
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
  c := public.rn_add_cost(p, un, 'repair', 1200.456, d, ' New lock ', ref);
  c2 := public.rn_add_cost(p, un, 'repair', 9999, d, 'again', ref);
  select amount || '/' || note || '/' || created_by_name into v from public.rn_costs where id = c;
  res := res || format('saved=%s (expect 1200.46/New lock/Owner); retry same row=%s (expect t); ', v, c = c2);
  perform public.rn_add_cost(p, null, 'tax', 5000, d - 30, null, gen_random_uuid());
  begin perform public.rn_add_cost(p, un2, 'repair', 10, d, null, gen_random_uuid()); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('door of another building=%s (expect unit_not_found); ', v);
  begin perform public.rn_add_cost(p, null, 'other', 10, d, ' ', gen_random_uuid()); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('other without a note=%s (expect reason_required); ', v);
  begin perform public.rn_add_cost(p, null, 'repair', 0.001, d, null, gen_random_uuid()); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('nothing=%s (expect bad_amount); ', v);
  begin perform public.rn_add_cost(p, null, 'repair', 10, d + 1, null, gen_random_uuid()); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('tomorrow=%s (expect bad_date); ', v);
  begin perform public.rn_add_cost(p, null, 'party', 10, d, null, gen_random_uuid()); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('kind=%s (expect bad_kind); ', v);
  begin perform public.rn_void_cost(c, ' '); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('cancel without a reason=%s (expect reason_required); ', v);
  perform public.rn_void_cost(c, 'Paid by the renter');
  begin perform public.rn_void_cost(c, 'again'); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('twice=%s (expect already_voided); ', v);
  select count(*) || '/' || sum(amount) filter (where voided_at is null) into v from public.rn_costs; res := res || format('kept=%s (expect 2/5000.00); ', v);
  begin update public.rn_costs set amount = 1; v := 'ok'; exception when insufficient_privilege then v := 'denied'; end; res := res || format('edit=%s (expect denied); ', v);
  begin delete from public.rn_costs; v := 'ok'; exception when insufficient_privilege then v := 'denied'; end; res := res || format('delete=%s (expect denied); ', v);
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);
  select count(*) into n from public.rn_costs; res := res || format('staff see=%s (expect 0); ', n);
  begin perform public.rn_add_cost(p, null, 'repair', 10, d, null, gen_random_uuid()); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('staff add=%s (expect not_allowed); ', v);
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  select count(*) into n from public.rn_costs; res := res || format('other business sees=%s (expect 0); ', n);
  begin perform public.rn_add_cost(p, null, 'repair', 10, d, null, gen_random_uuid()); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('other business adds=%s (expect property_not_found); ', v);
  begin perform public.rn_void_cost(c2, 'mine now'); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('other business cancels=%s (expect cost_not_found); ', v);
  perform set_config('role', 'anon', true); perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin perform public.rn_add_cost(p, null, 'repair', 10, d, null, gen_random_uuid()); v := 'ok'; exception when insufficient_privilege then v := 'denied'; end; res := res || format('signed out=%s (expect denied); ', v);
  perform set_config('role', 'postgres', true);
  raise exception 'RESULTS: %', res;
end $test$;
