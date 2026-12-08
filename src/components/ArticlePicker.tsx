import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { Article, SizeSet, Sku } from '../lib/types'
import { Input } from './ui'

export interface PickedArticle {
  article: Article
  sizeSet: SizeSet
  skus: Sku[]
}

export async function loadArticle(articleId: string): Promise<PickedArticle> {
  const [{ data: article, error: e1 }, { data: skus, error: e2 }] = await Promise.all([
    supabase.from('articles').select('*, size_sets(*)').eq('id', articleId).single(),
    supabase.from('skus').select('*').eq('article_id', articleId).eq('active', true),
  ])
  if (e1) throw e1
  if (e2) throw e2
  const { size_sets, ...rest } = article as Article & { size_sets: SizeSet }
  return { article: rest, sizeSet: size_sets, skus: skus as Sku[] }
}

/** Search box that lists matching articles; calls onPick with the article, its size set and SKUs. */
export function ArticlePicker({ onPick, excludeIds = [] }: { onPick: (p: PickedArticle) => void; excludeIds?: string[] }) {
  const [q, setQ] = useState('')
  const { data } = useQuery({
    queryKey: ['article-search', q],
    enabled: q.length >= 1,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('articles')
        .select('id, article_no, name, brand, mrp')
        .eq('active', true)
        .or(`article_no.ilike.%${q}%,name.ilike.%${q}%,brand.ilike.%${q}%`)
        .order('article_no')
        .limit(12)
      if (error) throw error
      return data as Pick<Article, 'id' | 'article_no' | 'name' | 'brand' | 'mrp'>[]
    },
  })

  return (
    <div className="relative">
      <Input placeholder="Type an article number or name to add it" value={q} onChange={(e) => setQ(e.target.value)} />
      {q && data && data.length > 0 && (
        <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-stone-200 bg-white shadow-lg">
          {data
            .filter((a) => !excludeIds.includes(a.id))
            .map((a) => (
              <button
                key={a.id}
                type="button"
                className="block w-full border-b border-stone-100 px-4 py-3 text-left hover:bg-emerald-50"
                onClick={async () => {
                  onPick(await loadArticle(a.id))
                  setQ('')
                }}
              >
                <span className="font-semibold">{a.article_no}</span> {a.name} <span className="text-stone-500">{a.brand}</span>
              </button>
            ))}
        </div>
      )}
    </div>
  )
}
