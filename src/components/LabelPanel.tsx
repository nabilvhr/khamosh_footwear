import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import bwipjs from 'bwip-js/browser'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { errMsg } from '../lib/queries'
import { buildTspl, printViaBrowser, printViaQz, type LabelItem } from '../lib/labels'
import { Button, Notice, Table } from './ui'

export interface LabelLine {
  key: string
  sku_id: string
  barcode: string
  article_no: string
  article_name: string
  colour: string
  size: string
  mrp: number
  /** default sticker count */
  qty: number
}

/** Sticker list with editable counts and a Print button. Logs every run to label_print_runs. */
export function LabelPanel({ lines, poId, onClose, title = 'Print labels: one sticker per pair' }: { lines: LabelLine[]; poId?: string; onClose?: () => void; title?: string }) {
  const { profile } = useAuth()
  const qc = useQueryClient()
  const initial = useMemo(() => Object.fromEntries(lines.map((l) => [l.key, l.qty])), [lines])
  const [qty, setQty] = useState<Record<string, number>>(initial)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const total = lines.reduce((n, l) => n + (qty[l.key] ?? l.qty), 0)
  const q = (l: LabelLine) => qty[l.key] ?? l.qty

  const items = (): LabelItem[] =>
    lines
      .filter((l) => q(l) > 0)
      .map((l) => ({ barcode: l.barcode, article_no: l.article_no, article_name: l.article_name, colour: l.colour, size: l.size, mrp: l.mrp, qty: q(l) }))

  const logRun = async () => {
    await supabase.from('label_print_runs').insert({
      po_id: poId ?? null,
      sticker_count: total,
      lines: lines.filter((l) => q(l) > 0).map((l) => ({ sku_id: l.sku_id, qty: q(l) })),
      printed_by: profile?.id,
    })
    if (poId) qc.invalidateQueries({ queryKey: ['purchase_order', poId] })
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
    <div className="rounded-md border border-blue-300 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2">
        <div className="text-sm font-semibold">{title}</div>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setQty(Object.fromEntries(lines.map((l) => [l.key, 0])))}>
            Clear all
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setQty(initial)}>
            Reset
          </Button>
          {onClose && (
            <Button size="sm" variant="ghost" onClick={onClose}>
              Close
            </Button>
          )}
        </div>
      </div>
      <div className="p-4">
        <Table>
          <thead>
            <tr>
              <th>Article</th>
              <th>Colour</th>
              <th>Size</th>
              <th>Barcode</th>
              <th className="num">MRP</th>
              <th className="num">Stickers</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.key}>
                <td>
                  <span className="font-semibold">{l.article_no}</span> {l.article_name}
                </td>
                <td>{l.colour}</td>
                <td>{l.size}</td>
                <td className="font-mono text-xs">{l.barcode}</td>
                <td className="num">{l.mrp}</td>
                <td className="num">
                  <input
                    type="number"
                    min={0}
                    value={q(l)}
                    onChange={(e) => setQty({ ...qty, [l.key]: Math.max(0, Number(e.target.value) || 0) })}
                    onFocus={(e) => e.target.select()}
                    className="h-7 w-16 rounded border border-slate-300 text-center text-sm"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
        <div className="mt-3 flex items-center gap-3">
          <Button onClick={print} disabled={busy || total === 0}>
            Print {total} stickers
          </Button>
          <span className="text-xs text-slate-500">TSC TE244, 50 × 25 mm. Through QZ Tray if installed, else the browser print dialog.</span>
        </div>
        {msg && (
          <div className="mt-3">
            <Notice tone={msg.tone}>{msg.text}</Notice>
          </div>
        )}
      </div>
    </div>
  )
}
