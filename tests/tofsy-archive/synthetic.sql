-- Disposable local cluster only. All customers, users and documents are synthetic.
create role authenticated;
create role anon;
create schema auth;
create schema tofsy_archive_private;
create schema tofsy_pilot_private;
create schema storage;
grant usage on schema auth, tofsy_archive_private to authenticated;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create table public.profiles (id uuid primary key, role text, is_active boolean);
insert into public.profiles select lpad(n::text,32,'0')::uuid,r,n<>5 from
  (values (1,'admin'),(2,'office'),(3,'sales'),(4,'viewer'),(5,'admin')) as roles(n,r);
create table public.feature_flags(key text, enabled_global boolean);
create table public.feature_permissions(feature_key text, role text, allowed boolean);
insert into public.feature_flags values ('orders',true),('orderDetail',true);
insert into public.feature_permissions select distinct key,role,true from public.feature_flags cross join public.profiles;
create table public.orders(id uuid primary key default gen_random_uuid(),order_number integer unique,agent_id uuid,
  status text not null default 'draft',customer_name_snapshot text not null,phone_snapshot text,address_snapshot text,
  payment_approved boolean,is_quote boolean default false,final_total numeric,installation_fee numeric,
  updated_at timestamptz, notes text);
alter table public.orders enable row level security;
create policy read_orders on public.orders for select using
 (exists(select from public.profiles p where p.id=auth.uid() and
  (p.role in ('admin','office') or (p.role='sales' and agent_id=p.id))));
grant select on public.orders,public.profiles,public.feature_permissions,public.feature_flags to authenticated;
create table public.order_items(id uuid primary key default gen_random_uuid(), order_id uuid references public.orders,
  location text not null,width_m numeric not null,heights_m numeric[] not null,price numeric,for_execution boolean not null default true,
  item_status text not null, family text not null, sort_order int, fabric_text text, sewing_type text, notes text);
create table public.settings(key text primary key, value jsonb,updated_at timestamptz);
insert into public.settings values ('order_counter','{"next":9900}',null);
create table public.payments(order_id uuid);
create table public.production_tasks(order_id uuid);
create table tofsy_pilot_private.permits(external_id text primary key, m_sha text not null, dimensions jsonb not null,
 mode text not null default 'closed', check (external_id not in ('9480','9482','9483','9485') or mode='closed'));
create table tofsy_pilot_private.imports(source_system text check(source_system='TOFSY'), external_id text references tofsy_pilot_private.permits,
 order_id uuid unique references public.orders, state text not null, payload jsonb not null, business_sha text not null,
 item_ids jsonb default '{}',primary key(source_system,external_id),check((order_id is not null)=(state='created')));
create table tofsy_archive_private.arch_orders(source_system text, external_id text,source_date date,raw_y text,normalized_z text,
 review_flags text[],primary key(source_system,external_id));
create table tofsy_archive_private.arch_order_documents(document_id uuid,object_path text,mime_type text,capture_set uuid,
 capture_position int,expected_pages int,coverage_verified_at timestamptz,captured_at timestamptz,verified_storage_id uuid,
 verified_storage_version text,bucket_id text,source_system text,external_id text);
create table storage.objects(id uuid,version text,name text,bucket_id text,archived_at timestamptz,is_delete_marker boolean);
create function tofsy_archive_private.document_access_allowed(text,text,uuid,text) returns boolean language sql as $$select false$$;
CREATE OR REPLACE FUNCTION tofsy_archive_private.can_view_archive()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active and p.role in ('admin','office')
      and (select count(*) from public.feature_flags f
           join public.feature_permissions fp on fp.feature_key = f.key and fp.role = p.role::text
           where f.key in ('orders','orderDetail') and f.enabled_global and fp.allowed) = 2
  )
$function$;
CREATE OR REPLACE FUNCTION public.allocate_order_number(p_order_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_next int;
begin
  update public.settings
     set value = jsonb_build_object('next', (value->>'next')::int + 1),
         updated_at = now()
   where key = 'order_counter'
   returning (value->>'next')::int - 1 into v_next;

  update public.orders
     set order_number = v_next, updated_at = now()
   where id = p_order_id and order_number is null;

  return v_next;
end $function$;
revoke all on function public.allocate_order_number(uuid) from public;
CREATE OR REPLACE FUNCTION tofsy_archive_private.lookup_order(p_external_id text, p_details boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  src jsonb; dt date; has_archive boolean; linked_id uuid; linked_number bigint; result jsonb;
begin
  if not tofsy_archive_private.can_view_archive() or p_external_id is null
     or length(p_external_id) not between 1 and 64 or p_external_id !~ '^[0-9]+$' then return null; end if;

  select o.id, o.order_number into linked_id, linked_number
    from tofsy_pilot_private.imports i join public.orders o on i.order_id = o.id
    where i.source_system = 'TOFSY' and i.external_id = p_external_id;
  select a.source_date, case when p_details then a.normalized_z::jsonb end
    into dt, src from tofsy_archive_private.arch_orders a
    where a.source_system = 'TOFSY' and a.external_id = p_external_id;
  has_archive := found;
  if not has_archive and linked_id is null then return null; end if;
  result := jsonb_build_object('external_id',p_external_id,'source_date',dt,'archived',has_archive,
    'order_id',linked_id,'order_number',linked_number);
  if not p_details or not has_archive then return result; end if;

  return result || jsonb_build_object(
    'customer_name',src#>>'{customer,name}', 'customer_phone',src#>>'{customer,phone}',
    'customer_address',src#>>'{customer,address}', 'reported_total',src#>>'{financials,final_total}',
    'reported_paid',src#>>'{reported_payment,paid}','reported_remaining',src#>>'{reported_payment,remaining}',
    'items',coalesce((select jsonb_agg(jsonb_build_object(
      'location',v->>'location','kind',coalesce(v->>'sewing_type',v->>'subtype_raw',v->>'family'),
      'width',coalesce(v->>'width_raw',v->>'width_m'),'height',coalesce(v->>'height_raw',v->>'heights_m'),
      'fabric',v->>'fabric_text','price',v->>'price','notes',v->>'notes') order by pos)
      from jsonb_array_elements(case when jsonb_typeof(src->'items')='array' then src->'items' else '[]'::jsonb end)
      with ordinality item(v,pos)),'[]'::jsonb),
    'accessories',coalesce((select jsonb_agg(jsonb_build_object('kind',v->>'kind','quantity',v->>'quantity',
      'total',v->>'reported_total') order by pos)
      from jsonb_array_elements(case when jsonb_typeof(src->'accessories')='array' then src->'accessories' else '[]'::jsonb end)
      with ordinality acc(v,pos)),'[]'::jsonb),
    'flags',(select to_jsonb(a.review_flags) from tofsy_archive_private.arch_orders a
      where a.source_system='TOFSY' and a.external_id=p_external_id),
    'documents',coalesce((select jsonb_agg(jsonb_build_object('id',d.document_id,
      'path',d.object_path,'mime',d.mime_type,'group',d.capture_set,'position',d.capture_position,
      'expected',d.expected_pages,'complete',d.coverage_verified_at is not null) order by d.captured_at,d.capture_set,d.capture_position)
      from tofsy_archive_private.arch_order_documents d
      join storage.objects o on o.id=d.verified_storage_id and o.version=d.verified_storage_version
         and o.name=d.object_path and o.bucket_id=d.bucket_id and o.archived_at is null and not coalesce(o.is_delete_marker,false)
      where d.source_system='TOFSY' and d.external_id=p_external_id
      and tofsy_archive_private.document_access_allowed(d.object_path,'read',o.id,o.version)),'[]'::jsonb)
  );
end $function$;
CREATE OR REPLACE FUNCTION public.lookup_tofsy_order(p_external_id text, p_details boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select tofsy_archive_private.lookup_order(p_external_id,coalesce(p_details,false))
$function$;
revoke all on function public.lookup_tofsy_order(text,boolean) from public;
grant execute on function public.lookup_tofsy_order(text,boolean) to authenticated;

insert into public.orders(id, order_number, status,customer_name_snapshot, agent_id)
select lpad(n::text,32,'0')::uuid,num,'draft','לקוח לדוגמה',case when n=2 then lpad('3',32,'0')::uuid end
 from (values (1,9100),(2,9481),(3,9110)) as a(n,num);
insert into tofsy_pilot_private.permits(external_id,m_sha,dimensions) values ('9481',repeat('0',64),'[]'),('09481',repeat('1',64),'[]');
insert into tofsy_pilot_private.imports(source_system,external_id,order_id,state,payload,business_sha)
 select 'TOFSY',x,lpad(n::text,32,'0')::uuid,'created','{}',repeat('1',64) from (values(1,'9481'),(2,'09481')) a(n,x);
insert into tofsy_archive_private.arch_orders
select 'TOFSY',x,'2026-12-13','synthetic Y '||x,jsonb_build_object(
  'source',jsonb_build_object('system','TOFSY','external_id',x,'order_status_raw',case when x in ('9480','9482') then 'בהכנה' end),
  'customer',jsonb_build_object('name','לקוח לדוגמה','address','כתובת לדוגמה'),
  'agent',jsonb_build_object('form_label','סוכן א׳','list_label','סוכן ב׳'),'summary_note','הערת הזמנה לדוגמה',
  'financials',jsonb_build_object('final_total',total,'installation_fee',fee),
  'reported_payment',jsonb_build_object('paid',total,'remaining','0.00'),
  'items',jsonb_build_array(jsonb_build_object('location','סלון','family','curtain','source_item_id',x||'-1',
      'width_raw',w,'width_m',w::numeric,'height_raw',h,'heights_m',case when h='2.74' then '[2.74]'::jsonb end,
      'price',null,'sewing_type','שטוח הפוך','notes','הערת פריט לדוגמה','fabric_text','בד לדוגמה')),
   'accessories','[{"kind":"tieback","quantity":"0","reported_total":"0.00"},{"kind":"opening_rod","quantity":"0","reported_total":"0.00"}]'::jsonb)::text,case when x='9480' then array['SOURCE_MISSING_ITEM_COST','SOURCE_DIMENSION_TEXT','SOURCE_REPORTED_QUANTITY_IN_NOTES']
       else array['SOURCE_MISSING_ITEM_COST'] end
from (values ('9480','0.00','900.00','0.80','לפי דומא מדויד'),('9482','270.00','1000.00','5.32','2.74'),
 ('9483','250.00','670.00','3.35','2.74'),('9485','0.00','0.00','1','2.74'),('007',null,'10','1','2.74'),
 ('008','0','10','1','2.74'),('009','0','10','1','2.74')) samples(x,fee,total,w,h);
