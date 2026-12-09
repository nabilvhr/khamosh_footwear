import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useLocations, lookupBarcode, rpc, errMsg } from '../lib/queries'
import { useScanner, beep } from '../components/useScanner'
import type { PurchaseOrder, PurchaseOrderLine, SkuLookup } from '../lib/types'
import { Button, Card, Field, FieldGroup, Input, KV, Notice, PageTitle, Spinner, fmtDate, money } from '../components/ui'
import { LabelPanel, type LabelLine } from '../components/LabelPanel'
import { PoStatusBadge } from './PurchaseOrders'

export interface PoFull extends PurchaseOrder {
  purchase_order_lines: PurchaseOrderLine[]
  label_print_runs: { id: string; sticker_count: number; created_at: string }[]
}

export function usePo(id: string | undefined) {
  return useQuery({
    queryKey: ['purchase_order', id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('purchase_orders')
        .select('*, suppliers(name), purchase_order_lines(*, skus(*, articles(article_no, name, brand))), label_print_runs(id, sticker_count, created_at)')
        .eq('id', id!)
        .single()
      if (error) throw error
      const po = data as PoFull
      po.purchase_order_lines.sort((a, b) =>
        `${a.skus?.articles.article_no}${a.skus?.colour}${a.skus?.size.padStart(3, '0')}`.localeCompare(
          `${b.skus?.articles.article_no}${b.skus?.colour}${b.skus?.size.padStart(3, '0')}`,
        ),
      )
      return po
    },
  })
}

export function poLabelLines(po: PoFull): LabelLine[] {
  return po.purchase_order_lines
    .filter((l) => l.skus)
    .map((l) => ({
      key: l.id,
      sku_id: l.sku_id,
      barcode: l.skus!.barcode,
      article_no: l.skus!.articles.article_no,
      article_name: l.skus!.articles.name,
      colour: l.skus!.colour,
      size: l.skus!.size,
      mrp: l.skus!.mrp,
      qty: l.qty_received > 0 ? l.qty_received : l.qty_ordered,
    }))
}

const sortSizes = (a: string, b: string) => Number(a) - Number(b) || a.localeCompare(b)

/** One row of the line grid: an article + colour, with a cell per size. */
interface GridRow {
  key: string
  article_id: string
  article_no: string
  article_name: string
  colour: string
  unit_cost: number | null
  onPo: boolean
  cells: Record<string, { sku_id: string; barcode: string; ordered: number; received: number; scanned: number }>
}

export function PurchaseOrderDetail() {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()
  const qc = useQueryClient()
  const { data: po, isLoading } = usePo(id)
  const { data: locations } = useLocations()
  const warehouse = locations?.find((l) => l.kind === 'warehouse')
  const receiving = params.get('receive') === '1'
  const [showLabels, setShowLabels] = useState(false)

  // Receiving state: scanned counts keyed by sku id, plus SKUs scanned that are not on the PO.
  const [scanned, setScanned] = useState<Record<string, number>>({})
  const [extras, setExtras] = useState<SkuLookup[]>([])
  const [last, setLast] = useState<{ ok: boolean; text: string } | null>(null)
  const [bill, setBill] = useState({ no: '', date: '', amount: '' })
  const [manual, setManual] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!receiving) {
      setScanned({})
      setExtras([])
      setLast(null)
      setError(null)
    }
  }, [receiving])

  const rows = useMemo<GridRow[]>(() => {
    if (!po) return []
    const m = new Map<string, GridRow>()
    for (const l of po.purchase_order_lines) {
      if (!l.skus) continue
      const k = `${l.skus.article_id}|${l.skus.colour}`
      let r = m.get(k)
      if (!r) {
        r = { key: k, article_id: l.skus.article_id, article_no: l.skus.articles.article_no, article_name: l.skus.articles.name, colour: l.skus.colour, unit_cost: l.unit_cost, onPo: true, cells: {} }
        m.set(k, r)
      }
      r.cells[l.skus.size] = { sku_id: l.sku_id, barcode: l.skus.barcode, ordered: l.qty_ordered, received: l.qty_received, scanned: scanned[l.sku_id] ?? 0 }
    }
    for (const s of extras) {
      const k = `${s.article_id}|${s.colour}`
      let r = m.get(k)
      if (!r) {
        r = { key: k, article_id: s.article_id, article_no: s.article_no, article_name: s.article_name, colour: s.colour, unit_cost: null, onPo: false, cells: {} }
        m.set(k, r)
      }
      if (!r.cells[s.size]) r.cells[s.size] = { sku_id: s.sku_id, barcode: s.barcode, ordered: 0, received: 0, scanned: scanned[s.sku_id] ?? 0 }
    }
    return Array.from(m.values())
  }, [po, extras, scanned])

  const sizes = useMemo(() => Array.from(new Set(rows.flatMap((r) => Object.keys(r.cells)))).sort(sortSizes), [rows])
  const cells = rows.flatMap((r) => Object.values(r.cells))
  const ordered = cells.reduce((n, c) => n + c.ordered, 0)
  const received = cells.reduce((n, c) => n + c.received, 0)
  const pending = cells.reduce((n, c) => n + Math.max(0, c.ordered - c.received), 0)
  const scannedTotal = cells.reduce((n, c) => n + c.scanned, 0)
  const short = cells.filter((c) => c.scanned < c.ordered - c.received)
  const excess = cells.filter((c) => c.scanned > Math.max(0, c.ordered - c.received))

  const addScan = async (code: string) => {
    const cell = cells.find((c) => c.barcode === code)
    if (cell) {
      const n = cell.scanned + 1
      setScanned((s) => ({ ...s, [cell.sku_id]: n }))
      const remaining = Math.max(0, cell.ordered - cell.received)
      const over = n > remaining
      beep(!over)
      const r = rows.find((x) => Object.values(x.cells).includes(cell))!
      const size = Object.keys(r.cells).find((k) => r.cells[k] === cell)
      setLast({ ok: !over, text: `${r.article_no} ${r.colour} size ${size}: ${n} of ${remaining}${over ? ' (more than ordered)' : ''}` })
      return
    }
    const sku = await lookupBarcode(code)
    if (!sku) {
      beep(false)
      setLast({ ok: false, text: `Barcode ${code} is not in the system` })
      return
    }
    beep(false)
    setExtras((x) => [...x, sku])
    setScanned((s) => ({ ...s, [sku.sku_id]: 1 }))
    setLast({ ok: false, text: `${sku.article_no} ${sku.colour} size ${sku.size} is NOT on this PO (recorded as extra)` })
  }
  useScanner(addScan, receiving && !busy)

  const confirm = async (closePo: boolean) => {
    if (!warehouse) return setError('No warehouse location found')
    const recv = cells.filter((c) => c.scanned > 0).map((c) => ({ sku_id: c.sku_id, qty: c.scanned }))
    if (recv.length === 0) return setError('Nothing received yet')
    setBusy(true)
    setError(null)
    try {
      const grnId = await rpc<string>('create_grn', {
        p_po_id: id,
        p_location_id: warehouse.id,
        p_lines: recv,
        p_bill_no: bill.no || null,
        p_bill_date: bill.date || null,
        p_bill_amount: bill.amount ? Number(bill.amount) : null,
      })
      await rpc('confirm_grn', { p_grn_id: grnId, p_close_po: closePo })
      qc.invalidateQueries({ queryKey: ['purchase_order', id] })
      qc.invalidateQueries({ queryKey: ['purchase_orders'] })
      qc.invalidateQueries({ queryKey: ['stock'] })
      setParams({})
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  if (isLoading || !po) return <Spinner />
  const canReceive = po.status === 'open' || po.status === 'partly_received'
  const value = po.purchase_order_lines.reduce((n, l) => n + l.qty_ordered * (l.unit_cost ?? 0), 0)

  return (
    <div>
      <PageTitle
        crumbs={[{ label: 'Purchase' }, { label: 'Purchase orders', to: '/purchase-orders' }, { label: po.po_no }]}
        actions={
          receiving ? (
            <>
              <Button onClick={() => confirm(false)} disabled={busy || scannedTotal === 0}>
                Confirm {scannedTotal} pairs into {warehouse?.name ?? 'warehouse'}
              </Button>
              {short.length > 0 && (
                <Button variant="secondary" onClick={() => confirm(true)} disabled={busy || scannedTotal === 0}>
                  Confirm and close PO (short accepted)
                </Button>
              )}
              <Button variant="ghost" onClick={() => setParams({})} disabled={busy}>
                Cancel
              </Button>
            </>
          ) : (
            <>
              {canReceive && <Button onClick={() => setParams({ receive: '1' })}>Receive goods</Button>}
              <Button variant="secondary" onClick={() => setShowLabels(!showLabels)}>
                Print labels
              </Button>
              <Button variant="secondary" onClick={() => nav(`/purchase-orders/new?copy=${po.id}`)}>
                Copy to new PO
              </Button>
            </>
          )
        }
      >
        {po.po_no} <PoStatusBadge status={po.status} />
        {receiving && <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">Receiving: scan each box</span>}
      </PageTitle>

      <Card className="mb-3">
        <FieldGroup cols={6}>
          <KV label="Supplier">{po.suppliers?.name}</KV>
          <KV label="PO date">{fmtDate(po.created_at)}</KV>
          <KV label="Expected on">{fmtDate(po.expected_on)}</KV>
          <KV label="Pairs ordered">{ordered}</KV>
          <KV label="Pairs received">
            {received} <span className="text-xs font-normal text-slate-500">({pending} pending)</span>
          </KV>
          <KV label="Order value">{money(value)}</KV>
          {po.notes && (
            <div className="col-span-2 md:col-span-6">
              <KV label="Notes">{po.notes}</KV>
            </div>
          )}
        </FieldGroup>
      </Card>

      {receiving && (
        <div className="mb-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
          <Card className="lg:col-span-2" title="Scan">
            <div className="flex items-baseline gap-3">
              <div className="text-3xl font-semibold tabular-nums">{scannedTotal}</div>
              <div className="text-sm text-slate-500">of {pending} pending pairs scanned this session</div>
            </div>
            <div className="mt-2 min-h-9">{last && <Notice tone={last.ok ? 'ok' : 'warn'}>{last.text}</Notice>}</div>
            <form
              className="mt-2 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (manual.trim()) addScan(manual.trim())
                setManual('')
              }}
            >
              <Input placeholder="No scanner? Type the barcode and press Enter" value={manual} onChange={(e) => setManual(e.target.value)} />
              <Button type="submit" variant="secondary">
                Add
              </Button>
            </form>
          </Card>
          <Card title="Supplier bill (optional)">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Bill number">
                <Input value={bill.no} onChange={(e) => setBill({ ...bill, no: e.target.value })} />
              </Field>
              <Field label="Bill date">
                <Input type="date" value={bill.date} onChange={(e) => setBill({ ...bill, date: e.target.value })} />
              </Field>
              <Field label="Bill amount (₹)">
                <Input type="number" value={bill.amount} onChange={(e) => setBill({ ...bill, amount: e.target.value })} />
              </Field>
            </div>
          </Card>
        </div>
      )}

      {showLabels && !receiving && (
        <div className="mb-3">
          <LabelPanel lines={poLabelLines(po)} poId={po.id} onClose={() => setShowLabels(false)} />
        </div>
      )}

      <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
        <table className="erp">
          <thead>
            <tr>
              <th>Article</th>
              <th>Colour</th>
              <th></th>
              {sizes.map((s) => (
                <th key={s} className="ctr w-14">
                  {s}
                </th>
              ))}
              <th className="num">Total</th>
              <th className="num">Cost</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const rowOrdered = Object.values(r.cells).reduce((n, c) => n + c.ordered, 0)
              const rowReceived = Object.values(r.cells).reduce((n, c) => n + c.received, 0)
              const rowScanned = Object.values(r.cells).reduce((n, c) => n + c.scanned, 0)
              const span = receiving ? 3 : 2
              return (
                <RowGroup key={r.key}>
                  <tr className={r.onPo ? '' : 'bg-red-50'}>
                    <td rowSpan={span} className="align-top">
                      <span className="font-semibold">{r.article_no}</span> <span className="text-slate-600">{r.article_name}</span>
                      {!r.onPo && <div className="text-xs font-semibold text-red-700">not on PO</div>}
                    </td>
                    <td rowSpan={span} className="align-top font-medium">
                      {r.colour}
                    </td>
                    <td className="text-xs text-slate-500">Ordered</td>
                    {sizes.map((s) => (
                      <td key={s} className="ctr tabular-nums">
                        {r.cells[s] ? r.cells[s].ordered || <span className="text-slate-300">·</span> : <span className="text-slate-300">—</span>}
                      </td>
                    ))}
                    <td className="num font-medium">{rowOrdered}</td>
                    <td rowSpan={span} className="num align-top">
                      {money(r.unit_cost)}
                    </td>
                  </tr>
                  <tr className={r.onPo ? '' : 'bg-red-50'}>
                    <td className="text-xs text-slate-500">Received</td>
                    {sizes.map((s) => {
                      const c = r.cells[s]
                      if (!c) return <td key={s} />
                      const tone = c.received === 0 ? 'text-slate-400' : c.received < c.ordered ? 'text-amber-700' : c.received > c.ordered ? 'text-red-700' : 'text-green-700'
                      return (
                        <td key={s} className={`ctr font-medium tabular-nums ${tone}`}>
                          {c.received}
                        </td>
                      )
                    })}
                    <td className="num font-medium">{rowReceived}</td>
                  </tr>
                  {receiving && (
                    <tr className="bg-blue-50/60">
                      <td className="text-xs font-semibold text-blue-800">Scanning</td>
                      {sizes.map((s) => {
                        const c = r.cells[s]
                        if (!c) return <td key={s} />
                        const remaining = Math.max(0, c.ordered - c.received)
                        const tone = c.scanned === 0 ? '' : c.scanned < remaining ? 'border-amber-400 bg-amber-50' : c.scanned > remaining ? 'border-red-400 bg-red-50' : 'border-green-500 bg-green-50'
                        return (
                          <td key={s} className="ctr p-1">
                            <input
                              type="number"
                              min={0}
                              value={c.scanned}
                              onChange={(e) => setScanned({ ...scanned, [c.sku_id]: Math.max(0, Number(e.target.value) || 0) })}
                              onFocus={(e) => e.target.select()}
                              className={`h-7 w-12 rounded border border-slate-300 text-center text-sm font-semibold tabular-nums ${tone}`}
                              title={`${remaining} pending`}
                            />
                          </td>
                        )
                      })}
                      <td className="num font-semibold text-blue-800">{rowScanned}</td>
                    </tr>
                  )}
                </RowGroup>
              )
            })}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 font-semibold">
              <td colSpan={3}>Total pairs</td>
              <td colSpan={sizes.length}></td>
              <td className="num">
                {ordered} ordered · {received} received{receiving ? ` · ${scannedTotal} scanning` : ''}
              </td>
              <td className="num">{money(value)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {receiving && (
        <div className="mt-3 space-y-2">
          {short.length > 0 && <Notice tone="warn">{short.length} size(s) still short of the ordered quantity. They stay open on the PO unless you close it.</Notice>}
          {excess.length > 0 && <Notice tone="error">{excess.length} size(s) scanned more than ordered, or not on this PO. They will still be received into stock.</Notice>}
          {error && <Notice tone="error">{error}</Notice>}
        </div>
      )}

      {po.label_print_runs.length > 0 && (
        <div className="mt-3 text-xs text-slate-500">
          Label print runs: {po.label_print_runs.map((r) => `${r.sticker_count} stickers on ${new Date(r.created_at).toLocaleString('en-IN')}`).join(' · ')}
        </div>
      )}
    </div>
  )
}

function RowGroup({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
