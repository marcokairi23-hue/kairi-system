-- MODEL ONLY. Installed by run.cjs on a throwaway synthetic cluster.
-- No public entry point. Not a migration or a live ingest pathway.
do $$begin
  if session_user <> 'tester' or to_regnamespace('arch_test') is not null
     or not exists (select from tofsy_archive_private.arch_orders where raw_y='synthetic Y 007')
  then raise exception 'synthetic test database required'; end if;
end$$;
create schema arch_test;
grant usage on schema arch_test to authenticated;
create function arch_test.simulate(p_id text, fixes jsonb, confirmed boolean) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  z jsonb; prior uuid; draft uuid; local_number integer; customer text; total numeric; fee numeric;
  line jsonb; pos integer:=0; width numeric; heights numeric[]; price numeric; place text; mapped jsonb:='{}'; item_id uuid;
begin
  if not tofsy_archive_private.can_view_archive() or not exists (
    select from public.profiles where id=auth.uid() and is_active and role='admin'
  ) then raise exception 'admin required'; end if;
  if p_id is null or p_id !~ '^[0-9]{1,64}$' then raise exception 'invalid id'; end if;

  -- Same source-scoped key for concurrent callers. An existing active link
  -- wins even if there is no archive record (e.g. a previous pilot import).
  perform pg_advisory_xact_lock(hashtextextended('TOFSY:'||p_id,0));
  select order_id into prior from tofsy_pilot_private.imports where source_system='TOFSY' and external_id=p_id;
  if prior is not null then return prior; end if;
  if confirmed is not true then raise exception 'confirmation required'; end if;
  select normalized_z::jsonb into z from tofsy_archive_private.arch_orders
    where source_system='TOFSY' and external_id=p_id for update;
  if not found or z#>>'{source,external_id}' is distinct from p_id or z#>>'{source,system}' is distinct from 'TOFSY'
    then raise exception 'unverified source'; end if;
  if jsonb_typeof(z->'items') is distinct from 'array' or jsonb_array_length(z->'items')=0
     or exists(select from jsonb_array_elements(z->'accessories') a
       where (a->>'quantity')::numeric is distinct from 0 or (a->>'reported_total')::numeric is distinct from 0) then raise exception 'outside synthetic item model'; end if;

  -- The synthetic registry has the same FK to permits. Never open the pilot
  -- receiver. A conflicting review or non-closed permit stops the test.
  insert into tofsy_pilot_private.permits(external_id,m_sha,dimensions,mode)
    values(p_id,encode(sha256(convert_to(z::text,'UTF8')),'hex'),'[]','closed')
    on conflict(external_id) do nothing;
  perform 1 from tofsy_pilot_private.permits where external_id=p_id and mode='closed' for update;
  if not found then raise exception 'incompatible permit'; end if;
  select order_id into prior from tofsy_pilot_private.imports where source_system='TOFSY' and external_id=p_id for update;
  if found then
    if prior is null then raise exception 'pending import'; end if;
    return prior;
  end if;
  customer:=coalesce(nullif(btrim(z#>>'{customer,name}'),''),nullif(btrim(fixes->>'customer'),''));
  total:=coalesce(nullif(z#>>'{financials,final_total}',''), fixes->>'total')::numeric;
  fee:=nullif(z#>>'{financials,installation_fee}','')::numeric;
  if customer is null or total is null or total<0 or total::text !~ '^[0-9]+([.][0-9]{1,2})?$'
    then raise exception 'required order fields'; end if;
  insert into public.orders(status,is_quote,customer_name_snapshot,phone_snapshot,address_snapshot,
    payment_approved,final_total,installation_fee,notes)
    values('draft',false,customer,z#>>'{customer,phone}',z#>>'{customer,address}',false,total,fee,z->>'summary_note')
    returning id into draft;
  for line in select value from jsonb_array_elements(z->'items') loop
    place:=coalesce(nullif(btrim(line->>'location'),''),nullif(btrim(fixes->>('location'||pos)),''));
    width:=coalesce(nullif(line->>'width_m',''),fixes->>('width'||pos))::numeric;
    if jsonb_typeof(line->'heights_m')='array' and jsonb_array_length(line->'heights_m')>0 then
      heights:=array(select value::numeric from jsonb_array_elements_text(line->'heights_m'));
    else heights:=array[(fixes->>('height'||pos))::numeric]; end if;
    price:=coalesce(nullif(line->>'price',''),fixes->>('price'||pos))::numeric;
    if place is null or width is null or width<=0 or not (width<'Infinity'::numeric)
      or exists(select from unnest(heights) h where h is null or h<=0 or not (h<'Infinity'::numeric))
      or price is null or price::text !~ '^[0-9]+([.][0-9]{1,2})?$'
      or line->>'source_item_id' is null or mapped ? (line->>'source_item_id')
      then raise exception 'required item fields'; end if;
    insert into public.order_items(order_id,location,width_m,heights_m,price,for_execution,item_status,
      family,sort_order,fabric_text,sewing_type,notes)
      values(draft,place,width,heights,price,false,'new',line->>'family',pos,line->>'fabric_text',line->>'sewing_type',line->>'notes')
      returning id into item_id;
    mapped:=mapped||jsonb_build_object(line->>'source_item_id',item_id);
    pos:=pos+1;
  end loop;
  local_number:=public.allocate_order_number(draft);
  if local_number is null or not exists(select from public.orders where id=draft and order_number=local_number and status='draft' and payment_approved=false)
    or exists(select from public.payments where order_id=draft)
    or exists(select from public.production_tasks where order_id=draft) then raise exception 'unexpected draft state'; end if;
  insert into tofsy_pilot_private.imports(source_system,external_id,order_id,payload,business_sha,state,item_ids)
    values('TOFSY',p_id,draft,z,encode(sha256(convert_to(z::text,'UTF8')),'hex'),'created',mapped);
  return draft;
end $$;
revoke all on function arch_test.simulate(text,jsonb,boolean) from public;
grant execute on function arch_test.simulate(text,jsonb,boolean) to authenticated;
