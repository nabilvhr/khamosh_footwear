import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useArticles, useSizeSets, rpc, errMsg } from '../lib/queries'
import { useAuth, hasRole } from '../lib/auth'
import { CATEGORIES, FOOTWEAR_TYPES, type Article, type Sku } from '../lib/types'
import { Button, Card, Field, Input, Notice, PageTitle, Select, Spinner, money, Badge } from '../components/ui'
import { Barcode } from '../components/Barcode'

type Draft = Omit<Article, 'id' | 'active' | 'photo_url'> & { colours_text: string }

const emptyDraft = (sizeSetId: string): Draft => ({
  article_no: '',
  name: '',
  brand: '',
  category: 'men',
  footwear_type: 'casual',
  hsn_code: '640399',
  mrp: 0,
  cost_price: null,
  size_set_id: sizeSetId,
  colours: [],
  colours_text: '',
})

export function ArticlesPage() {
  const { profile } = useAuth()
  const canEdit = hasRole(profile, 'owner', 'store_manager')
  const [search, setSearch] = useState('')
  const { data, isLoading } = useArticles(search)
  const { data: sizeSets } = useSizeSets()
  const qc = useQueryClient()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [editId, setEditId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)

  const startNew = () => {
    setEditId(null)
    setDraft(emptyDraft(sizeSets?.[0]?.id ?? ''))
  }
  const startEdit = (a: Article) => {
    setEditId(a.id)
    setDraft({ ...a, colours_text: a.colours.join(', ') })
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!draft) return
    setError(null)
    const colours = draft.colours_text
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean)
    if (colours.length === 0) return setError('Enter at least one colour')
    const row = {
      article_no: draft.article_no.trim(),
      name: draft.name.trim(),
      brand: draft.brand?.trim() || null,
      category: draft.category,
      footwear_type: draft.footwear_type,
      hsn_code: draft.hsn_code.trim(),
      mrp: Number(draft.mrp),
      cost_price: draft.cost_price === null || draft.cost_price === undefined || String(draft.cost_price) === '' ? null : Number(draft.cost_price),
      size_set_id: draft.size_set_id,
      colours,
    }
    try {
      let id = editId
      if (id) {
        const { error } = await supabase.from('articles').update(row).eq('id', id)
        if (error) throw error
      } else {
        const { data, error } = await supabase.from('articles').insert(row).select('id').single()
        if (error) throw error
        id = data.id
      }
      await rpc('generate_skus', { p_article_id: id })
      setDraft(null)
      setEditId(null)
      qc.invalidateQueries({ queryKey: ['articles'] })
      qc.invalidateQueries({ queryKey: ['skus', id] })
    } catch (err) {
      setError(errMsg(err))
    }
  }

  return (
    <div>
      <PageTitle crumbs={[{ label: 'Inventory' }, { label: 'Articles' }]} actions={canEdit && <Button onClick={startNew}>+ New article</Button>}>Articles</PageTitle>

      {draft && (
        <Card className="mb-6">
          <form onSubmit={save} className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Field label="Article number">
              <Input value={draft.article_no} onChange={(e) => setDraft({ ...draft, article_no: e.target.value })} required autoFocus />
            </Field>
            <Field label="Name">
              <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required />
            </Field>
            <Field label="Brand">
              <Input value={draft.brand || ''} onChange={(e) => setDraft({ ...draft, brand: e.target.value })} />
            </Field>
            <Field label="Category">
              <Select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Footwear type">
              <Select value={draft.footwear_type} onChange={(e) => setDraft({ ...draft, footwear_type: e.target.value })}>
                {FOOTWEAR_TYPES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="HSN code" hint="6 digits, chapter 64 (e.g. 640399 leather, 640299 rubber/plastic)">
              <Input value={draft.hsn_code} onChange={(e) => setDraft({ ...draft, hsn_code: e.target.value })} pattern="64[0-9]{4}" required />
            </Field>
            <Field label="MRP (₹)">
              <Input type="number" min={1} step="0.01" value={draft.mrp || ''} onChange={(e) => setDraft({ ...draft, mrp: Number(e.target.value) })} required />
            </Field>
            <Field label="Cost price (₹)">
              <Input
                type="number"
                min={0}
                step="0.01"
                value={draft.cost_price ?? ''}
                onChange={(e) => setDraft({ ...draft, cost_price: e.target.value === '' ? null : Number(e.target.value) })}
              />
            </Field>
            <Field label="Size set">
              <Select value={draft.size_set_id} onChange={(e) => setDraft({ ...draft, size_set_id: e.target.value })} required>
                {sizeSets?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.sizes.join(', ')})
                  </option>
                ))}
              </Select>
            </Field>
            <div className="md:col-span-3">
              <Field label="Colours" hint="Comma separated, e.g. Black, Brown, Tan. One barcode is created per colour and size.">
                <Input value={draft.colours_text} onChange={(e) => setDraft({ ...draft, colours_text: e.target.value })} required />
              </Field>
            </div>
            {error && (
              <div className="md:col-span-3">
                <Notice tone="error">{error}</Notice>
              </div>
            )}
            <div className="flex gap-3 md:col-span-3">
              <Button type="submit">{editId ? 'Save changes' : 'Create article and barcodes'}</Button>
              <Button type="button" variant="secondary" onClick={() => setDraft(null)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Input placeholder="Search article number, name or brand" value={search} onChange={(e) => setSearch(e.target.value)} className="mb-4 max-w-lg" />

      {isLoading ? (
        <Spinner />
      ) : (
        <div className="space-y-3">
          {data?.map((a) => (
            <Card key={a.id}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-base font-bold">
                    {a.article_no} <span className="font-normal">{a.name}</span>
                  </div>
                  <div className="text-slate-600">
                    {a.brand} · {a.category} · {a.footwear_type} · HSN {a.hsn_code} · MRP {money(a.mrp)}
                    {a.cost_price != null && hasRole(profile, 'owner', 'store_manager', 'warehouse') && <> · Cost {money(a.cost_price)}</>}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {a.colours.map((c) => (
                      <Badge key={c}>{c}</Badge>
                    ))}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => setOpenId(openId === a.id ? null : a.id)}>
                    {openId === a.id ? 'Hide barcodes' : 'Barcodes'}
                  </Button>
                  {canEdit && (
                    <Button variant="ghost" onClick={() => startEdit(a)}>
                      Edit
                    </Button>
                  )}
                </div>
              </div>
              {openId === a.id && <SkuList articleId={a.id} />}
            </Card>
          ))}
          {data?.length === 0 && <div className="py-8 text-center text-slate-500">No articles yet.</div>}
        </div>
      )}
    </div>
  )
}

function SkuList({ articleId }: { articleId: string }) {
  const { data } = useQuery({
    queryKey: ['skus', articleId],
    queryFn: async () => {
      const { data, error } = await supabase.from('skus').select('*').eq('article_id', articleId).order('colour').order('size')
      if (error) throw error
      return data as Sku[]
    },
  })
  if (!data) return <Spinner />
  return (
    <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
      {data.map((s) => (
        <div key={s.id} className="rounded border border-slate-200 p-2 text-center">
          <div className="text-sm font-semibold">
            {s.colour} · {s.size}
          </div>
          <Barcode value={s.barcode} height={8} scale={1} />
        </div>
      ))}
    </div>
  )
}
