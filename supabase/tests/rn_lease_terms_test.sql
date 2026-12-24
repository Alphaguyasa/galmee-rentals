-- Test for 20261224223000_rn_lease_terms.sql (run after it). Always rolls back; prints RESULTS: ...
do $test$
declare
  ta uuid := gen_random_uuid(); tb uuid := gen_random_uuid(); uo uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid();
  d date := private.rn_today(); p uuid; un uuid; le uuid; v text; n int; res text := '';
begin
  insert into auth.users(id, aud, role, email) select u, 'authenticated', 'authenticated', u || '@test.invalid' from unnest(array[uo, us, ub]) u;
  insert into public.tenants(id, name, vertical) values (ta, 'Rent A', 'rentals'), (tb, 'Rent B', 'rentals');
  insert into public.profiles(user_id, tenant_id, full_name, role) values (uo, ta, 'Owner', 'owner'), (us, ta, 'Collector', 'staff'), (ub, tb, 'B owner', 'owner');
  insert into public.rn_properties(tenant_id, name) values (ta, 'Compound') returning id into p;
  insert into public.rn_units(tenant_id, property_id, label, monthly_rent) values (ta, p, '1', 3000) returning id into un;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
  le := public.rn_start_lease(un, 'Hana', '0911000002', d - 10, 3000, 1, 0, gen_random_uuid());
  perform public.rn_set_lease_term(le, d + 300);
  perform public.rn_set_lease_term(le, d + 300);
  perform public.rn_set_lease_term(le, d + 700);
  select format('%s/%s', until = d + 700, earlier = array[d + 300]) into v from public.rn_lease_terms where lease_id = le; res := res || format('set and changed=%s (expect t/t); ', v);
  begin perform public.rn_set_lease_term(le, d - 10); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('before it began=%s (expect bad_date); ', v);
  perform public.rn_set_lease_term(le, d - 1);
  select (until = d - 1)::text into v from public.rn_lease_terms where lease_id = le; res := res || format('already over=%s (expect true); ', v);
  begin insert into public.rn_lease_terms(lease_id, until) values (le, d); v := 'ok'; exception when insufficient_privilege then v := 'denied'; end; res := res || format('past the function=%s (expect denied); ', v);
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);
  begin perform public.rn_set_lease_term(le, d + 5); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('a collector=%s (expect not_allowed); ', v);
  select count(*) into n from public.rn_lease_terms; res := res || format('a collector sees=%s (expect 1); ', n);
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  begin perform public.rn_set_lease_term(le, d + 5); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('other business=%s (expect lease_not_found); ', v);
  select count(*) into n from public.rn_lease_terms; res := res || format('other business sees=%s (expect 0); ', n);
  perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
  perform public.rn_set_lease_term(le, null);
  select count(*) into n from public.rn_lease_terms; res := res || format('taken off=%s (expect 0); ', n);
  perform public.rn_end_lease(le, d);
  begin perform public.rn_set_lease_term(le, d + 5); v := 'ok'; exception when others then v := sqlerrm; end; res := res || format('ended=%s (expect lease_not_active); ', v);
  perform set_config('role', 'anon', true); perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin perform public.rn_set_lease_term(le, d + 5); v := 'ok'; exception when insufficient_privilege then v := 'denied'; end; res := res || format('signed out=%s (expect denied)', v);
  perform set_config('role', 'postgres', true);
  raise exception 'RESULTS: %', res;
end $test$;
