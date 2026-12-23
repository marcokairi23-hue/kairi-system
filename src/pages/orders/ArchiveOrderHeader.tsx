export interface Summary {
  external_id: string
  source_date: string | null
  archived: boolean
  order_id: string | null
  order_number: number | null
}

export default function ArchiveOrderHeader({ order, compact = false }: { order: Summary; compact?: boolean }) {
  const Heading = compact ? 'h2' : 'h1'
  return <header className="space-y-1">
    <div className="flex flex-wrap items-center gap-2">
      <Heading className={`min-w-0 font-bold [overflow-wrap:anywhere] ${compact ? 'text-base' : 'text-xl'}`}>
        הזמנה <bdi dir="ltr">#{order.external_id}</bdi>
      </Heading>
      <span dir="ltr" className="rounded-full bg-brand-light px-2 py-0.5 text-xs font-semibold text-brand-dark">TOFSY</span>
      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
        {order.archived ? 'בארכיון' : 'מקושרת ל־KAIRI'}
      </span>
    </div>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
      {order.source_date && <time dateTime={order.source_date}>{order.source_date.split('-').reverse().join('.')}</time>}
      {order.order_number != null && <bdi dir="ltr" className="font-semibold text-brand">KAIRI #{order.order_number}</bdi>}
    </div>
  </header>
}
