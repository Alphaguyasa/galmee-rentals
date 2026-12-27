-- rn_repairs_bot test. It RAISES so everything rolls back.
--   sh shared/galmee/core-migrations/tests/local/live_replica.sh projects/galmee-rentals/pending/20261227220000_rn_repairs_bot.sql projects/galmee-rentals/pending/rn_repairs_bot_test.sql
do $$
declare
  r text := ''; t uuid; t2 uuid; own uuid := gen_random_uuid(); sta uuid := gen_random_uuid(); oth uuid := gen_random_uuid(); c1 uuid; c2 uuid; c3 uuid;
  p uuid; u1 uuid; u2 uuid; u3 uuid; l1 uuid; l2 uuid; l3 uuid; j jsonb; k jsonb; n int; v text; f text; d date := current_date;
begin
  insert into auth.users(id, aud, role, email) values (own,'authenticated','authenticated','rb-o@test.invalid'),(sta,'authenticated','authenticated','rb-s@test.invalid'),(oth,'authenticated','authenticated','rb-x@test.invalid');
  insert into public.tenants(name, vertical) values ('RB <Houses>','rentals') returning id into t;
  insert into public.tenants(name, vertical) values ('RB other','rentals') returning id into t2;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (own,t,'Owner','owner'),(sta,t,'Guard','staff'),(oth,t2,'Other','owner');
  insert into public.customers(tenant_id, name) values (t,'Almaz') returning id into c1;
  insert into public.customers(tenant_id, name) values (t,'Bekele') returning id into c2;
  insert into public.customers(tenant_id, name) values (t2,'Chala') returning id into c3;
  insert into public.rn_properties(tenant_id, name) values (t,'Bole') returning id into p;
  insert into public.rn_units(tenant_id, property_id, label, monthly_rent) values (t,p,'1',100) returning id into u1;
  insert into public.rn_units(tenant_id, property_id, label, monthly_rent) values (t,p,'2',100) returning id into u2;
  insert into public.rn_leases(tenant_id, unit_id, customer_id, start_on, monthly_rent, due_day) values (t,u1,c1,d-90,100,5) returning id into l1;
  insert into public.rn_leases(tenant_id, unit_id, customer_id, start_on, monthly_rent, due_day) values (t,u2,c1,d-90,100,5) returning id into l2;
  insert into public.rn_properties(tenant_id, name) values (t2,'Mexico') returning id into p;
  insert into public.rn_units(tenant_id, property_id, label, monthly_rent) values (t2,p,'9',100) returning id into u3;
  insert into public.rn_leases(tenant_id, unit_id, customer_id, start_on, monthly_rent, due_day) values (t2,u3,c3,d-90,100,5) returning id into l3;
  insert into public.bot_links(tenant_id, kind, user_id, chat_id, lang) values (t,'owner',own,'700001','am'),(t2,'owner',oth,'700002','en'),(t,'staff',sta,'700003','en');
  insert into public.bot_links(tenant_id, kind, customer_id, chat_id, lang) values (t,'customer',c1,'800001','en'),(t,'customer',c2,'800002','en'),(t2,'customer',c3,'800003','en');

  r := r || 'stranger=' || (public.rn_bot_draft('900009','x x x',null)->>'result') || ' (expect none); ';
  r := r || 'customer without a rental=' || (public.rn_bot_draft('800002','Water',null)->>'result') || ' (expect none); ';
  j := public.rn_bot_draft('800001', null, 'photo_file_id_0001');
  r := r || 'photo first=' || (j->>'result') || '/' || (j->>'photos') || ' (expect body/1); ';
  j := public.rn_bot_draft('800001', '  The tap <leaks> & drips  ', null);
  r := r || 'then words=' || (j->>'result') || '/' || (j->>'body') || '/' || (j->>'photos') || ' (expect ask/The tap <leaks> & drips/1); ';
  r := r || 'doors=' || (select string_agg(x->>'place', '|') from jsonb_array_elements(j->'doors') x) || ' (expect Bole, 1|Bole, 2); ';
  perform public.rn_bot_draft('800001', null, 'photo_file_id_0002'); perform public.rn_bot_draft('800001', null, 'photo_file_id_0002');
  k := public.rn_bot_draft('800001', null, 'photo_file_id_0003');
  r := r || 'same photo twice counts once=' || (k->>'photos') || '/' || (k->>'full') || ' (expect 3/false); ';
  k := public.rn_bot_draft('800001', null, 'photo_file_id_0004'); r := r || 'a fourth=' || (k->>'photos') || '/' || (k->>'full') || ' (expect 3/true); ';
  r := r || 'nothing in the list yet=' || (select count(*) from public.rn_maintenance_reports where tenant_id = t) || ' (expect 0); ';

  r := r || 'pressed in another chat=' || (public.rn_bot_send('800003', (j->>'id')::uuid, 0, false)->>'result') || ' (expect gone); ';
  r := r || 'a door that was not offered=' || (public.rn_bot_send('800001', (j->>'id')::uuid, 7, false)->>'result') || ' (expect gone); ';
  k := public.rn_bot_send('800001', (j->>'id')::uuid, 1, true);
  r := r || 'sent=' || (k->>'result') || '/' || (k->>'seq') || '/' || jsonb_array_length(k->'photos') || ' (expect sent/1/3); ';
  select body || '/' || urgent || '/' || status || '/' || reported_via || '/' || (unit_id = u2 and lease_id = l2 and client_ref = (j->>'id')::uuid) || '/' || (steps->0->>'by') into v from public.rn_maintenance_reports where tenant_id = t;
  r := r || 'in the list=' || v || ' (expect The tap <leaks> & drips/true/open/bot/true/Almaz); ';
  r := r || 'pressed again=' || (public.rn_bot_send('800001', (j->>'id')::uuid, 1, true)::text) || ' (expect {"seq": 1, "result": "already"}); ';
  r := r || 'still one=' || (select count(*) from public.rn_maintenance_reports where tenant_id = t) || ' (expect 1); ';
  select count(*) || '/' || max(to_addr) || '/' || bool_and(body like '%&lt;leaks&gt; &amp; drips%' and body not like '%<leaks>%') into v from public.notifications where tenant_id = t and channel = 'telegram';
  r := r || 'owner told, words made safe=' || v || ' (expect 1/700001/true); ';
  r := r || 'the other landlord is not told=' || (select count(*) from public.notifications where tenant_id = t2) || ' (expect 0); ';

  -- photos: only of this report, only once
  v := t || '/' || (k->>'report') || '/';
  r := r || 'path of another report=' || public.rn_bot_photos((k->>'report')::uuid, array[t2 || '/' || (k->>'report') || '/1.jpg']) || ' (expect false); ';
  r := r || 'photos=' || public.rn_bot_photos((k->>'report')::uuid, array[v || '1.jpg', v || '2.jpg']) || '/' || public.rn_bot_photos((k->>'report')::uuid, array[v || '3.jpg']) || ' (expect true/false); ';
  insert into storage.objects(bucket_id, name) values ('rn-repairs', v || '1.jpg');
  foreach f in array array[own::text, sta::text, oth::text] loop
    perform set_config('request.jwt.claims', json_build_object('sub', f, 'role','authenticated')::text, true); set local role authenticated;
    select count(*) into n from storage.objects where bucket_id = 'rn-repairs'; reset role;
    r := r || case f when own::text then 'owner' when sta::text then 'staff' else 'other landlord' end || ' sees files=' || n || ' (expect ' || case f when oth::text then 0 else 1 end || '); ';
  end loop;
  set local role authenticated;
  begin insert into storage.objects(bucket_id, name) values ('rn-repairs', t2 || '/x/1.jpg'); reset role; r := r || 'people put files in=yes (expect denied); ';
  exception when others then reset role; r := r || 'people put files in=denied (expect denied); '; end;
  perform set_config('request.jwt.claims', '', true);

  -- the app goes on with it as with any other, and its own numbers go on
  perform set_config('request.jwt.claims', json_build_object('sub', own, 'role','authenticated')::text, true); set local role authenticated;
  perform public.rn_set_report_status((k->>'report')::uuid, 'fixed', 'New tap', 250);
  perform public.rn_log_report((select property_id from public.rn_units where id = u1), u1, 'By hand', false, gen_random_uuid()); reset role;
  select string_agg(seq || ':' || status, ',' order by seq) into v from public.rn_maintenance_reports where tenant_id = t; r := r || 'app and bot share the numbers=' || v || ' (expect 1:fixed,2:open); ';
  perform set_config('request.jwt.claims', '', true);

  -- limits: five a day, one hour, moved out, disconnected, dropped
  for n in 1..5 loop k := public.rn_bot_draft('800003', 'Broken ' || n, null); k := public.rn_bot_send('800003', (k->>'id')::uuid, 0, false); end loop;
  r := r || 'fifth=' || (k->>'result') || ' (expect sent); ';
  k := public.rn_bot_draft('800003', 'Broken 6', null); r := r || 'sixth on a day=' || (public.rn_bot_send('800003', (k->>'id')::uuid, 0, false)->>'result') || ' (expect too_many); ';
  r := r || 'dropped=' || public.rn_bot_drop('800003', (k->>'id')::uuid) || '/' || public.rn_bot_drop('800003', (k->>'id')::uuid) || ' (expect true/false); ';
  j := public.rn_bot_draft('800001', 'Old words', null); update private.rn_report_drafts set created_at = now() - interval '2 hours' where chat_id = '800001';
  r := r || 'too old=' || (public.rn_bot_send('800001', (j->>'id')::uuid, 0, false)->>'result') || ' (expect gone); ';
  k := public.rn_bot_draft('800001', 'New words', null); r := r || 'old words do not come back=' || (k->>'body') || '/' || ((k->>'id') <> (j->>'id')) || ' (expect New words/true); ';
  update public.rn_leases set status = 'ended', end_on = d where id = l1;
  r := r || 'moved out meanwhile=' || (public.rn_bot_send('800001', (k->>'id')::uuid, 0, false)->>'result') || ' (expect gone); ';
  update public.bot_links set active = false, revoked_at = now() where chat_id = '800001';
  r := r || 'disconnected=' || (public.rn_bot_draft('800001', 'Water', null)->>'result') || '/' || (public.rn_bot_send('800001', (k->>'id')::uuid, 1, false)->>'result') || ' (expect none/gone); ';
  k := public.rn_bot_draft('800003', repeat('x', 900), null); r := r || 'long words are cut=' || char_length(k->>'body') || ' (expect 500); ';
  begin perform public.rn_bot_draft('800003', null, '../../etc'); r := r || 'odd photo id=taken (expect bad_arguments); '; exception when others then r := r || 'odd photo id=' || sqlerrm || ' (expect bad_arguments); '; end;
  select coalesce(string_agg(q.proname, ','), 'none') into v from pg_proc q where q.proname like 'rn\_bot\_%' and (has_function_privilege('anon', q.oid, 'execute') or has_function_privilege('authenticated', q.oid, 'execute'));
  r := r || 'people of the app may call=' || v || ' (expect none); ';
  r := r || 'the bot may call=' || (select bool_and(has_function_privilege('service_role', q.oid, 'execute')) from pg_proc q where q.proname like 'rn\_bot\_%' and q.pronamespace = 'public'::regnamespace) || ' (expect true); ';
  raise exception 'RESULTS: %', r;
end $$;
