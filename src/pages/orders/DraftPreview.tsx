import { useState } from 'react'
import type { Detail } from './ArchiveOrderPage'

type Field = { name: string; label: string; kind: 'text' | 'money' | 'meters' }
const blank = (v: string | null) => !v?.trim()
const meters = (v: string | null) => !!v && /^\d+(\.\d+)?$/.test(v.trim()) && Number(v) > 0

// Only propose corrections for the draft. Raw measurements can be textual.
// The isolated SQL model validates normalized dimensions independently.
function missingFields(order: Detail) {
  const fields: Field[] = []
  if (blank(order.customer_name)) fields.push({ name: 'customer', label: 'שם לקוח', kind: 'text' })
  if (blank(order.reported_total)) fields.push({ name: 'total', label: 'סכום הזמנה (₪)', kind: 'money' })
  order.items.forEach((item, i) => {
    const label = 'פריט ' + (i + 1)
    if (blank(item.location)) fields.push({ name: 'location' + i, label: label + ' · מיקום', kind: 'text' })
    if (!meters(item.width)) fields.push({ name: 'width' + i, label: label + ' · רוחב במטרים', kind: 'meters' })
    if (!meters(item.height)) fields.push({ name: 'height' + i, label: label + ' · גובה במטרים', kind: 'meters' })
    if (blank(item.price)) fields.push({ name: 'price' + i, label: label + ' · מחיר (₪)', kind: 'money' })
  })
  return fields
}

// Deliberately local: no mutation client, RPC, persistence or real order number.
export default function DraftPreview({ detail }: { detail: Detail }) {
  const [step, setStep] = useState<'closed' | 'review' | 'done'>('closed')
  const [values, setValues] = useState<Record<string, string>>({})
  const fields = missingFields(detail)
  const valid = fields.every(({ name, kind }) => {
    const value = values[name]?.trim()
    if (!value) return false
    if (kind === 'text') return true
    return Number.isFinite(Number(value)) && (kind === 'money'
      ? /^\d+(\.\d{1,2})?$/.test(value) : meters(value))
  })
  if (step === 'closed') return <div>
    <button type="button" className="btn-primary w-full" onClick={() => setStep('review')}>העבר להזמנות פעילות</button>
    <p className="mt-1 text-center text-xs text-slate-500">תצוגה מקדימה בלבד</p>
  </div>
  return <section className="card space-y-3 p-4 text-sm">
    <h2 className="font-bold text-brand-dark">טיוטה להזמנה פעילה · הדמיה</h2>
    {step === 'done' ? <p role="status">ההדמיה הושלמה. לא נוצרה הזמנה ולא הוקצה מספר KAIRI.</p> : <>
      <p>המקור יישאר בארכיון. ההשלמות מיועדות לטיוטה בלבד, ללא גבייה או שחרור לייצור.</p>
      {fields.map(field => <label key={field.name} className="block font-medium">
        {field.label}
        <input className="input mt-1" required autoComplete="off" maxLength={field.kind === 'text' ? 200 : 15}
          inputMode={field.kind === 'text' ? 'text' : 'decimal'} value={values[field.name] ?? ''}
          onChange={e => setValues({ ...values, [field.name]: e.target.value })} />
      </label>)}
      {!valid && <p className="text-xs text-slate-600">נדרשת השלמת כל השדות. מידות במטרים מעל אפס, מחיר אפס או יותר.</p>}
      <button type="button" className="btn-primary w-full" disabled={!valid}
        onClick={() => setStep('done')}>אישור טיוטה בהדמיה</button>
    </>}
    <button type="button" className="btn-ghost w-full" onClick={() => { setValues({}); setStep('closed') }}>
      {step === 'done' ? 'סגירה' : 'ביטול'}
    </button>
  </section>
}
