import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth, hasRole } from '../lib/auth'
import { useLocations, lookupBarcode } from '../lib/queries'
import { useScanner, beep } from '../components/useScanner'
import type { StockRow } from '../lib/types'
import { Card, Input, Notice, PageTitle, Select, Spinner, money } from '../components/ui'

/** Stock on hand as a size grid per article, per location or all locations. */
export function StockPage() {
  const { profile } = useAuth()
  const seesAll = hasRole(profile, 'owner', 'store_manager')
  const { data: locations } = useLocations()
  const [locationId, setLocationId] = useState(seesAll ? '' : profile?.location_id ?? '')
  const [params] = useSearchParams()
  const [search, setSearch] = useState(params.get('q') ?? '')
  useEffect(() => {
    if (params.get('q') != null) setSearch(params.get('q')!)
  }, [params])
  const [scanMsg, setScanMsg] = useState<string | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['stock', locationId],
    queryFn: async () => {
      let q = supabase.from('v_stock').select('*').gt('qty', 0)
      if (locationId) q = q.eq('location_id', locationId)
      const { data, error } = await q.limit(5000)
      if (error) throw error
      return data as StockRow[]
    },
  })

  useScanner(async (code) => {
    const sku = await lookupBarcode(code)
    if (!sku) {
      beep(false)
      setScanMsg(`Barcode ${code} not found`)
      return
    }
    beep(true)
    setSearch(sku.article_no)
    setScanMsg(null)
  })

  const grouped = useMemo(() => {
    const s = search.toLowerCase()
    const rows = (data ?? []).filter(
      (r) => !s || r.article_no.toLowerCase().includes(s) || r.article_name.toLowerCase().includes(s) || (r.brand ?? '').toLowerCase().includes(s) || r.barcode === s,
    )
    const byArticle = new Map<string, { head: StockRow; sizes: string[]; colours: string[]; qty: Map<string, number>; total: number; value: number }>()
    for (const r of rows) {
      let g = byArticle.get(r.article_id)
      if (!g) {
        g = { head: r, sizes: [], colours: [], qty: new Map(), total: 0, value: 0 }
        byArticle.set(r.article_id, g)
      }
      if (!g.sizes.includes(r.size)) g.sizes.push(r.size)
      if (!g.colours.includes(r.colour)) g.colours.push(r.colour)
      const k = `${r.colour}|${r.size}`
      g.qty.set(k, (g.qty.get(k) || 0) + r.qty)
      g.total += r.qty
      g.value += r.qty * (r.cost_price ?? 0)
    }
    for (const g of byArticle.values()) g.sizes.sort((a, b) => Number(a) - Number(b) || a.localeCompare(b))
    return Array.from(byArticle.values()).sort((a, b) => a.head.article_no.localeCompare(b.head.article_no))
  }, [data, search])

  const totalPairs = grouped.reduce((n, g) => n + g.total, 0)
  const totalValue = grouped.reduce((n, g) => n + g.value, 0)

  return (
    <div>
      <PageTitle crumbs={[{ label: 'Inventory' }, { label: 'Stock' }]}>Stock</PageTitle>
      <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <Input placeholder="Search or scan a box" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select value={locationId} onChange={(e) => setLocationId(e.target.value)} disabled={!seesAll}>
          {seesAll && <option value="">All locations</option>}
          {locations?.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </Select>
        <div className="flex items-center text-sm">
          <span className="font-bold">{totalPairs.toLocaleString('en-IN')} pairs</span>
          {hasRole(profile, 'owner', 'store_manager', 'warehouse') && totalValue > 0 && <span className="ml-3 text-slate-500">at cost {money(totalValue)}</span>}
        </div>
      </div>
      {scanMsg && (
        <div className="mb-4">
          <Notice tone="warn">{scanMsg}</Notice>
        </div>
      )}
      {isLoading ? (
        <Spinner />
      ) : (
        <div className="space-y-3">
          {grouped.map((g) => (
            <Card key={g.head.article_id}>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <div className="text-base font-bold">
                  {g.head.article_no} <span className="font-normal">{g.head.article_name}</span>
                  <span className="ml-2 text-xs font-normal text-slate-500">
                    {g.head.brand} · MRP {money(g.head.mrp)}
                  </span>
                </div>
                <div className="text-sm font-semibold">{g.total} pairs</div>
              </div>
              <table className="text-center">
                <thead className="text-sm text-slate-500">
                  <tr>
                    <th className="pr-4 text-left">Colour</th>
                    {g.sizes.map((s) => (
                      <th key={s} className="w-14">
                        {s}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {g.colours.map((c) => (
                    <tr key={c}>
                      <td className="pr-4 text-left font-semibold">{c}</td>
                      {g.sizes.map((s) => {
                        const n = g.qty.get(`${c}|${s}`) || 0
                        return (
                          <td key={s} className={`py-1 text-sm ${n === 0 ? 'text-slate-300' : n <= 1 ? 'font-bold text-amber-700' : 'font-semibold'}`}>
                            {n}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          ))}
          {grouped.length === 0 && <div className="py-8 text-center text-slate-500">No stock here yet.</div>}
        </div>
      )}
    </div>
  )
}
