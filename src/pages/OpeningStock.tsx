import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useLocations, lookupBarcode, rpc, errMsg } from '../lib/queries'
import { useScanner, beep } from '../components/useScanner'
import { ArticlePicker, loadArticle, type PickedArticle } from '../components/ArticlePicker'
import { SizeGrid } from '../components/SizeGrid'
import { Button, Card, Field, Notice, PageTitle, Select } from '../components/ui'

/**
 * Opening stock: either scan each labelled box (count by scan) or fill the size grid per article.
 * Both post 'opening' ledger rows at the chosen location.
 */
export function OpeningStockPage() {
  const qc = useQueryClient()
  const { data: locations } = useLocations()
  const [locationId, setLocationId] = useState('')
  const [picked, setPicked] = useState<PickedArticle[]>([])
  const [qty, setQty] = useState<Record<string, number>>({})
  const [last, setLast] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const total = Object.values(qty).reduce((a, b) => a + b, 0)

  useScanner(async (code) => {
    const sku = await lookupBarcode(code)
    if (!sku) {
      beep(false)
      setLast(`Barcode ${code} not found`)
      return
    }
    beep(true)
    setQty((q) => ({ ...q, [sku.sku_id]: (q[sku.sku_id] || 0) + 1 }))
    setLast(`${sku.article_no} ${sku.colour} size ${sku.size}: +1`)
    if (!picked.some((p) => p.article.id === sku.article_id)) {
      const full = await loadArticle(sku.article_id)
      setPicked((p) => (p.some((x) => x.article.id === full.article.id) ? p : [...p, full]))
    }
  }, !busy)

  const post = async () => {
    if (!locationId) return setMsg({ tone: 'error', text: 'Choose the location first' })
    const lines = picked.flatMap((p) =>
      p.skus.filter((s) => (qty[s.id] || 0) > 0).map((s) => ({ sku_id: s.id, qty: qty[s.id], unit_cost: s.cost_price ?? p.article.cost_price })),
    )
    if (lines.length === 0) return setMsg({ tone: 'error', text: 'Nothing to post' })
    setBusy(true)
    try {
      const n = await rpc<number>('post_opening_stock', { p_location_id: locationId, p_lines: lines })
      setMsg({ tone: 'ok', text: `Posted ${total} pairs across ${n} SKUs. Stock is live.` })
      setPicked([])
      setQty({})
      qc.invalidateQueries({ queryKey: ['stock'] })
    } catch (e) {
      setMsg({ tone: 'error', text: errMsg(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageTitle crumbs={[{ label: 'Inventory' }, { label: 'Opening stock' }]}>Opening stock</PageTitle>
      <Card className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Location where this stock is">
          <Select value={locationId} onChange={(e) => setLocationId(e.target.value)}>
            <option value="">Choose…</option>
            {locations?.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </Select>
        </Field>
        <div>
          <div className="text-sm text-slate-500">Scan each labelled box, or add an article and type the counts</div>
          <div className="text-4xl font-bold">{total} pairs</div>
          {last && <div className="text-slate-600">{last}</div>}
        </div>
      </Card>

      <Card className="mb-4">
        <ArticlePicker excludeIds={picked.map((p) => p.article.id)} onPick={(p) => setPicked([...picked, p])} />
      </Card>

      {picked.map((p) => (
        <Card key={p.article.id} className="mb-4">
          <div className="mb-2 text-base font-bold">
            {p.article.article_no} <span className="font-normal">{p.article.name}</span>
          </div>
          <SizeGrid skus={p.skus} sizes={p.sizeSet.sizes} qty={qty} onChange={(id, n) => setQty({ ...qty, [id]: n })} />
        </Card>
      ))}

      {msg && (
        <div className="mb-4">
          <Notice tone={msg.tone}>{msg.text}</Notice>
        </div>
      )}
      <Button onClick={post} disabled={busy || total === 0}>
        Post {total} pairs as opening stock
      </Button>
    </div>
  )
}
