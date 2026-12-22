-- V2.ARCH.03B: review only, outside the migration path. Requires separate DB approval.
-- Preserve the existing search response, authorization and document checks.
-- Y.data.payment_and_summary.installation maps to Z.financials.installation_fee.
-- The details key is always present: JSON null for absent, text for an explicit zero.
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
