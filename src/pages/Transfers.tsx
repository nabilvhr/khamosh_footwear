import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth, hasRole } from '../lib/auth'
import { useLocations, lookupBarcode, rpc, errMsg } from '../lib/queries'
import { useScanner, beep } from '../components/useScanner'
import type { SkuLookup, StockTransfer } from '../lib/types'
import { Badge, Button, Card, Field, Input, Notice, PageTitle, Select, Spinner } from '../components/ui'

interface TransferFull extends StockTransfer {
  stock_transfer_lines: { id: string; sku_id: string; qty_sent: number; qty_received: number | null; skus: { barcode: string; colour: string; size: string; articles: { article_no: string; name: string } } }[]
}

export function TransfersPage() {
  const { profile } = useAuth()
  const [mode, setMode] = useState<'list' | 'send' | string>('list')
  const qc = useQueryClient()
  const { data: locations } = useLocations()
  const { data, isLoading } = useQuery({
    queryKey: ['transfers'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stock_transfers')
        .select('*, from_loc:locations!stock_transfers_from_location_id_fkey(name), to_loc:locations!stock_transfers_to_location_id_fkey(name), stock_transfer_lines(*, skus(barcode, colour, size, articles(article_no, name)))')
        .order('created_at', { ascending: false })
        .limit(100)
      if (error) throw error
      return data as TransferFull[]
    },
  })
  const canSend = hasRole(profile, 'owner', 'store_manager', 'warehouse')

  if (mode === 'send') return <SendTransfer onDone={() => { setMode('list'); qc.invalidateQueries({ queryKey: ['transfers'] }) }} />
  const open = data?.find((t) => t.id === mode)
  if (open) return <ReceiveTransfer transfer={open} onDone={() => { setMode('list'); qc.invalidateQueries({ queryKey: ['transfers'] }) }} />

  const tone = (s: StockTransfer['status']) =>
    s === 'received' ? 'green' : s === 'in_transit' ? 'blue' : s === 'discrepancy' ? 'red' : 'stone'

  return (
    <div>
      <PageTitle actions={canSend && <Button onClick={() => setMode('send')}>+ Send stock</Button>}>Transfers</PageTitle>
      {isLoading ? (
        <Spinner />
      ) : (
        <Card>
          <table className="w-full text-left">
            <thead className="text-sm text-stone-500">
              <tr>
                <th className="py-2">Transfer</th>
                <th>From → To</th>
                <th>Pairs</th>
                <th>Status</th>
                <th>Sent</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data?.map((t) => {
                const sent = t.stock_transfer_lines.reduce((n, l) => n + l.qty_sent, 0)
                const canReceive = t.status === 'in_transit' && (hasRole(profile, 'owner', 'store_manager') || profile?.location_id === t.to_location_id)
                return (
                  <tr key={t.id} className="border-t border-stone-100">
                    <td className="py-3 font-mono font-semibold">{t.transfer_no}</td>
                    <td>
                      {t.from_loc?.name} → {t.to_loc?.name}
                    </td>
                    <td>{sent}</td>
                    <td>
                      <Badge tone={tone(t.status)}>{t.status.replace('_', ' ')}</Badge>
                    </td>
                    <td>{t.sent_at ? new Date(t.sent_at).toLocaleString('en-IN') : ''}</td>
                    <td className="text-right">
                      {canReceive && <Button onClick={() => setMode(t.id)}>Receive</Button>}
                      {t.status === 'discrepancy' && (
                        <span className="text-sm text-red-700">
                          {t.stock_transfer_lines.filter((l) => l.qty_sent !== (l.qty_received ?? 0)).map((l) => `${l.skus.articles.article_no} ${l.skus.colour}/${l.skus.size}: sent ${l.qty_sent}, got ${l.qty_received ?? 0}`).join('; ')}
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
              {data?.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-stone-500">
                    No transfers yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}
      <div className="mt-2 text-sm text-stone-500">Locations: {locations?.map((l) => l.name).join(', ')}</div>
    </div>
  )
}

interface ScanLine {
  sku: SkuLookup
  qty: number
}

function ScanList({ lines, onQty }: { lines: Record<string, ScanLine>; onQty: (id: string, n: number) => void }) {
  return (
    <table className="w-full text-left">
      <thead className="text-sm text-stone-500">
        <tr>
          <th className="py-2">Article</th>
          <th>Colour</th>
          <th>Size</th>
          <th className="text-right">Pairs</th>
        </tr>
      </thead>
      <tbody>
        {Object.values(lines).map((l) => (
          <tr key={l.sku.sku_id} className="border-t border-stone-100">
            <td className="py-2">
              <span className="font-semibold">{l.sku.article_no}</span> {l.sku.article_name}
            </td>
            <td>{l.sku.colour}</td>
            <td>{l.sku.size}</td>
            <td className="text-right">
              <input
                type="number"
                min={0}
                value={l.qty}
                onChange={(e) => onQty(l.sku.sku_id, Number(e.target.value) || 0)}
                onFocus={(e) => e.target.select()}
                className="h-11 w-20 rounded-lg border-2 border-stone-300 text-center text-lg font-semibold"
              />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function SendTransfer({ onDone }: { onDone: () => void }) {
  const { profile } = useAuth()
  const { data: locations } = useLocations()
  const warehouse = locations?.find((l) => l.kind === 'warehouse')
  const [from, setFrom] = useState(profile?.location_id ?? '')
  const [to, setTo] = useState('')
  const [lines, setLines] = useState<Record<string, ScanLine>>({})
  const [last, setLast] = useState<string | null>(null)
  const [manual, setManual] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const effectiveFrom = from || warehouse?.id || ''
  const total = Object.values(lines).reduce((n, l) => n + l.qty, 0)

  const add = async (code: string) => {
    const ex = Object.values(lines).find((l) => l.sku.barcode === code)
    if (ex) {
      setLines({ ...lines, [ex.sku.sku_id]: { ...ex, qty: ex.qty + 1 } })
      beep(true)
      setLast(`${ex.sku.article_no} ${ex.sku.colour} size ${ex.sku.size}: ${ex.qty + 1}`)
      return
    }
    const sku = await lookupBarcode(code)
    if (!sku) {
      beep(false)
      setLast(`Barcode ${code} not found`)
      return
    }
    beep(true)
    setLines({ ...lines, [sku.sku_id]: { sku, qty: 1 } })
    setLast(`${sku.article_no} ${sku.colour} size ${sku.size}: 1`)
  }
  useScanner(add, !busy)

  const send = async () => {
    if (!effectiveFrom || !to) return setError('Choose from and to locations')
    if (effectiveFrom === to) return setError('From and to must differ')
    const payload = Object.values(lines).filter((l) => l.qty > 0).map((l) => ({ sku_id: l.sku.sku_id, qty: l.qty }))
    if (payload.length === 0) return setError('Scan at least one box')
    setBusy(true)
    setError(null)
    try {
      await rpc('send_transfer', { p_from: effectiveFrom, p_to: to, p_lines: payload })
      window.print()
      onDone()
    } catch (e) {
      setError(errMsg(e))
      setBusy(false)
    }
  }

  return (
    <div>
      <PageTitle>Send stock</PageTitle>
      <Card className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-3">
        <Field label="From">
          <Select value={effectiveFrom} onChange={(e) => setFrom(e.target.value)}>
            {locations?.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="To">
          <Select value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">Choose…</option>
            {locations
              ?.filter((l) => l.id !== effectiveFrom)
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
          </Select>
        </Field>
        <div>
          <div className="text-sm text-stone-500">Scan each box going out</div>
          <div className="text-4xl font-bold">{total} pairs</div>
          {last && <div className="text-stone-600">{last}</div>}
        </div>
      </Card>
      <Card className="mb-4">
        <form
          className="mb-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (manual) add(manual.trim())
            setManual('')
          }}
        >
          <Input placeholder="No scanner? Type the barcode" value={manual} onChange={(e) => setManual(e.target.value)} />
          <Button type="submit" variant="secondary">
            Add
          </Button>
        </form>
        <ScanList lines={lines} onQty={(id, n) => setLines({ ...lines, [id]: { ...lines[id], qty: n } })} />
      </Card>
      {error && (
        <div className="mb-4">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      <div className="flex gap-3">
        <Button onClick={send} disabled={busy || total === 0}>
          Send {total} pairs and print slip
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

function ReceiveTransfer({ transfer, onDone }: { transfer: TransferFull; onDone: () => void }) {
  const [got, setGot] = useState<Record<string, number>>({})
  const [extra, setExtra] = useState<Record<string, ScanLine>>({})
  const [last, setLast] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const add = async (code: string) => {
    const line = transfer.stock_transfer_lines.find((l) => l.skus.barcode === code)
    if (line) {
      const n = (got[line.sku_id] || 0) + 1
      setGot({ ...got, [line.sku_id]: n })
      beep(n <= line.qty_sent)
      setLast(`${line.skus.articles.article_no} ${line.skus.colour} size ${line.skus.size}: ${n} of ${line.qty_sent}`)
      return
    }
    const sku = await lookupBarcode(code)
    if (!sku) {
      beep(false)
      setLast(`Barcode ${code} not found`)
      return
    }
    beep(false)
    setExtra({ ...extra, [sku.sku_id]: { sku, qty: (extra[sku.sku_id]?.qty || 0) + 1 } })
    setLast(`${sku.article_no} ${sku.colour} size ${sku.size} was NOT on this transfer`)
  }
  useScanner(add, !busy)

  const sent = transfer.stock_transfer_lines.reduce((n, l) => n + l.qty_sent, 0)
  const received = Object.values(got).reduce((a, b) => a + b, 0) + Object.values(extra).reduce((a, b) => a + b.qty, 0)

  const accept = async () => {
    setBusy(true)
    setError(null)
    const lines = [
      ...transfer.stock_transfer_lines.map((l) => ({ sku_id: l.sku_id, qty: got[l.sku_id] || 0 })),
      ...Object.values(extra).map((l) => ({ sku_id: l.sku.sku_id, qty: l.qty })),
    ]
    try {
      await rpc('receive_transfer', { p_transfer_id: transfer.id, p_lines: lines })
      onDone()
    } catch (e) {
      setError(errMsg(e))
      setBusy(false)
    }
  }

  return (
    <div>
      <PageTitle>
        Receive {transfer.transfer_no} <span className="text-xl font-normal text-stone-500">into {transfer.to_loc?.name}</span>
      </PageTitle>
      <Card className="mb-4">
        <div className="text-sm text-stone-500">Scan each box as it arrives</div>
        <div className="text-5xl font-bold">
          {received} <span className="text-2xl font-normal text-stone-500">of {sent} pairs</span>
        </div>
        {last && <div className="mt-1 text-lg">{last}</div>}
      </Card>
      <Card>
        <table className="w-full text-left">
          <thead className="text-sm text-stone-500">
            <tr>
              <th className="py-2">Article</th>
              <th>Colour</th>
              <th>Size</th>
              <th className="text-right">Sent</th>
              <th className="text-right">Received</th>
            </tr>
          </thead>
          <tbody>
            {transfer.stock_transfer_lines.map((l) => {
              const n = got[l.sku_id] || 0
              return (
                <tr key={l.id} className={`border-t border-stone-100 ${n === l.qty_sent ? 'bg-emerald-50' : n > l.qty_sent ? 'bg-red-50' : ''}`}>
                  <td className="py-2">
                    <span className="font-semibold">{l.skus.articles.article_no}</span> {l.skus.articles.name}
                  </td>
                  <td>{l.skus.colour}</td>
                  <td>{l.skus.size}</td>
                  <td className="text-right">{l.qty_sent}</td>
                  <td className="text-right">
                    <input
                      type="number"
                      min={0}
                      value={n}
                      onChange={(e) => setGot({ ...got, [l.sku_id]: Number(e.target.value) || 0 })}
                      onFocus={(e) => e.target.select()}
                      className="h-11 w-20 rounded-lg border-2 border-stone-300 text-center text-lg font-semibold"
                    />
                  </td>
                </tr>
              )
            })}
            {Object.values(extra).map((l) => (
              <tr key={l.sku.sku_id} className="border-t border-stone-100 bg-red-50">
                <td className="py-2">
                  <span className="font-semibold">{l.sku.article_no}</span> {l.sku.article_name} <span className="text-sm text-red-700">not on transfer</span>
                </td>
                <td>{l.sku.colour}</td>
                <td>{l.sku.size}</td>
                <td className="text-right">0</td>
                <td className="text-right text-lg font-semibold">{l.qty}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {error && (
        <div className="mt-4">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      <div className="mt-4 flex gap-3">
        <Button onClick={accept} disabled={busy}>
          Accept {received} pairs {received !== sent && '(differences will be flagged)'}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  )
}
