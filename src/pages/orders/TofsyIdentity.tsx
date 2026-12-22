import { useEffect, useState } from 'react'
import { useAuth } from '../../lib/auth'
import { supabase } from '../../lib/supabase'

type Identities = { key: string; numbers: Map<string, string>; failed: boolean }
const empty = new Map<string, string>()

// The request is scoped to the IDs already returned by orders RLS. Do not
// query the archive, infer a link from a coincident number, or fetch per card.
export function useTofsyNumbers(ids: string[]) {
  const { profile, session } = useAuth()
  const user = profile?.is_active && session?.user.id === profile.id ? profile : null
  const key = user && ids.length ? JSON.stringify([user.id, user.role, ids]) : ''
  const [state, setState] = useState<Identities>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!key) { setState(undefined); return }
    let current = true
    const requested: string[] = JSON.parse(key)[2]
    async function load() {
      try {
        const { data, error } = await supabase.rpc('tofsy_order_numbers', { p_order_ids: requested })
        if (error || !data || typeof data !== 'object' || Array.isArray(data)) throw new Error()
        const numbers = new Map<string, string>()
        for (const id of requested) {
          const source = data[id]
          if (typeof source === 'string' && /^[0-9]{1,64}$/.test(source)) numbers.set(id, source)
        }
        if (current) setState({ key, numbers, failed: false })
      } catch {
        if (current) setState({ key, numbers: empty, failed: true })
      }
    }
    void load()
    return () => { current = false }
  }, [key, attempt])

  const active = key && state?.key === key ? state : undefined
  return {
    numbers: active?.numbers ?? empty,
    loading: !!key && !active,
    warning: active?.failed ? <div className="my-2 text-sm text-amber-800" role="status">
      מספרי TOFSY אינם זמינים כעת. <button type="button" className="underline"
        onClick={() => { setState(undefined); setAttempt(n => n + 1) }}>נסה שוב</button>
    </div> : null,
  }
}

export function OrderNumbers({ local, source }: { local: number | null; source?: string }) {
  return <span className="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1">
    {local != null && <bdi dir="ltr" className="font-semibold">KAIRI #{local}</bdi>}
    {source && <span dir="ltr" className="inline-flex min-w-0 items-center gap-1 text-brand-dark">
      <span className="rounded-full bg-brand-light px-2 py-0.5 text-xs font-semibold">TOFSY</span>
      <bdi className="text-sm font-semibold [overflow-wrap:anywhere]">#{source}</bdi>
    </span>}
  </span>
}
