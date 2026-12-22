import { FormEvent, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Archive, CalendarDays, ChevronLeft, Search } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import type { Summary } from './ArchiveOrderPage'

type Result =
  | { state: 'idle' | 'loading' | 'missing' | 'error' }
  | { state: 'found'; summary: Summary }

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

  async function lookup() {
    if (!valid) return
    const current = ++sequence.current
    setResult({ state: 'loading' })
    try {
      const { data, error } = await supabase.rpc('lookup_tofsy_order', { p_external_id: query, p_details: false })
      if (current !== sequence.current) return
      if (error) throw error
      if (!data) { setResult({ state: 'missing' }); return }
      setResult({ state: 'found', summary: data })
    } catch {
      if (current !== sequence.current) return
      setResult({ state: 'error' })
    }
  }

  function submit(event: FormEvent) { event.preventDefault(); void lookup() }

  return <div className="mb-4">
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <input type="search" className="input flex-1 min-w-40" aria-label="חיפוש הזמנות"
        placeholder="חיפוש לפי שם לקוח, טלפון או מספר..." value={value} onChange={e => edit(e.target.value)} />
      <button type="submit" disabled={!valid || result.state === 'loading'} className="btn-primary"><Search size={16} aria-hidden="true" />חפש מספר TOFSY</button>
    </form>
    <div role="status" aria-live="polite" className="text-sm">
      {result.state === 'loading' && 'מחפש מספר TOFSY…'}
      {result.state === 'missing' && 'לא נמצאה הזמנת TOFSY זמינה במספר הזה.'}
      {result.state === 'error' && 'החיפוש לא הושלם. אפשר ללחוץ שוב על חפש מספר TOFSY.'}
    </div>
    {result.state === 'found' && <section className="card mt-3 border-s-4 border-s-brand p-4 sm:max-w-md" aria-label="תוצאת חיפוש TOFSY">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="rounded-lg bg-teal-50 p-2 text-brand"><Archive size={20} aria-hidden="true" /></span>
          <div><strong className="block text-base"><bdi>TOFSY {result.summary.external_id}</bdi></strong>
            {result.summary.source_date && <time dateTime={result.summary.source_date} className="flex items-center gap-1 text-xs text-slate-500">
              <CalendarDays size={13} aria-hidden="true" />{result.summary.source_date.split('-').reverse().join('.')}</time>}
          </div>
        </div>
        <span className="rounded-full bg-teal-50 px-2 py-1 text-xs font-semibold text-teal-800">
          {result.summary.archived ? 'בארכיון' : 'מקושרת ל־KAIRI'}</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
        {result.summary.archived && <Link className="btn-primary" to={'/orders/archive/' + result.summary.external_id}>
          פתח כרטיס הזמנה <ChevronLeft size={16} aria-hidden="true" /></Link>}
        {result.summary.order_id && <Link className="btn-ghost" to={'/orders/' + result.summary.order_id}>
          פתח הזמנה פעילה · KAIRI {result.summary.order_number ?? 'טיוטה'}</Link>}
      </div>
    </section>}
  </div>
}
