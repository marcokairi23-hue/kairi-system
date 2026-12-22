-- ARCH.03B | proposed read migration only. Do not auto-apply.
-- Supersedes the single-field draft. Apply only after approval on the
-- 20261222205944 baseline. No changes to orders, Y/Z, storage or counters.
begin;
-- Review only. The public entry point uses the caller's orders RLS.
-- The private projection also checks active membership, feature access and
-- the current office_orders / sales_orders rules. Never grant imports SELECT.
create function tofsy_archive_private.active_numbers(p_order_ids uuid[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(i.order_id::text, i.external_id), '{}'::jsonb)
  from tofsy_pilot_private.imports i
  join public.orders o on o.id = i.order_id
  join public.profiles p on p.id = (select auth.uid()) and p.is_active
  where i.source_system = 'TOFSY' and i.state = 'created'
    and i.order_id = any(p_order_ids)
    and (p.role in ('admin','office') or (p.role = 'sales' and o.agent_id = p.id))
    and exists (
      select 1 from public.feature_flags f
      join public.feature_permissions fp on fp.feature_key = f.key
      where f.key = 'orders' and f.enabled_global and fp.role = p.role::text and fp.allowed
    )
$$;
revoke all on function tofsy_archive_private.active_numbers(uuid[]) from public, anon, authenticated;
grant execute on function tofsy_archive_private.active_numbers(uuid[]) to authenticated;

create function public.tofsy_order_numbers(p_order_ids uuid[])
returns jsonb language sql stable security invoker set search_path = '' as $$
  select tofsy_archive_private.active_numbers(array(
    select o.id from public.orders o where o.id = any(p_order_ids)
  ))
$$;
revoke all on function public.tofsy_order_numbers(uuid[]) from public, anon, authenticated;
grant execute on function public.tofsy_order_numbers(uuid[]) to authenticated;

-- Keep the existing signature, access checks, summary and document projection.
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
    'source_status',src#>>'{source,order_status_raw}',
    'source_agent',src#>>'{agent,form_label}',
    'source_list_agent',src#>>'{agent,list_label}',
    'source_note',src->>'summary_note',
    'reported_installation',src#>>'{financials,installation_fee}',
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
commit;
