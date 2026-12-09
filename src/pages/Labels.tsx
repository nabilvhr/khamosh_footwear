import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { PurchaseOrder } from '../lib/types'
import { ArticlePicker, type PickedArticle } from '../components/ArticlePicker'
import { LabelPanel, type LabelLine } from '../components/LabelPanel'
import { Button, Card, Field, PageTitle, Select, Spinner, Tabs, fmtDate } from '../components/ui'
import { usePo, poLabelLines } from './PurchaseOrderDetail'

type Mode = 'po' | 'article'

/** Standalone label screen: reprint stickers for a PO, or print for any article (damaged or missing labels). */
export function LabelsPage() {
  const [mode, setMode] = useState<Mode>('po')
  const [poId, setPoId] = useState('')
  const [picked, setPicked] = useState<PickedArticle | null>(null)
  const { data: pos, isLoading } = useQuery({
    queryKey: ['purchase_orders', 'for-labels'],
    queryFn: async () => {
      const { data, error } = await supabase.from('purchase_orders').select('*, suppliers(name)').neq('status', 'cancelled').order('created_at', { ascending: false }).limit(200)
      if (error) throw error
      return data as PurchaseOrder[]
    },
  })
  const { data: po } = usePo(poId || undefined)

  const articleLines: LabelLine[] = picked
    ? picked.skus
        .slice()
        .sort((a, b) => a.colour.localeCompare(b.colour) || Number(a.size) - Number(b.size))
        .map((s) => ({ key: s.id, sku_id: s.id, barcode: s.barcode, article_no: picked.article.article_no, article_name: picked.article.name, colour: s.colour, size: s.size, mrp: s.mrp, qty: 0 }))
    : []

  return (
    <div>
      <PageTitle crumbs={[{ label: 'Purchase' }, { label: 'Labels' }]}>Labels</PageTitle>
      <Tabs
        value={mode}
        onChange={setMode}
        items={[
          { value: 'po', label: 'From a purchase order' },
          { value: 'article', label: 'For an article' },
        ]}
      />
      {mode === 'po' && (
        <>
          <Card className="mb-3">
            {isLoading ? (
              <Spinner />
            ) : (
              <Field label="Purchase order">
                <Select className="max-w-lg" value={poId} onChange={(e) => setPoId(e.target.value)}>
                  <option value="">Choose a PO…</option>
                  {pos?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.po_no} · {p.suppliers?.name} · {fmtDate(p.created_at)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </Card>
          {po && <LabelPanel key={po.id} lines={poLabelLines(po)} poId={po.id} title={`Stickers for ${po.po_no}`} />}
        </>
      )}
      {mode === 'article' && (
        <>
          <Card className="mb-3">
            <Field label="Article" hint="Type the article number or name. Enter the sticker count per size below.">
              {picked ? (
                <div className="flex items-center gap-3">
                  <span className="font-semibold">{picked.article.article_no}</span> {picked.article.name}
                  <Button size="sm" variant="secondary" onClick={() => setPicked(null)}>
                    Change
                  </Button>
                </div>
              ) : (
                <ArticlePicker onPick={setPicked} />
              )}
            </Field>
          </Card>
          {picked && <LabelPanel key={picked.article.id} lines={articleLines} title={`Stickers for ${picked.article.article_no}`} />}
        </>
      )}
    </div>
  )
}
