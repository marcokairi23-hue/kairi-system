import { OrderNumbers } from './TofsyIdentity'
import { Link } from 'react-router-dom'
import { TriangleAlert } from 'lucide-react'
import OrderActions, { ActionOrder } from './OrderActions'
import {
  ORDER_STATUS_LABELS, ORDER_STATUS_COLORS, calcProgress, fmt,
} from '../../lib/statusHelpers'

interface Props {
  sourceNumbers: ReadonlyMap<string, string>
  orders: (ActionOrder & { created_at: string })[]
  onPayment: (o: ActionOrder) => void
  onItemStatus: (o: ActionOrder) => void
  onAdvance: (o: ActionOrder) => void
}

export default function OrderCardView({ orders, sourceNumbers, onPayment, onItemStatus, onAdvance }: Props) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
      {orders.map(o => {
        const paid = (o.payments ?? []).reduce((s, p) => s + p.amount, 0)
        const remaining = o.final_total == null ? null : o.final_total - paid
        const prog = calcProgress(o.order_items)

        return (
          <div key={o.id} className="card p-4">
            <Link to={`/orders/${o.id}`} className="block">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                <OrderNumbers local={o.order_number} source={sourceNumbers.get(o.id)} />
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ORDER_STATUS_COLORS[o.status] ?? 'bg-slate-100'}`}>
                  {ORDER_STATUS_LABELS[o.status] ?? o.status}
                </span>
              </div>
              <div className="[overflow-wrap:anywhere]">
                <div>
                  <div className="font-bold text-base">{o.customer_name_snapshot}</div>
                  <div className="text-sm text-slate-500">{o.phone_snapshot}</div>
                  {o.profiles?.full_name && (
                    <div className="text-xs text-slate-400">סוכן: {o.profiles.full_name}</div>
                  )}
                </div>
              </div>

              {/* פס התקדמות */}
              {prog.total > 0 && (
                <div className="mt-3">
                  <div className="flex justify-between text-xs mb-1">
                    <span className={`inline-flex items-center gap-1 ${
                      prog.isComplete ? 'text-green-700 font-medium'
                      : prog.isPartial ? 'text-amber-700 font-medium'
                      : 'text-slate-500'
                    }`}>
                      {prog.isPartial && <TriangleAlert className="w-3.5 h-3.5" />}{prog.label}
                    </span>
                    <span className="text-slate-400">{prog.percent}%</span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className={`h-full transition-all ${
                      prog.isComplete ? 'bg-green-500'
                      : prog.isPartial ? 'bg-amber-400'
                      : 'bg-slate-300'
                    }`} style={{ width: `${prog.percent}%` }} />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-4 mt-3 text-sm">
                <div>
                  <span className="text-slate-500">סה״כ: </span>
                  <span className="font-semibold">{fmt(o.final_total)}</span>
                </div>
                {paid > 0 && (
                  <div>
                    <span className="text-slate-500">שולם: </span>
                    <span className="text-green-700 font-medium">{fmt(paid)}</span>
                  </div>
                )}
                {remaining != null && remaining > 0 && (
                  <div>
                    <span className="text-slate-500">נשאר: </span>
                    <span className="text-amber-700 font-medium">{fmt(remaining)}</span>
                  </div>
                )}
              </div>

              <div className="text-xs text-slate-400 mt-1">
                {new Date(o.created_at).toLocaleDateString('he-IL')}
              </div>
            </Link>

            <OrderActions order={o}
                          onPayment={() => onPayment(o)}
                          onItemStatus={() => onItemStatus(o)}
                          onAdvance={() => onAdvance(o)} />
          </div>
        )
      })}
    </div>
  )
}
