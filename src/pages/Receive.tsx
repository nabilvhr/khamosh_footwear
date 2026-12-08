import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useLocations, lookupBarcode, rpc, errMsg } from '../lib/queries'
import { useScanner, beep } from '../components/useScanner'
import type { PurchaseOrder, SkuLookup } from '../lib/types'
import { Button, Card, Field, Input, Notice, PageTitle, Spinner } from '../components/ui'
import { usePo } from './PurchaseOrderDetail'

/** Pick an open PO, then scan boxes in. */
export function ReceivePage() {
  const { poId } = useParams()
  if (!poId) return <PickPo />
  return <ReceiveAgainstPo poId={poId} />
}

function PickPo() {
  const { data, isLoading } = useQuery({
    queryKey: ['purchase_orders', 'open'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('purchase_orders')
        .select('*, suppliers(name)')
        .in('status', ['open', 'partly_received'])
        .order('created_at', { ascending: false })
      if (error) throw error
      return data as PurchaseOrder[]
    },
  })
  return (
    <div>
      <PageTitle>Receive goods: pick the PO</PageTitle>
      {isLoading ? (
        <Spinner />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {data?.map((po) => (
            <Link key={po.id} to={`/receive/${po.id}`}>
              <Card className="hover:border-emerald-500">
                <div className="font-mono text-xl font-bold">{po.po_no}</div>
                <div className="text-lg">{po.suppliers?.name}</div>
                <div className="text-sm text-stone-500">
                  {new Date(po.created_at).toLocaleDateString('en-IN')} · {po.status === 'partly_received' ? 'partly received' : 'open'}
                </div>
              </Card>
            </Link>
          ))}
          {data?.length === 0 && <div className="text-stone-500">No open purchase orders.</div>}
        </div>
      )}
    </div>
  )
}

interface ScanLine {
  sku: SkuLookup
  expected: number
  scanned: number
  onPo: boolean
}

function ReceiveAgainstPo({ poId }: { poId: string }) {
  const nav = useNavigate()
  const qc = useQueryClient()
  const { data: po, isLoading } = usePo(poId)
  const { data: locations } = useLocations()
  const warehouse = locations?.find((l) => l.kind === 'warehouse')
  const [lines, setLines] = useState<Record<string, ScanLine>>({})
  const [last, setLast] = useState<{ ok: boolean; text: string } | null>(null)
  const [bill, setBill] = useState({ no: '', date: '', amount: '' })
  const [manual, setManual] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Seed expected quantities from the PO (remaining = ordered - already received)
  useEffect(() => {
    if (!po) return
    const m: Record<string, ScanLine> = {}
    for (const l of po.purchase_order_lines) {
      if (!l.skus) continue
      m[l.sku_id] = {
        sku: {
          sku_id: l.sku_id,
          barcode: l.skus.barcode,
          colour: l.skus.colour,
          size: l.skus.size,
          mrp: l.skus.mrp,
          article_id: l.skus.article_id,
          article_no: l.skus.articles.article_no,
          article_name: l.skus.articles.name,
          brand: l.skus.articles.brand,
          hsn_code: '',
          photo_url: null,
        },
        expected: Math.max(0, l.qty_ordered - l.qty_received),
        scanned: 0,
        onPo: true,
      }
    }
    setLines(m)
  }, [po])

  const addScan = async (code: string) => {
    const existing = Object.values(lines).find((l) => l.sku.barcode === code)
    if (existing) {
      setLines({ ...lines, [existing.sku.sku_id]: { ...existing, scanned: existing.scanned + 1 } })
      const over = existing.scanned + 1 > existing.expected
      beep(!over)
      setLast({ ok: !over, text: `${existing.sku.article_no} ${existing.sku.colour} size ${existing.sku.size}: ${existing.scanned + 1} of ${existing.expected}${over ? ' (more than ordered)' : ''}` })
      return
    }
    const sku = await lookupBarcode(code)
    if (!sku) {
      beep(false)
      setLast({ ok: false, text: `Barcode ${code} is not in the system` })
      return
    }
    beep(false)
    setLines({ ...lines, [sku.sku_id]: { sku, expected: 0, scanned: 1, onPo: false } })
    setLast({ ok: false, text: `${sku.article_no} ${sku.colour} size ${sku.size} is NOT on this PO (recorded as extra)` })
  }

  useScanner(addScan, !busy)

  const setScanned = (id: string, n: number) => setLines({ ...lines, [id]: { ...lines[id], scanned: Math.max(0, n) } })

  const totals = Object.values(lines).reduce(
    (t, l) => ({ expected: t.expected + l.expected, scanned: t.scanned + l.scanned }),
    { expected: 0, scanned: 0 },
  )
  const short = Object.values(lines).filter((l) => l.scanned < l.expected)
  const excess = Object.values(lines).filter((l) => l.scanned > l.expected)

  const confirm = async (closePo: boolean) => {
    if (!warehouse) return setError('No warehouse location found')
    const recv = Object.values(lines).filter((l) => l.scanned > 0).map((l) => ({ sku_id: l.sku.sku_id, qty: l.scanned }))
    if (recv.length === 0) return setError('Nothing scanned yet')
    setBusy(true)
    setError(null)
    try {
      const grnId = await rpc<string>('create_grn', {
        p_po_id: poId,
        p_location_id: warehouse.id,
        p_lines: recv,
        p_bill_no: bill.no || null,
        p_bill_date: bill.date || null,
        p_bill_amount: bill.amount ? Number(bill.amount) : null,
      })
      await rpc('confirm_grn', { p_grn_id: grnId, p_close_po: closePo })
      qc.invalidateQueries({ queryKey: ['purchase_order', poId] })
      qc.invalidateQueries({ queryKey: ['purchase_orders'] })
      qc.invalidateQueries({ queryKey: ['stock'] })
      nav(`/purchase-orders/${poId}`)
    } catch (e) {
      setError(errMsg(e))
      setBusy(false)
    }
  }

  if (isLoading || !po) return <Spinner />

  return (
    <div>
      <PageTitle>
        Receiving {po.po_no} <span className="text-xl font-normal text-stone-500">{po.suppliers?.name}</span>
      </PageTitle>

      <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="text-sm text-stone-500">Stick the label on each box and scan it</div>
          <div className="my-2 text-5xl font-bold">
            {totals.scanned} <span className="text-2xl font-normal text-stone-500">of {totals.expected} pairs</span>
          </div>
          {last && (
            <Notice tone={last.ok ? 'ok' : 'warn'}>
              {last.text}
            </Notice>
          )}
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (manual) addScan(manual.trim())
              setManual('')
            }}
          >
            <Input placeholder="No scanner? Type the barcode here" value={manual} onChange={(e) => setManual(e.target.value)} />
            <Button type="submit" variant="secondary">
              Add
            </Button>
          </form>
        </Card>
        <Card>
          <div className="mb-2 font-semibold">Supplier bill (optional)</div>
          <div className="space-y-2">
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

      <Card>
        <table className="w-full text-left">
          <thead className="text-sm text-stone-500">
            <tr>
              <th className="py-2">Article</th>
              <th>Colour</th>
              <th>Size</th>
              <th className="text-right">Expected</th>
              <th className="text-right">Scanned</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {Object.values(lines).map((l) => {
              const tone = !l.onPo ? 'bg-red-50' : l.scanned === l.expected ? 'bg-emerald-50' : l.scanned > l.expected ? 'bg-red-50' : ''
              return (
                <tr key={l.sku.sku_id} className={`border-t border-stone-100 ${tone}`}>
                  <td className="py-2">
                    <span className="font-semibold">{l.sku.article_no}</span> {l.sku.article_name}
                    {!l.onPo && <span className="ml-2 text-sm font-semibold text-red-700">not on PO</span>}
                  </td>
                  <td>{l.sku.colour}</td>
                  <td>{l.sku.size}</td>
                  <td className="text-right">{l.expected}</td>
                  <td className="text-right text-xl font-bold">{l.scanned}</td>
                  <td className="text-right">
                    <input
                      type="number"
                      min={0}
                      value={l.scanned}
                      onChange={(e) => setScanned(l.sku.sku_id, Number(e.target.value) || 0)}
                      onFocus={(e) => e.target.select()}
                      className="h-11 w-20 rounded-lg border-2 border-stone-300 text-center"
                      title="Type the quantity instead of scanning"
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Card>

      <div className="mt-4 space-y-2">
        {short.length > 0 && (
          <Notice tone="warn">
            Short: {short.map((l) => `${l.sku.article_no} ${l.sku.colour}/${l.sku.size} (${l.expected - l.scanned} missing)`).join(', ')}. These stay open on the PO.
          </Notice>
        )}
        {excess.length > 0 && (
          <Notice tone="error">
            Excess or not on PO: {excess.map((l) => `${l.sku.article_no} ${l.sku.colour}/${l.sku.size} (+${l.scanned - l.expected})`).join(', ')}
          </Notice>
        )}
        {error && <Notice tone="error">{error}</Notice>}
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        <Button onClick={() => confirm(false)} disabled={busy || totals.scanned === 0}>
          Confirm: {totals.scanned} pairs into {warehouse?.name ?? 'warehouse'}
        </Button>
        {short.length > 0 && (
          <Button variant="secondary" onClick={() => confirm(true)} disabled={busy || totals.scanned === 0}>
            Confirm and close PO (short supply accepted)
          </Button>
        )}
        <Button variant="ghost" onClick={() => nav(`/purchase-orders/${poId}`)}>
          Cancel
        </Button>
      </div>
    </div>
  )
}
