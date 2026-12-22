import { useEffect, useRef, useState } from 'react'
import { FileText } from 'lucide-react'
import { supabase } from '../../lib/supabase'

export interface SourceFile {
  id: string
  path: string
  mime: 'application/pdf' | 'image/png' | 'image/jpeg'
  group: string | null
  position: number | null
  expected: number | null
  complete: boolean
}

// A reported page count alone does not establish full coverage.
function printableSets(files: SourceFile[]): SourceFile[][] {
  const results = files.filter(f => f.mime === 'application/pdf' && f.complete).map(f => [f])
  const groups = new Map<string, SourceFile[]>()
  for (const file of files) {
    if (!file.group || file.mime === 'application/pdf') continue
    const group = groups.get(file.group) ?? []
    group.push(file)
    groups.set(file.group, group)
  }
  for (const group of groups.values()) {
    group.sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    if (group.every((f, i) => f.complete && f.expected === group.length && f.position === i + 1)) {
      results.push(group)
    }
  }
  return results
}

export default function ArchiveSourceFiles({ files }: { files: SourceFile[] }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef(false)
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])

  async function openFiles(selected: SourceFile[], print: boolean) {
    const preview = window.open('', '_blank')
    if (!preview) { setError('יש לאפשר פתיחת חלון להצגת המסמך.'); return }
    preview.opener = null
    preview.document.title = print ? 'הדפס ישן' : 'מסמך מקור'
    preview.document.documentElement.dir = 'rtl'
    preview.document.body.textContent = 'טוען מסמך מקור…'
    setError('')
    setBusy(true)
    const urls: string[] = []
    const release = () => urls.splice(0).forEach(url => URL.revokeObjectURL(url))
    preview.addEventListener('pagehide', release, { once: true })
    try {
      for (const file of selected) {
        const { data, error: downloadError } = await supabase.storage
          .from('tofsy-source-documents').download(file.path)
        if (downloadError || !data || !active.current || preview.closed) throw new Error()
        if (data.type.split(';')[0] !== file.mime) throw new Error()
        urls.push(URL.createObjectURL(data))
      }
      const doc = preview.document
      doc.body.replaceChildren()
      doc.body.style.margin = '0'
      if (selected[0].mime === 'application/pdf') {
        const frame = doc.createElement('iframe')
        frame.title = 'PDF מקור'
        frame.style.cssText = 'display:block;width:100%;height:100vh;border:0'
        frame.src = urls[0]
        // The PDF viewer also provides its own print button if the browser blocks automatic printing.
        if (print) frame.onload = () => { try { frame.contentWindow?.print() } catch { /* native PDF controls */ } }
        doc.body.append(frame)
      } else {
        const images = urls.map((url, i) => {
          const img = doc.createElement('img')
          img.alt = 'צילום מקור ' + (selected[i].position ?? i + 1)
          img.style.cssText = 'display:block;max-width:100%;max-height:100vh;margin:auto;break-after:page;object-fit:contain'
          img.src = url
          doc.body.append(img)
          return img
        })
        if (print) {
          await Promise.all(images.map(img => img.decode()))
          if (!preview.closed && active.current) preview.print()
        }
      }
    } catch {
      release()
      if (!preview.closed) preview.close()
      if (active.current) setError('לא ניתן לפתוח את המסמך. יש לבדוק את ההרשאה ולנסות שוב.')
    } finally {
      if (active.current) setBusy(false)
    }
  }

  const sets = printableSets(files)
  return <section aria-label="מסמכי מקור">
    <h2 className="mb-3 flex items-center gap-2 font-bold"><FileText size={17} aria-hidden="true" />מסמכי מקור</h2>
    {files.length === 0 && <p className="text-sm text-slate-600">אין מסמך מקור זמין לצפייה.</p>}
    {files.map(f => <button key={f.id} type="button" className="btn-ghost m-1" disabled={busy}
      onClick={() => openFiles([f], false)}>
      {f.mime === 'application/pdf' ? 'פתח PDF' : 'פתח צילום ' + (f.position ?? '')}
      {!sets.some(set => set.includes(f)) && ' · שלמות המקור לא אומתה'}
    </button>)}
    {sets.map((set, i) => <button type="button" key={set[0].id} disabled={busy} className="btn-ghost m-1"
      onClick={() => openFiles(set, true)}>הדפס ישן{sets.length > 1 ? ' · ' + (i + 1) : ''}</button>)}
    {error && <p role="alert" className="text-red-700 text-sm">{error}</p>}
  </section>
}
