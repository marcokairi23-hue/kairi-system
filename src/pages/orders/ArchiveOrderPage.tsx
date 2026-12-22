import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowRight, ChevronDown, Layers, MapPin, Package, Phone, Ruler, TriangleAlert, Wallet } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import DraftPreview from './DraftPreview'
import ArchiveSourceFiles, { type SourceFile } from './ArchiveSourceFiles'
import ArchiveOrderHeader, { type Summary } from './ArchiveOrderHeader'

interface Item {
  location: string | null
  kind: string | null
  width: string | null
  height: string | null
  fabric: string | null
  price: string | null
  notes: string | null
}
export interface Detail extends Summary {
  source_status?: string | null
  source_agent?: string | null
  source_list_agent?: string | null
  source_note?: string | null
  customer_name: string | null
  customer_phone: string | null
  customer_address: string | null
  reported_total: string | null
  // Older lookup versions omit this key. A null value means absent in TOFSY.
  reported_installation?: string | number | null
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
  SOURCE_ITEM_DIMENSIONS_BLANK: 'חסרות מידות במקור',
  SOURCE_AGENT_FIELD_DIFFERENCE: 'יש הבדל בשדות הסוכן במקור',
  SOURCE_PAYMENT_NOTE_CONFLICT: 'יש סתירה בהערת התשלום',
  SOURCE_REPORTED_ACCESSORY_TOTAL_DIFFERENCE: 'קיימת אי־התאמה בסכום האביזרים',
}

function sourceMoney(value: string | number | null | undefined, missing = '₪0 · חסר במקור') {
  if (value === undefined) return 'לא זמין כעת'
  if (value === null || String(value).trim() === '') return missing
  const amount = Number(value)
  return Number.isFinite(amount)
    ? amount.toLocaleString('he-IL', { style: 'currency', currency: 'ILS', minimumFractionDigits: 0 })
    : value
}

const accessoryNames: Record<string, string> = { tieback: 'חובק', opening_rod: 'מקל הסטה' }

function SourceItems({ items }: { items: Item[] }) {
  const rows = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState(false)
  function toggleAll() {
    rows.current?.querySelectorAll('details').forEach(row => { row.open = !expanded })
    setExpanded(!expanded)
  }
  return <section className="card overflow-hidden">
    <div className="flex flex-wrap items-center justify-between gap-1 bg-purple-600 px-3 py-1 text-sm text-white">
      <h2 className="flex items-center gap-2 font-bold">
        <Layers size={16} aria-hidden="true" /> פריטי ההזמנה ({items.length})
      </h2>
      {items.length > 0 && <button type="button" className="rounded-md px-2 py-2 text-xs font-semibold hover:bg-purple-700"
        onClick={toggleAll}>{expanded ? 'כווץ הכל' : 'הרחב הכל'}</button>}
    </div>
    {items.length === 0 && <p className="p-4 text-sm text-slate-500">אין פריטים מדווחים במקור.</p>}
    <div ref={rows} className="divide-y">{items.map((item, i) =>
      <details key={i} className="group" onToggle={() => setExpanded(!rows.current?.querySelector('details:not([open])'))}>
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 py-3 text-sm hover:bg-slate-50 focus-visible:outline-offset-[-2px] [&::-webkit-details-marker]:hidden">
          <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-slate-500 group-open:rotate-180" />
          <span className="grid min-w-0 flex-1 gap-x-2 gap-y-1 sm:grid-cols-2 sm:items-center">
            <span className="min-w-0">
              <bdi className="font-bold">{item.location || 'פריט ' + (i + 1)}</bdi>
              {item.kind && <span className="text-slate-600"> · <bdi>{item.kind}</bdi></span>}
            </span>
            <span dir="ltr" className="text-right text-xs text-slate-600 sm:text-sm">
              <span className="sr-only">רוחב </span><bdi>{item.width || '—'}</bdi>
              {' × '}<span className="sr-only">גובה </span><bdi>{item.height || '—'}</bdi>
            </span>
          </span>
          <span className="max-w-[32%] text-end font-semibold text-brand">{sourceMoney(item.price)}</span>
        </summary>
        <div className="px-4 pb-4">
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {([['בד', item.fabric], ['רוחב', item.width], ['גובה', item.height]] as const).map(([label, value]) =>
              <div key={label} className="rounded-lg bg-slate-50 p-2.5">
                <dt className="flex items-center gap-1 text-xs text-slate-500">
                  {label !== 'בד' && <Ruler size={13} aria-hidden="true" />}{label}</dt>
                <dd className="mt-1 text-sm font-semibold"><bdi>{value || '—'}</bdi></dd>
              </div>)}
          </dl>
          {item.notes && <p className="mt-3 whitespace-pre-wrap border-s-2 border-purple-200 ps-3 text-sm text-slate-600">{item.notes}</p>}
        </div>
      </details>)}</div>
  </section>
}

function SourceData({ detail }: { detail: Detail }) {
  const fields = [
    ['מספר TOFSY', detail.external_id],
    ['סטטוס TOFSY', detail.source_status],
    ['תאריך הזמנה', detail.source_date?.split('-').reverse().join('.')],
    ['סוכן בטופס', detail.source_agent],
    ['סוכן ברשימה', detail.source_list_agent],
    ['הערות הזמנה', detail.source_note],
  ] as const
  const issues = new Set(detail.flags.flatMap(flag =>
    flag === 'SOURCE_ACCESSORY_ONLY' ? [] : [flagLabels[flag] ?? 'חריגה נוספת שסומנה במקור']))
  if (detail.source_agent?.trim() && detail.source_list_agent?.trim() &&
      detail.source_agent.trim() !== detail.source_list_agent.trim()) {
    issues.add(flagLabels.SOURCE_AGENT_FIELD_DIFFERENCE)
  }
  if (detail.source_status !== undefined && !detail.source_status?.trim()) issues.add('סטטוס TOFSY חסר במקור')
  if (detail.reported_installation !== undefined && !String(detail.reported_installation ?? '').trim()) {
    issues.add('סכום ההתקנה חסר במקור')
  }
  if (detail.items.some(item => !item.price?.trim())) issues.add(flagLabels.SOURCE_MISSING_ITEM_COST)
  if (!detail.reported_total?.trim()) issues.add('הסכום הכולל חסר במקור')
  return <>
    <section className="card p-4">
      <h2 className="font-bold text-brand-dark">נתונים קיימים במקור</h2>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        {fields.map(([label, value]) => value?.trim() && <div key={label}>
          <dt className="text-xs text-slate-500">{label}</dt>
          <dd className="whitespace-pre-wrap font-semibold"><bdi>{value}</bdi></dd>
        </div>)}
      </dl>
      {detail.source_status === undefined && <p role="status" className="mt-3 text-sm text-slate-500">
        סטטוס המקור, הסוכן והערות ההזמנה אינם זמינים כעת.
      </p>}
    </section>
    <section className={issues.size ? 'rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900' : 'card p-4'}>
      <h2 className="flex items-center gap-2 font-bold">
        {issues.size > 0 && <TriangleAlert size={16} aria-hidden="true" />}נתונים לבירור
      </h2>
      {issues.size ? <ul className="mt-2 list-inside list-disc space-y-1 text-sm">
        {Array.from(issues, message => <li key={message}>{message}</li>)}
      </ul> : <p className="mt-2 text-sm">אין חריגות בנתונים שהתקבלו.</p>}
    </section>
    <div className="card p-4"><ArchiveSourceFiles files={detail.documents} /></div>
  </>
}

function ArchiveCard({ detail }: { detail: Detail }) {
  const [tab, setTab] = useState<'details' | 'source'>('details')
  const { profile } = useAuth()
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
    <ArchiveOrderHeader order={detail} />
    <div className="flex gap-1" role="group" aria-label="תצוגת הזמנה">
      {([['details', 'פרטי הזמנה'], ['source', 'נתוני מקור']] as const).map(([key, label]) =>
        <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}
          className={`rounded-full px-3 py-2 text-sm font-medium transition-colors ${tab === key
            ? 'bg-brand text-white' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
          {label}
        </button>)}
    </div>
    <div hidden={tab !== 'details'} className="space-y-3 [overflow-wrap:anywhere]">
      <section className="card p-4">
        <h2 className="text-xs font-bold text-slate-500">פרטי לקוח</h2>
        <p className="mt-1 text-lg font-bold">{detail.customer_name || 'שם לא צוין במקור'}</p>
        <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {detail.customer_phone && <a className="inline-flex items-center gap-1 text-brand" href={'tel:' + detail.customer_phone}>
            <Phone size={14} aria-hidden="true" /><bdi>{detail.customer_phone}</bdi></a>}
          {detail.customer_address && <span className="inline-flex items-center gap-1 text-slate-600">
            <MapPin size={14} aria-hidden="true" />{detail.customer_address}</span>}
        </div>
      </section>
      <div className="grid items-start gap-4 md:grid-cols-3">
        <div className="min-w-0 space-y-4 md:col-span-2">
          <SourceItems items={detail.items} />
          {accessories.length > 0 && <section className="card p-4">
            {onlyZeros ? <details><summary className="cursor-pointer text-sm font-semibold">אביזרים · כמות מדווחת 0</summary>{accessoryRows}</details>
              : <><h2 className="flex items-center gap-2 font-bold"><Package size={17} aria-hidden="true" />אביזרים</h2>{accessoryRows}</>}
          </section>}
        </div>
        <div className="min-w-0 space-y-4">
          <section className="card p-4">
            <h2 className="flex items-center gap-2 font-bold"><Wallet size={17} aria-hidden="true" />סיכום כספי במקור</h2>
            <dl className="mt-3 divide-y text-sm">
              {([
                ['סה״כ הזמנה', detail.reported_total, 'font-bold'],
                ['התקנה', detail.reported_installation, 'font-medium', 'חסר במקור'],
                ['שולם', detail.reported_paid, 'text-green-700'],
                ['יתרה', detail.reported_remaining, 'font-bold text-brand'],
              ] as const)
                .map(([label, amount, style, missing])=><div key={label} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                  <dt className="text-slate-600">{label}</dt><dd className={style}>{sourceMoney(amount, missing)}</dd></div>)}
            </dl>
          </section>
          {!detail.order_id && profile?.role === 'admin' && <DraftPreview detail={detail} />}
          {detail.order_id && <Link className="btn-ghost w-full" to={'/orders/' + detail.order_id}>
            פתח הזמנה פעילה · KAIRI {detail.order_number ?? 'טיוטה'}</Link>}
        </div>
      </div>
    </div>
    <div hidden={tab !== 'source'} className="space-y-3 [overflow-wrap:anywhere]">
      <SourceData detail={detail} />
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
        if (!row?.archived || row.external_id !== number) { setStatus('missing'); return }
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
    <Link to="/orders?scope=archive" className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-brand">
      <ArrowRight size={16} aria-hidden="true" />חזרה לארכיון</Link>
    {allowed ? <ArchiveReader key={profile.id + ':' + externalId} number={externalId} />
      : <p className="card p-4">הכרטיס אינו זמין בחשבון הזה.</p>}
  </div>
}
