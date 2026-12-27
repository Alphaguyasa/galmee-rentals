-- rn_repairs_bot: a renter says on Telegram what is broken, with up to three photos, and it is in the list of repairs.
-- Needs rn_repairs (live) and the bot links. The bot (service role) is the only one that may call these functions.
--
-- * A chat belongs to a renter when he connected it to his landlord (bot_links, kind customer). Which door it is comes from
--   his running rentals only, never from what the bot was told.
-- * What is written or photographed waits as a draft of that chat, for one hour, until he presses "send". Nothing is in the
--   landlord's list before that. Pressing twice finds the first report.
-- * At most five reports a day for one rental, so that a list cannot be flooded.
-- * Every owner of the business who connected Telegram gets a message at once.
-- * Photos are kept in the private bucket rn-repairs, <business>/<report>/<1..3>.jpg; people of that business may look at them.
-- * The table, its rules and the two functions of the app are not changed.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rn-repairs', 'rn-repairs', false, 5242880, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy rn_repairs_files_select on storage.objects for select to authenticated
  using (bucket_id = 'rn-repairs' and (storage.foldername(name))[1] = (select private.current_tenant())::text);

create table private.rn_report_drafts (
  chat_id text primary key check (chat_id ~ '^-?[0-9]{1,20}$'),
  id uuid not null default gen_random_uuid(),
  body text check (char_length(body) <= 500),
  photos text[] not null default '{}' check (cardinality(photos) <= 3),
  leases uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
alter table private.rn_report_drafts enable row level security;
revoke all on private.rn_report_drafts from public, anon, authenticated;

-- The running rentals of the person behind a chat, always in the same order.
create function private.rn_bot_doors(p_chat text)
returns table (lease_id uuid, tenant_id uuid, property_id uuid, unit_id uuid, business text, place text, renter text)
language sql stable security definer set search_path = '' as $$
  select l.id, l.tenant_id, u.property_id, u.id, t.name, p.name || ', ' || u.label, c.name
    from public.bot_links b
    join public.tenants t on t.id = b.tenant_id and t.vertical = 'rentals'
    join public.rn_leases l on l.tenant_id = b.tenant_id and l.customer_id = b.customer_id and l.status = 'active'
    join public.rn_units u on u.tenant_id = l.tenant_id and u.id = l.unit_id
    join public.rn_properties p on p.tenant_id = u.tenant_id and p.id = u.property_id
    join public.customers c on c.id = l.customer_id
   where b.chat_id = p_chat and b.kind = 'customer' and b.active
   order by t.name, p.name, u.label, l.id
   limit 6
$$;

-- Adds words or a photo to the draft and says what to ask next: result none (not a renter), body (words are missing) or ask.
create function public.rn_bot_draft(p_chat text, p_body text, p_photo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_leases uuid[]; v_doors jsonb; d private.rn_report_drafts%rowtype;
  v_body text := nullif(btrim(regexp_replace(coalesce(p_body, ''), '[\x01-\x09\x0b-\x1f\x7f]', '', 'g')), '');
  v_full boolean := false;
begin
  if p_chat is null or p_chat !~ '^-?[0-9]{1,20}$' or (p_photo is not null and p_photo !~ '^[A-Za-z0-9_-]{10,200}$') then
    raise exception 'bad_arguments' using errcode = '22023';
  end if;
  select array_agg(x.lease_id order by x.n), jsonb_agg(jsonb_build_object('business', x.business, 'place', x.place) order by x.n)
    into v_leases, v_doors from (select o.*, row_number() over () as n from private.rn_bot_doors(p_chat) o) x;
  if v_leases is null then return jsonb_build_object('result', 'none'); end if;
  insert into private.rn_report_drafts (chat_id) values (p_chat) on conflict (chat_id) do nothing;
  select * into d from private.rn_report_drafts where chat_id = p_chat for update;
  if d.created_at < now() - interval '1 hour' then
    d.id := gen_random_uuid(); d.body := null; d.photos := '{}'; d.created_at := now();
  end if;
  if v_body is not null then d.body := left(concat_ws(E'\n', d.body, v_body), 500); end if;
  if p_photo is not null and not p_photo = any (d.photos) then
    if cardinality(d.photos) >= 3 then v_full := true; else d.photos := d.photos || p_photo; end if;
  end if;
  update private.rn_report_drafts set id = d.id, body = d.body, photos = d.photos, leases = v_leases, created_at = d.created_at where chat_id = p_chat;
  return jsonb_build_object('result', case when char_length(coalesce(d.body, '')) >= 3 then 'ask' else 'body' end,
    'id', d.id, 'body', d.body, 'photos', cardinality(d.photos), 'full', v_full, 'doors', v_doors);
end $$;

create function public.rn_bot_drop(p_chat text, p_draft uuid)
returns boolean language sql security definer set search_path = '' as $$
  with gone as (delete from private.rn_report_drafts where chat_id = p_chat and id = p_draft returning 1) select exists (select 1 from gone)
$$;

-- p_door: which of the doors asked about, from 0. Results: sent, already (pressed before), gone (too old, or he moved out), too_many.
create function public.rn_bot_send(p_chat text, p_draft uuid, p_door integer, p_urgent boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d private.rn_report_drafts%rowtype; o record; v_id uuid; v_seq integer; l record; v_mark text;
begin
  select * into d from private.rn_report_drafts where chat_id = p_chat and id = p_draft for update;
  if not found then
    select r.seq into v_seq from public.rn_maintenance_reports r
     where r.client_ref = p_draft and r.reported_via = 'bot' and r.lease_id in (select x.lease_id from private.rn_bot_doors(p_chat) x);
    return case when found then jsonb_build_object('result', 'already', 'seq', v_seq) else jsonb_build_object('result', 'gone') end;
  end if;
  select * into o from private.rn_bot_doors(p_chat) x where x.lease_id = d.leases[p_door + 1];
  if not found or d.created_at < now() - interval '1 hour' or char_length(coalesce(d.body, '')) < 3 then return jsonb_build_object('result', 'gone'); end if;
  if (select count(*) from public.rn_maintenance_reports r where r.tenant_id = o.tenant_id and r.lease_id = o.lease_id and r.reported_via = 'bot' and r.created_at > now() - interval '24 hours') >= 5 then
    return jsonb_build_object('result', 'too_many');
  end if;
  -- the lock rn_log_report takes: numbers of a business have no gaps
  perform pg_advisory_xact_lock(hashtext('rn_report:' || o.tenant_id::text));
  insert into public.rn_maintenance_reports (tenant_id, seq, property_id, unit_id, lease_id, body, urgent, reported_via, steps, client_ref, created_by)
  values (o.tenant_id, coalesce((select max(r.seq) from public.rn_maintenance_reports r where r.tenant_id = o.tenant_id), 0) + 1, o.property_id, o.unit_id, o.lease_id,
          d.body, coalesce(p_urgent, false), 'bot', jsonb_build_array(jsonb_build_object('status', 'open', 'by', o.renter, 'at', now())), d.id, null)
  returning id, seq into v_id, v_seq;
  delete from private.rn_report_drafts where chat_id = p_chat;
  for l in
    select distinct on (b.chat_id) b.chat_id, b.lang from public.bot_links b
      join public.profiles p on p.user_id = b.user_id and p.tenant_id = b.tenant_id and p.active
     where b.tenant_id = o.tenant_id and b.active and b.kind = 'owner'
     order by b.chat_id, b.created_at desc
  loop
    v_mark := case when p_urgent then '🔴 ' else '🔧 ' end;
    perform private.bot_queue_notification(o.tenant_id, 'telegram', l.chat_id,
      v_mark || '<b>#' || v_seq || ' · ' || private.gr_esc(o.place) || '</b>' || E'\n' || private.gr_esc(d.body) || E'\n'
      || private.gr_esc(o.renter) || case when cardinality(d.photos) = 0 then '' else ' · ' || cardinality(d.photos)
        || case l.lang when 'am' then ' ፎቶ፣ በመተግበሪያው ውስጥ' when 'om' then ' suuraa, appii keessatti' else case when cardinality(d.photos) = 1 then ' photo' else ' photos' end || ', in the app' end end);
  end loop;
  return jsonb_build_object('result', 'sent', 'seq', v_seq, 'report', v_id, 'tenant', o.tenant_id, 'business', o.business, 'photos', to_jsonb(d.photos));
end $$;

-- Once, right after the bot has stored the files.
create function public.rn_bot_photos(p_report uuid, p_paths text[])
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_paths is null or cardinality(p_paths) not between 1 and 3 then raise exception 'bad_arguments' using errcode = '22023'; end if;
  update public.rn_maintenance_reports r set photo_paths = p_paths
   where r.id = p_report and r.reported_via = 'bot' and r.photo_paths = '{}'
     and not exists (select 1 from unnest(p_paths) x where x !~ ('^' || r.tenant_id || '/' || r.id || '/[1-3]\.jpg$'));
  return found;
end $$;

do $$
declare f text;
begin
  revoke all on function private.rn_bot_doors(text) from public, anon, authenticated;
  foreach f in array array['rn_bot_draft(text,text,text)', 'rn_bot_drop(text,uuid)', 'rn_bot_send(text,uuid,integer,boolean)', 'rn_bot_photos(uuid,text[])'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
