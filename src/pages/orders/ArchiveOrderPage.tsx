import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Archive, ArrowRight, CalendarDays, Layers, MapPin, Package, Phone, Ruler, TriangleAlert, Wallet } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import ArchiveSourceFiles, { SourceFile } from './ArchiveSourceFiles'

export interface Summary {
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

const accessoryNames: Record<string, string> = { tieback: 'חובק', opening_rod: 'מקל הסטה' }

function SourceItems({ items }: { items: Item[] }) {
  return <section className="card overflow-hidden">
    <h2 className="flex items-center gap-2 bg-purple-600 px-4 py-2 text-sm font-bold text-white">
      <Layers size={16} aria-hidden="true" /> פריטי ההזמנה ({items.length})
    </h2>
    {items.length === 0 && <p className="p-4 text-sm text-slate-500">אין פריטים מדווחים במקור.</p>}
    <div className="divide-y">{items.map((item, i) => <article key={i} className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h3 className="font-bold">{item.location || 'פריט ' + (i + 1)}</h3>
          {item.kind && <p className="text-sm text-slate-600">{item.kind}</p>}</div>
        <div className="text-sm font-semibold text-brand">{sourceMoney(item.price)}</div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {([['בד', item.fabric], ['רוחב', item.width], ['גובה', item.height]] as const).map(([label, value]) =>
          <div key={label} className="rounded-lg bg-slate-50 p-2.5">
            <dt className="flex items-center gap-1 text-xs text-slate-500">
              {label !== 'בד' && <Ruler size={13} aria-hidden="true" />}{label}</dt>
            <dd className="mt-1 break-words text-sm font-semibold"><bdi>{value || '—'}</bdi></dd>
          </div>)}
      </dl>
      {item.notes && <p className="mt-3 border-s-2 border-purple-200 ps-3 text-sm text-slate-600">{item.notes}</p>}
    </article>)}</div>
  </section>
}

function ArchiveCard({ detail }: { detail: Detail }) {
  const accessories = detail.accessories
  const onlyZeros = accessories.length > 0 && accessories.every(a =>
    a.quantity != null && a.quantity.trim() !== '' && Number(a.quantity) === 0 &&
    a.total != null && a.total.trim() !== '' && Number(a.total) === 0)
  const accessoryRows = <ul className="divide-y">{accessories.map((a, i) =>
    <li key={i} className="flex flex-wrap items-center gap-3 py-2 text-sm">
      <span className="flex-1 font-medium">{accessoryNames[a.kind ?? ''] ?? a.kind ?? 'אביזר'}</span>
      <span className="text-slate-600">כמות {a.quantity ?? '—'}</span><span>{sourceMoney(a.total)}</span>
    </li>)}</ul>
  return <div className="space-y-4">
    <header className="card overflow-hidden border-t-4 border-t-brand p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-teal-50 p-3 text-brand"><Archive size={23} aria-hidden="true" /></span>
          <div><div className="text-xs font-semibold text-brand">הזמנת ארכיון</div>
            <h1 className="text-xl font-bold sm:text-2xl"><bdi>TOFSY {detail.external_id}</bdi></h1></div>
        </div>
        {detail.source_date && <time className="flex items-center gap-1.5 text-sm text-slate-500" dateTime={detail.source_date}>
          <CalendarDays size={15} aria-hidden="true" /> {detail.source_date.split('-').reverse().join('.')}</time>}
      </div>
      <div className="mt-4 border-t pt-4">
        <h2 className="text-xs font-bold text-slate-500">פרטי לקוח</h2>
        <p className="mt-1 text-lg font-bold">{detail.customer_name || 'שם לא צוין במקור'}</p>
        <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {detail.customer_phone && <a className="inline-flex items-center gap-1 text-brand" href={'tel:' + detail.customer_phone}>
            <Phone size={14} aria-hidden="true" /><bdi>{detail.customer_phone}</bdi></a>}
          {detail.customer_address && <span className="inline-flex items-center gap-1 text-slate-600">
            <MapPin size={14} aria-hidden="true" />{detail.customer_address}</span>}
        </div>
      </div>
    </header>
    <div className="grid items-start gap-4 md:grid-cols-3">
      <div className="min-w-0 space-y-4 md:col-span-2">
        <SourceItems items={detail.items} />
        {accessories.length > 0 && <section className="card p-4">
          {onlyZeros ? <details><summary className="cursor-pointer text-sm font-semibold">אביזרים · כמות מדווחת 0</summary>{accessoryRows}</details>
            : <><h2 className="flex items-center gap-2 font-bold"><Package size={17} aria-hidden="true" />אביזרים</h2>{accessoryRows}</>}
        </section>}
        {detail.flags.length > 0 && <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          <h2 className="flex items-center gap-2 text-sm font-bold"><TriangleAlert size={16} aria-hidden="true" />לבירור במקור</h2>
          <ul className="mt-2 list-inside list-disc space-y-1 text-sm">{detail.flags.map(f=><li key={f}>{flagLabels[f] ?? f}</li>)}</ul>
        </section>}
      </div>
      <div className="min-w-0 space-y-4">
        <section className="card p-4">
          <h2 className="flex items-center gap-2 font-bold"><Wallet size={17} aria-hidden="true" />סיכום כספי במקור</h2>
          <dl className="mt-3 divide-y text-sm">
            {([['סה״כ הזמנה',detail.reported_total,'font-bold'],['שולם',detail.reported_paid,'text-green-700'],['יתרה',detail.reported_remaining,'font-bold text-brand']] as const)
              .map(([label, amount, style])=><div key={label} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <dt className="text-slate-600">{label}</dt><dd className={style}>{sourceMoney(amount)}</dd></div>)}
          </dl>
        </section>
        <div className="card p-4"><ArchiveSourceFiles files={detail.documents} /></div>
        {detail.order_id && <Link className="btn-ghost w-full" to={'/orders/' + detail.order_id}>
          פתח הזמנה פעילה · KAIRI {detail.order_number ?? 'טיוטה'}</Link>}
      </div>
    </div>
  </div>
}

function ArchiveReader({ number }: { number: string }) {
  const [data, setData] = useState<Detail | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    async function read() {
      try {
        const { data: row, error } = await supabase.rpc('lookup_tofsy_order', { p_external_id: number, p_details: true })
        if (!active) return
        if (error) throw error
        if (!row?.archived) { setStatus('missing'); return }
        setData(row); setStatus('ready')
      } catch { if (active) setStatus('error') }
    }
    void read()
    return () => { active = false }
  }, [number, attempt])
  if (status === 'ready' && data) return <ArchiveCard detail={data} />
  return <div className="card p-5" role="status">
    {status === 'loading' && 'טוען כרטיס הזמנה…'}
    {status === 'missing' && 'לא נמצאה הזמנת ארכיון זמינה במספר הזה.'}
    {status === 'error' && <>טעינת הכרטיס נכשלה. <button className="btn-ghost" onClick={() => { setStatus('loading'); setAttempt(n => n + 1) }}>נסה שוב</button></>}
  </div>
}

export default function ArchiveOrderPage() {
  const { externalId = '' } = useParams()
  const { session, profile } = useAuth()
  const allowed = session?.user.id === profile?.id && profile?.is_active &&
    (profile.role === 'admin' || profile.role === 'office') && /^[0-9]{1,64}$/.test(externalId)
  return <div className="pb-10">
    <Link to="/orders" className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-brand">
      <ArrowRight size={16} aria-hidden="true" />חזרה להזמנות</Link>
    {allowed ? <ArchiveReader key={profile.id + ':' + externalId} number={externalId} />
      : <p className="card p-4">הכרטיס אינו זמין בחשבון הזה.</p>}
  </div>
}
