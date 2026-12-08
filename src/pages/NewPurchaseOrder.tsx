import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useSuppliers, rpc, errMsg } from '../lib/queries'
import { ArticlePicker, type PickedArticle } from '../components/ArticlePicker'
import { SizeGrid } from '../components/SizeGrid'
import { Button, Card, Field, Input, Notice, PageTitle, Select } from '../components/ui'

export function NewPurchaseOrder() {
  const nav = useNavigate()
  const qc = useQueryClient()
  const { data: suppliers } = useSuppliers()
  const [supplierId, setSupplierId] = useState('')
  const [expectedOn, setExpectedOn] = useState('')
  const [notes, setNotes] = useState('')
  const [picked, setPicked] = useState<PickedArticle[]>([])
  const [qty, setQty] = useState<Record<string, number>>({})
  const [cost, setCost] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const totalPairs = Object.values(qty).reduce((a, b) => a + b, 0)

  const save = async () => {
    setError(null)
    if (!supplierId) return setError('Pick a supplier')
    const lines = picked.flatMap((p) =>
      p.skus
        .filter((s) => (qty[s.id] || 0) > 0)
        .map((s) => ({
          sku_id: s.id,
          qty: qty[s.id],
          unit_cost: cost[p.article.id] ? Number(cost[p.article.id]) : p.article.cost_price,
        })),
    )
    if (lines.length === 0) return setError('Enter at least one quantity')
    setBusy(true)
    try {
      const id = await rpc<string>('create_purchase_order', {
        p_supplier_id: supplierId,
        p_lines: lines,
        p_expected_on: expectedOn || null,
        p_notes: notes || null,
      })
      qc.invalidateQueries({ queryKey: ['purchase_orders'] })
      nav(`/purchase-orders/${id}`)
    } catch (e) {
      setError(errMsg(e))
      setBusy(false)
    }
  }

  return (
    <div>
      <PageTitle>New purchase order</PageTitle>
      <Card className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-3">
        <Field label="Supplier">
          <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} autoFocus>
            <option value="">Choose…</option>
            {suppliers?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Expected on">
          <Input type="date" value={expectedOn} onChange={(e) => setExpectedOn(e.target.value)} />
        </Field>
        <Field label="Notes">
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </Card>

      <Card className="mb-4">
        <ArticlePicker excludeIds={picked.map((p) => p.article.id)} onPick={(p) => setPicked([...picked, p])} />
      </Card>

      {picked.map((p) => (
        <Card key={p.article.id} className="mb-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xl font-bold">
              {p.article.article_no} <span className="font-normal">{p.article.name}</span>
              <span className="ml-2 text-base font-normal text-stone-500">{p.article.brand}</span>
            </div>
            <div className="flex items-center gap-3">
              <label className="text-sm text-stone-600">
                Cost per pair (₹)
                <input
                  type="number"
                  className="ml-2 h-12 w-28 rounded-lg border-2 border-stone-300 px-2 text-lg"
                  placeholder={String(p.article.cost_price ?? '')}
                  value={cost[p.article.id] ?? ''}
                  onChange={(e) => setCost({ ...cost, [p.article.id]: e.target.value })}
                />
              </label>
              <Button
                variant="ghost"
                onClick={() => {
                  setPicked(picked.filter((x) => x.article.id !== p.article.id))
                  const q = { ...qty }
                  p.skus.forEach((s) => delete q[s.id])
                  setQty(q)
                }}
              >
                Remove
              </Button>
            </div>
          </div>
          <SizeGrid skus={p.skus} sizes={p.sizeSet.sizes} qty={qty} onChange={(id, n) => setQty({ ...qty, [id]: n })} />
        </Card>
      ))}

      {error && (
        <div className="mb-4">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      <div className="flex items-center gap-4">
        <Button onClick={save} disabled={busy || totalPairs === 0}>
          Create PO ({totalPairs} pairs)
        </Button>
        <Button variant="secondary" onClick={() => nav('/purchase-orders')}>
          Cancel
        </Button>
      </div>
    </div>
  )
}
