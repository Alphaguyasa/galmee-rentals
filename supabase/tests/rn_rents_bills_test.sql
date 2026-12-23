-- Test for 20261222232000_rn_rents_bills.sql (run after it). Always rolls back; prints RESULTS: ...
do $test$
declare
  ta uuid := gen_random_uuid(); tb uuid := gen_random_uuid();
  uo uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid();
  today date := private.rn_today();
  e int[] := private.rn_to_ethiopian(private.rn_today());
  cur_m int := least(e[2], 12); ny int; nm int;
  pr uuid; u1 uuid; l uuid; p1 uuid; p2 uuid; p3 uuid; k uuid; k2 uuid; c uuid; r uuid := gen_random_uuid(); cust uuid;
  first date; n int; v text; res text := '';
begin
  ny := case when cur_m = 12 then e[1] + 1 else e[1] end; nm := case when cur_m = 12 then 1 else cur_m + 1 end;
  first := private.rn_from_ethiopian(e[1], cur_m, 1);
  insert into public.tenants(id, name, vertical) values (ta, 'Doors A', 'rentals'), (tb, 'Doors B', 'rentals');
  if to_regclass('auth.users') is not null then
    insert into auth.users(id, aud, role, email) values (uo, 'authenticated', 'authenticated', 'rnb-o@test.invalid'),
      (us, 'authenticated', 'authenticated', 'rnb-s@test.invalid'), (ub, 'authenticated', 'authenticated', 'rnb-b@test.invalid');
  end if;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (uo, ta, 'Owner', 'owner'), (us, ta, 'Clerk', 'staff'), (ub, tb, 'B owner', 'owner');
  insert into public.rn_properties(tenant_id, name) values (ta, 'Bole') returning id into pr;
  insert into public.rn_units(tenant_id, property_id, label, kind, monthly_rent) values (ta, pr, '1', 'room', 4000) returning id into u1;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
  -- moved in on the first of this Ethiopian month: one bill of 4000
  l := public.rn_start_lease(u1, 'Fatuma', '0911900002', first, 4000, 1, 0, gen_random_uuid());
  select customer_id into cust from public.rn_leases where id = l;
  p1 := public.rn_record_payment(l, 1000, 'cash', null, gen_random_uuid());

  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);
  v := '';
  begin perform public.rn_change_rent(l, 5000, e[1], cur_m); exception when others then v := v || sqlerrm || ' '; end;
  begin perform public.rn_add_charge(l, 'water', 100, today, null, gen_random_uuid()); exception when others then v := v || sqlerrm || ' '; end;
  begin perform public.rn_cancel_payment(p1, 'wrong renter'); exception when others then v := v || sqlerrm; end;
  res := res || format('clerk=%s (expect not_allowed not_allowed not_allowed); ', v);

  perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
  v := '';
  begin perform public.rn_change_rent(l, 0, e[1], cur_m); exception when others then v := v || sqlerrm || ' '; end;
  begin perform public.rn_change_rent(l, 5000, e[1] - 1, cur_m); exception when others then v := v || sqlerrm || ' '; end;
  begin perform public.rn_change_rent(l, 900, e[1], cur_m); exception when others then v := v || sqlerrm; end;
  res := res || format('refused=%s (expect bad_amount bad_month month_paid); ', v);
  perform public.rn_change_rent(l, 5000, ny, nm);
  res := res || format('later rent leaves this month: rent=%s bill=%s (expect 4000.00 4000.00); ', (select monthly_rent from public.rn_leases where id = l), (select amount from public.rn_rent_invoices where lease_id = l));
  perform public.rn_change_rent(l, 4500, e[1], cur_m);
  select amount || ' ' || paid || ' ' || balance into v from public.rn_rent_invoices where lease_id = l;
  res := res || format('from this month=%s rent=%s (expect 4500.00 1000.00 3500.00, 4500.00); ', v, (select monthly_rent from public.rn_leases where id = l));
  reset role;
  perform private.rn_generate_for_lease(l, private.rn_from_ethiopian(ny, nm, 3));
  select string_agg(amount::text, ',' order by due_on) || ' ' || (select monthly_rent from public.rn_leases where id = l) into v from public.rn_rent_invoices where lease_id = l;
  res := res || format('next month billed=%s (expect 4500.00,5000.00 5000.00); ', v);
  select string_agg(old_rent || '>' || new_rent, ',' order by from_year, from_month) into v from public.rn_rent_changes where lease_id = l;
  res := res || format('history=%s (expect 4000.00>4500.00,4000.00>5000.00); ', v);
  res := res || format('billed again adds nothing=%s (expect 0); ', private.rn_generate_for_lease(l, private.rn_from_ethiopian(ny, nm, 3)));

  perform set_config('role', 'authenticated', true);
  k := public.rn_add_charge(l, 'electricity', 350, today, 'Meter 1204', r); k2 := public.rn_add_charge(l, 'electricity', 350, today, 'Meter 1204', r);
  perform public.rn_add_charge(l, 'water', 80, today, null, gen_random_uuid());
  begin perform public.rn_add_charge(l, 'other', 80, today, ' ', gen_random_uuid()); v := 'saved'; exception when others then v := sqlerrm; end;
  res := res || format('charge once=%s other without words=%s open=%s (expect t reason_required 8930.00); ', k = k2, v, (select open_balance from public.rn_lease_board where id = l));
  p2 := public.rn_record_payment(l, 3500, 'telebirr', null, gen_random_uuid());
  p3 := public.rn_record_payment(l, 5600, 'cash', null, gen_random_uuid());
  res := res || format('paid ahead: open=%s advance=%s kinds=%s (expect 0.00 170.00 3); ', (select open_balance from public.rn_lease_board where id = l), (select advance from public.rn_leases where id = l),
    (select count(distinct m->>'k') from public.rn_payments p, jsonb_array_elements(p.receipt->'months') m where p.id in (p2, p3)));
  begin perform public.rn_void_charge(k, 'wrong meter'); v := 'voided'; exception when others then v := sqlerrm; end;
  res := res || format('paid charge=%s (expect charge_paid); ', v);
  k := public.rn_cancel_payment(p3, 'typed twice'); k2 := public.rn_cancel_payment(p3, 'again');
  select string_agg(kind || ':' || balance, ',' order by due_on, kind) into v from public.rn_rent_invoices where lease_id = l;
  res := res || format('cancel once=%s advance=%s open=%s (expect t 0.00 5430.00) %s; ', k = k2, (select advance from public.rn_leases where id = l), (select open_balance from public.rn_lease_board where id = l), v);
  select sum(case type when 'debt' then amount else -amount end)::text into v from public.credit_ledger where customer_id = cust;
  res := res || format('ledger=%s (expect 5430.00); ', v);
  select id into c from public.rn_rent_invoices where lease_id = l and kind = 'water';
  begin perform public.rn_void_charge((select id from public.rn_rent_invoices where lease_id = l and kind = 'rent' limit 1), 'rent'); v := 'voided'; exception when others then v := sqlerrm; end;
  res := res || format('rent is no charge=%s (expect charge_not_found); ', v);
  -- whatever is still open on the water bill decides whether it can go
  if (select paid from public.rn_rent_invoices where id = c) = 0 then perform public.rn_void_charge(c, 'wrong door'); perform public.rn_void_charge(c, 'wrong door'); end if;
  select sum(case type when 'debt' then amount else -amount end)::text into v from public.credit_ledger where customer_id = cust;
  res := res || format('open and ledger still agree=%s (expect t); ', v::numeric = (select open_balance from public.rn_lease_board where id = l));
  select tx_count || ' ' || sales_total || ' ' || cash_total || ' ' || (extra->>'cancelled_total') into v from public.rn_owner_summary where tenant_id = ta;
  res := res || format('summary=%s (expect 3 4500.00 1000.00 5600.00); ', v);
  select count(*) into n from public.rn_invoice_board where lease_id = l and kind = 'electricity' and note = 'Meter 1204';
  res := res || format('board shows kind=%s (expect 1); ', n);

  perform public.rn_add_charge(l, 'electricity', 60, today + 40, null, gen_random_uuid());
  perform public.rn_end_lease(l, today);
  select string_agg(kind, ',' order by kind) into v from public.rn_rent_invoices where lease_id = l and due_on > today and not voided;
  res := res || format('after leaving, still due later=%s (expect electricity); ', v);
  perform public.rn_add_charge(l, 'water', 45, today, 'last reading', gen_random_uuid());
  begin perform public.rn_change_rent(l, 6000, ny, nm); v := 'changed'; exception when others then v := sqlerrm; end;
  res := res || format('rent of someone who left=%s (expect lease_not_active); ', v);

  begin insert into public.rn_payment_cancellations(payment_id, lease_id, amount, method, reason) values (p1, l, 1, 'cash', 'sneak'); v := 'saved'; exception when others then v := 'denied'; end;
  begin update public.rn_rent_invoices set amount = 1 where lease_id = l; v := v || ' saved'; exception when others then v := v || ' denied'; end;
  res := res || format('direct writes=%s (expect denied denied); ', v);
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  v := '';
  begin perform public.rn_change_rent(l, 1, ny, nm); exception when others then v := v || sqlerrm || ' '; end;
  begin perform public.rn_add_charge(l, 'water', 1, today, null, gen_random_uuid()); exception when others then v := v || sqlerrm || ' '; end;
  begin perform public.rn_void_charge(c, 'steal'); exception when others then v := v || sqlerrm || ' '; end;
  begin perform public.rn_cancel_payment(p1, 'steal it'); exception when others then v := v || sqlerrm; end;
  res := res || format('B=%s sees %s (expect lease_not_found lease_not_found charge_not_found payment_not_found, 0); ', v, (select count(*) from public.rn_rent_changes) + (select count(*) from public.rn_payment_cancellations));
  reset role;
  insert into public.rn_settings(tenant_id, reminders) values (ta, true) on conflict (tenant_id) do update set reminders = true;
  l := null;
  perform set_config('role', 'authenticated', true); perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
  l := public.rn_start_lease(u1, 'Selam', '0911900003', today, 4000, 1, 0, gen_random_uuid());
  perform public.rn_add_charge(l, 'water', 75, today + 2, null, gen_random_uuid());
  perform public.rn_queue_reminders();
  reset role;
  select string_agg(body, ' | ') into v from public.notifications where tenant_id = ta and body like '%Water bill%';
  res := res || format('sms=%s (expect ... የውሃ 75 ብር ... Water bill for Bole 1, 75 birr, is due in 2 days.); ', v);
  res := res || format('anon=%s (expect f)', has_function_privilege('anon', 'public.rn_cancel_payment(uuid,text)', 'execute') or has_table_privilege('anon', 'public.rn_rent_changes', 'select') or has_function_privilege('authenticated', 'private.rn_generate_for_lease(uuid,date)', 'execute'));
  raise exception 'RESULTS: %', res;
end $test$;
