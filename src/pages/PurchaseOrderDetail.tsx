import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import bwipjs from 'bwip-js/browser'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { errMsg } from '../lib/queries'
import { buildTspl, printViaBrowser, printViaQz, type LabelItem } from '../lib/labels'
import type { PurchaseOrder, PurchaseOrderLine } from '../lib/types'
import { Button, Card, Notice, PageTitle, Spinner, money } from '../components/ui'
import { PoStatusBadge } from './PurchaseOrders'

interface PoFull extends PurchaseOrder {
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

export function PurchaseOrderDetail() {
  const { id } = useParams()
  const { data: po, isLoading } = usePo(id)
  const [showLabels, setShowLabels] = useState(false)

  if (isLoading || !po) return <Spinner />
  const ordered = po.purchase_order_lines.reduce((n, l) => n + l.qty_ordered, 0)
  const received = po.purchase_order_lines.reduce((n, l) => n + l.qty_received, 0)

  return (
    <div>
      <PageTitle
        actions={
          <>
            <Button onClick={() => setShowLabels(!showLabels)}>Print labels</Button>
            {po.status !== 'closed' && po.status !== 'cancelled' && (
              <Link to={`/receive/${po.id}`}>
                <Button variant="secondary">Receive goods</Button>
              </Link>
            )}
          </>
        }
      >
        {po.po_no} <PoStatusBadge status={po.status} />
      </PageTitle>

      <Card className="mb-4 flex flex-wrap gap-8 text-lg">
        <div>
          <div className="text-sm text-stone-500">Supplier</div>
          <div className="font-semibold">{po.suppliers?.name}</div>
        </div>
        <div>
          <div className="text-sm text-stone-500">Created</div>
          <div className="font-semibold">{new Date(po.created_at).toLocaleDateString('en-IN')}</div>
        </div>
        <div>
          <div className="text-sm text-stone-500">Expected</div>
          <div className="font-semibold">{po.expected_on ? new Date(po.expected_on).toLocaleDateString('en-IN') : '—'}</div>
        </div>
        <div>
          <div className="text-sm text-stone-500">Pairs</div>
          <div className="font-semibold">
            {received} received of {ordered} ordered
          </div>
        </div>
        {po.notes && (
          <div>
            <div className="text-sm text-stone-500">Notes</div>
            <div>{po.notes}</div>
          </div>
        )}
      </Card>

      {showLabels && <LabelPanel po={po} onClose={() => setShowLabels(false)} />}

      <Card>
        <table className="w-full text-left">
          <thead className="text-sm text-stone-500">
            <tr>
              <th className="py-2">Article</th>
              <th>Colour</th>
              <th>Size</th>
              <th>Barcode</th>
              <th className="text-right">Cost</th>
              <th className="text-right">Ordered</th>
              <th className="text-right">Received</th>
            </tr>
          </thead>
          <tbody>
            {po.purchase_order_lines.map((l) => (
              <tr key={l.id} className="border-t border-stone-100">
                <td className="py-2">
                  <span className="font-semibold">{l.skus?.articles.article_no}</span> {l.skus?.articles.name}
                </td>
                <td>{l.skus?.colour}</td>
                <td>{l.skus?.size}</td>
                <td className="font-mono text-sm">{l.skus?.barcode}</td>
                <td className="text-right">{money(l.unit_cost)}</td>
                <td className="text-right">{l.qty_ordered}</td>
                <td className={`text-right font-semibold ${l.qty_received < l.qty_ordered ? 'text-amber-700' : l.qty_received > l.qty_ordered ? 'text-red-700' : 'text-emerald-700'}`}>
                  {l.qty_received}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {po.label_print_runs.length > 0 && (
        <div className="mt-4 text-sm text-stone-500">
          Label print runs:{' '}
          {po.label_print_runs
            .map((r) => `${r.sticker_count} stickers on ${new Date(r.created_at).toLocaleString('en-IN')}`)
            .join(' · ')}
        </div>
      )}
    </div>
  )
}

/** The Print labels panel: every PO line with an editable sticker count. */
function LabelPanel({ po, onClose }: { po: PoFull; onClose: () => void }) {
  const { profile } = useAuth()
  const qc = useQueryClient()
  const initial = useMemo(() => {
    const m: Record<string, number> = {}
    for (const l of po.purchase_order_lines) m[l.id] = l.qty_received > 0 ? l.qty_received : l.qty_ordered
    return m
  }, [po])
  const [qty, setQty] = useState(initial)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const total = Object.values(qty).reduce((a, b) => a + b, 0)

  const items = (): LabelItem[] =>
    po.purchase_order_lines
      .filter((l) => (qty[l.id] || 0) > 0 && l.skus)
      .map((l) => ({
        barcode: l.skus!.barcode,
        article_no: l.skus!.articles.article_no,
        article_name: l.skus!.articles.name,
        colour: l.skus!.colour,
        size: l.skus!.size,
        mrp: l.skus!.mrp,
        qty: qty[l.id],
      }))

  const logRun = async () => {
    await supabase.from('label_print_runs').insert({
      po_id: po.id,
      sticker_count: total,
      lines: po.purchase_order_lines.filter((l) => qty[l.id] > 0).map((l) => ({ sku_id: l.sku_id, qty: qty[l.id] })),
      printed_by: profile?.id,
    })
    qc.invalidateQueries({ queryKey: ['purchase_order', po.id] })
  }

  const print = async () => {
    setBusy(true)
    setMsg(null)
    try {
      const list = items()
      const viaQz = await printViaQz(buildTspl(list))
      if (!viaQz) {
        printViaBrowser(list, (code) => bwipjs.toSVG({ bcid: 'ean13', text: code, scale: 2, height: 10, includetext: true }))
        setMsg({ tone: 'warn', text: `Sent ${total} stickers to the browser print dialog (QZ Tray not found; choose the label printer there).` })
      } else {
        setMsg({ tone: 'ok', text: `Printed ${total} stickers on the label printer.` })
      }
      await logRun()
    } catch (e) {
      setMsg({ tone: 'error', text: errMsg(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="mb-4 border-emerald-300">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-xl font-bold">Print labels: one sticker per pair</div>
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
      </div>
      <table className="w-full text-left">
        <thead className="text-sm text-stone-500">
          <tr>
            <th className="py-1">Article</th>
            <th>Colour</th>
            <th>Size</th>
            <th className="text-right">Stickers</th>
          </tr>
        </thead>
        <tbody>
          {po.purchase_order_lines.map((l) => (
            <tr key={l.id} className="border-t border-stone-100">
              <td className="py-1">
                {l.skus?.articles.article_no} {l.skus?.articles.name}
              </td>
              <td>{l.skus?.colour}</td>
              <td>{l.skus?.size}</td>
              <td className="text-right">
                <input
                  type="number"
                  min={0}
                  value={qty[l.id] ?? 0}
                  onChange={(e) => setQty({ ...qty, [l.id]: Math.max(0, Number(e.target.value) || 0) })}
                  onFocus={(e) => e.target.select()}
                  className="h-12 w-20 rounded-lg border-2 border-stone-300 text-center text-lg font-semibold"
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-4 flex items-center gap-4">
        <Button onClick={print} disabled={busy || total === 0}>
          Print {total} stickers
        </Button>
        <span className="text-stone-500">TSC TE244, 50 × 25 mm. Printed through QZ Tray if installed, else the browser print dialog.</span>
      </div>
      {msg && (
        <div className="mt-3">
          <Notice tone={msg.tone}>{msg.text}</Notice>
        </div>
      )}
    </Card>
  )
}
