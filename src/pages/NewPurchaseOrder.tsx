import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useSuppliers, rpc, errMsg } from '../lib/queries'
import { ArticlePicker, loadArticle, type PickedArticle } from '../components/ArticlePicker'
import { SizeGrid } from '../components/SizeGrid'
import { Button, Card, Field, Input, Notice, PageTitle, Select, fmtDate } from '../components/ui'

export function NewPurchaseOrder() {
  const nav = useNavigate()
  const qc = useQueryClient()
  const [params] = useSearchParams()
  const copyFrom = params.get('copy')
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

  // "Copy a previous PO": load its supplier, articles and quantities so nothing is retyped.
  useEffect(() => {
    if (!copyFrom) return
    ;(async () => {
      const { data, error } = await supabase.from('purchase_orders').select('supplier_id, notes, purchase_order_lines(sku_id, qty_ordered, unit_cost, skus(article_id))').eq('id', copyFrom).single()
      if (error || !data) return setError('Could not load the PO to copy')
      setSupplierId(data.supplier_id)
      const lines = data.purchase_order_lines as unknown as { sku_id: string; qty_ordered: number; unit_cost: number | null; skus: { article_id: string } | null }[]
      const ids = Array.from(new Set(lines.map((l) => l.skus?.article_id).filter(Boolean))) as string[]
      const arts = await Promise.all(ids.map(loadArticle))
      setPicked(arts)
      setQty(Object.fromEntries(lines.map((l) => [l.sku_id, l.qty_ordered])))
      const c: Record<string, string> = {}
      for (const l of lines) if (l.skus && l.unit_cost != null) c[l.skus.article_id] = String(l.unit_cost)
      setCost(c)
    })()
  }, [copyFrom])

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
      <PageTitle crumbs={[{ label: 'Purchase' }, { label: 'Purchase orders', to: '/purchase-orders' }, { label: 'New' }]} subtitle={copyFrom ? 'Copied from a previous PO. Adjust quantities and save.' : undefined}>
        New purchase order
      </PageTitle>
      <Card className="mb-3"><div className="grid grid-cols-1 gap-3 md:grid-cols-4">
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
        <CopyPrevious supplierId={supplierId} />
      </div></Card>

      <Card className="mb-3" title="Add articles">
        <ArticlePicker excludeIds={picked.map((p) => p.article.id)} onPick={(p) => setPicked([...picked, p])} />
      </Card>

      {picked.map((p) => (
        <Card key={p.article.id} className="mb-3">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="text-base font-bold">
              {p.article.article_no} <span className="font-normal">{p.article.name}</span>
              <span className="ml-2 text-xs font-normal text-slate-500">{p.article.brand}</span>
            </div>
            <div className="flex items-center gap-3">
              <label className="text-sm text-slate-600">
                Cost per pair (₹)
                <input
                  type="number"
                  className="ml-2 h-8 w-24 rounded border border-slate-300 px-2 text-sm"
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

/** Dropdown of the supplier's previous POs; choosing one reloads this screen with its lines. */
function CopyPrevious({ supplierId }: { supplierId: string }) {
  const nav = useNavigate()
  const { data } = useQuery({
    queryKey: ['purchase_orders', 'by-supplier', supplierId],
    enabled: !!supplierId,
    queryFn: async () => {
      const { data, error } = await supabase.from('purchase_orders').select('id, po_no, created_at').eq('supplier_id', supplierId).order('created_at', { ascending: false }).limit(30)
      if (error) throw error
      return data as { id: string; po_no: string; created_at: string }[]
    },
  })
  return (
    <Field label="Copy a previous PO">
      <Select value="" disabled={!supplierId || !data?.length} onChange={(e) => e.target.value && nav(`/purchase-orders/new?copy=${e.target.value}`)}>
        <option value="">{!supplierId ? 'Pick a supplier first' : data?.length ? 'Choose…' : 'No previous POs'}</option>
        {data?.map((p) => (
          <option key={p.id} value={p.id}>
            {p.po_no} · {fmtDate(p.created_at)}
          </option>
        ))}
      </Select>
    </Field>
  )
}
