import { FormEvent, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import ArchiveSourceFiles, { SourceFile } from './ArchiveSourceFiles'

interface Summary {
  external_id: string
  source_date: string | null
  archived: boolean
  order_id: string | null
  order_number: number | null
}
interface Item {
  location: string | null
  kind: string | null
  width: string | null
  height: string | null
  fabric: string | null
  price: string | null
  notes: string | null
}
interface Detail extends Summary {
  customer_name: string | null
  customer_phone: string | null
  customer_address: string | null
  reported_total: string | null
  reported_paid: string | null
  reported_remaining: string | null
  items: Item[]
  accessories: { kind: string | null; quantity: string | null; total: string | null }[]
  flags: string[]
  documents: SourceFile[]
}

const flagLabels: Record<string, string> = {
  SOURCE_DIMENSION_TEXT: 'מידה במקור כוללת טקסט',
  SOURCE_MISSING_ITEM_COST: 'מחיר פריט חסר במקור',
  SOURCE_REPORTED_QUANTITY_IN_NOTES: 'כמות מצוינת בהערת המקור',
  SOURCE_ACCESSORY_ONLY: 'ההזמנה כוללת אביזרים בלבד',
  SOURCE_ITEM_DIMENSIONS_BLANK: 'חסרות מידות במקור',
  SOURCE_AGENT_FIELD_DIFFERENCE: 'יש הבדל בשדות הסוכן במקור',
  SOURCE_PAYMENT_NOTE_CONFLICT: 'יש סתירה בהערת התשלום',
  SOURCE_REPORTED_ACCESSORY_TOTAL_DIFFERENCE: 'קיימת אי־התאמה בסכום האביזרים',
}

function sourceMoney(value: string | null) {
  if (value == null || value.trim() === '') return '₪0 · חסר במקור'
  const amount = Number(value)
  return Number.isFinite(amount)
    ? amount.toLocaleString('he-IL', { style: 'currency', currency: 'ILS', minimumFractionDigits: 0 })
    : value
}

function ArchiveDetail({ detail }: { detail: Detail }) {
  return <div className="mt-3 border-t pt-3">
    <h3 className="font-semibold">פרטי ארכיון · TOFSY {detail.external_id}</h3>
    <p>{[detail.customer_name, detail.customer_phone, detail.customer_address].filter(Boolean).join(' · ')}</p>
    <dl className="grid gap-2 my-3 sm:grid-cols-3">
      {([['סה״כ במקור', detail.reported_total], ['שולם לפי המקור', detail.reported_paid],
        ['יתרה לפי המקור', detail.reported_remaining]] as const).map(([label, amount]) =>
        <div key={label}><dt className="text-sm text-slate-600">{label}</dt><dd>{sourceMoney(amount)}</dd></div>)}
    </dl>
    {detail.items.length > 0 && <div className="overflow-x-auto">
      <table className="w-full text-sm text-right">
        <caption className="text-right font-semibold">פריטים ומידות כפי שדווחו</caption>
        <thead><tr>{['מיקום וסוג', 'בד', 'רוחב', 'גובה', 'מחיר', 'הערות'].map(h =>
          <th key={h} scope="col" className="p-2">{h}</th>)}</tr></thead>
        <tbody>{detail.items.map((item, i) => <tr key={i} className="border-t">
          <td className="p-2">{[item.location, item.kind].filter(Boolean).join(' · ') || '—'}</td>
          <td className="p-2">{item.fabric || '—'}</td><td className="p-2">{item.width || '—'}</td>
          <td className="p-2">{item.height || '—'}</td><td className="p-2">{sourceMoney(item.price)}</td>
          <td className="p-2">{item.notes || '—'}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {detail.accessories.length > 0 && <section className="mt-3"><h4 className="font-semibold">אביזרים</h4>
      <ul>{detail.accessories.map((a, i) => <li key={i}>{a.kind || 'אביזר'} · כמות {a.quantity ?? '—'} · {sourceMoney(a.total)}</li>)}</ul>
    </section>}
    {detail.flags.length > 0 && <p className="mt-3 text-sm text-amber-800">לבירור: {detail.flags.map(f => flagLabels[f] ?? f).join(' · ')}</p>}
    <ArchiveSourceFiles files={detail.documents} />
  </div>
}

type Result =
  | { state: 'idle' | 'loading' | 'missing' | 'error' }
  | { state: 'found'; summary: Summary; detail: Detail | null; opening: boolean; detailError?: boolean }

export default function ArchiveOrderSearch({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [result, setResult] = useState<Result>({ state: 'idle' })
  const sequence = useRef(0)
  useEffect(() => () => { sequence.current++ }, [])
  const query = value.trim()
  const valid = /^[0-9]{1,64}$/.test(query)

  function edit(next: string) {
    sequence.current++
    setResult({ state: 'idle' })
    onChange(next)
  }

  async function lookup(details: boolean) {
    if (!valid) return
    const current = ++sequence.current
    if (details && result.state === 'found') {
      setResult({ ...result, opening: true, detailError: false })
    } else setResult({ state: 'loading' })
    try {
      const { data, error } = await supabase.rpc('lookup_tofsy_order', { p_external_id: query, p_details: details })
      if (current !== sequence.current) return
      if (error) throw error
      if (!data) { setResult({ state: 'missing' }); return }
      setResult({ state: 'found', summary: data, detail: details && data.archived ? data : null, opening: false })
    } catch {
      if (current !== sequence.current) return
      if (details && result.state === 'found') setResult({ ...result, opening: false, detailError: true })
      else setResult({ state: 'error' })
    }
  }

  function submit(event: FormEvent) { event.preventDefault(); void lookup(false) }

  return <div className="mb-4">
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <input type="search" className="input flex-1 min-w-40" aria-label="חיפוש הזמנות"
        placeholder="חיפוש לפי שם לקוח, טלפון או מספר..." value={value} onChange={e => edit(e.target.value)} />
      <button type="submit" disabled={!valid || result.state === 'loading'} className="btn-outline">חפש מספר TOFSY</button>
    </form>
    <div role="status" aria-live="polite" className="text-sm">
      {result.state === 'loading' && 'מחפש מספר TOFSY…'}
      {result.state === 'missing' && 'לא נמצאה הזמנת TOFSY זמינה במספר הזה.'}
      {result.state === 'error' && 'החיפוש לא הושלם. אפשר ללחוץ שוב על חפש מספר TOFSY.'}
    </div>
    {result.state === 'found' && <section className="card mt-3 p-4" aria-label="תוצאת חיפוש TOFSY">
      <div className="flex flex-wrap items-center gap-3">
        <strong>TOFSY {result.summary.external_id}</strong>
        {result.summary.archived && <span>בארכיון</span>}
        {result.summary.source_date && <time dateTime={result.summary.source_date}>{result.summary.source_date.split('-').reverse().join('.')}</time>}
        {result.summary.order_id && <Link className="btn-outline" to={'/orders/' + result.summary.order_id}>
          פתח הזמנה פעילה · KAIRI {result.summary.order_number ?? 'טיוטה'}</Link>}
        {result.summary.archived && <button type="button" className="btn-outline"
          disabled={result.opening} aria-expanded={!!result.detail}
          onClick={() => result.detail ? setResult({ ...result, detail: null }) : void lookup(true)}>
          {result.opening ? 'פותח…' : result.detail ? 'סגור פרטים' : 'פתח פרטים'}</button>}
      </div>
      {result.detailError && <p role="alert">הפרטים לא נטענו. אפשר לנסות שוב.</p>}
      {result.detail && <ArchiveDetail detail={result.detail} />}
    </section>}
  </div>
}
