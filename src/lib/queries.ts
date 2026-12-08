import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { Article, Location, SizeSet, SkuLookup, Supplier } from './types'

export function useLocations() {
  return useQuery({
    queryKey: ['locations'],
    queryFn: async () => {
      const { data, error } = await supabase.from('locations').select('*').eq('active', true).order('kind').order('name')
      if (error) throw error
      return data as Location[]
    },
  })
}

export function useSuppliers() {
  return useQuery({
    queryKey: ['suppliers'],
    queryFn: async () => {
      const { data, error } = await supabase.from('suppliers').select('*').order('name')
      if (error) throw error
      return data as Supplier[]
    },
  })
}

export function useSizeSets() {
  return useQuery({
    queryKey: ['size_sets'],
    queryFn: async () => {
      const { data, error } = await supabase.from('size_sets').select('*').order('name')
      if (error) throw error
      return data as SizeSet[]
    },
  })
}

export function useArticles(search = '') {
  return useQuery({
    queryKey: ['articles', search],
    queryFn: async () => {
      let q = supabase.from('articles').select('*').order('article_no')
      if (search) q = q.or(`article_no.ilike.%${search}%,name.ilike.%${search}%,brand.ilike.%${search}%`)
      const { data, error } = await q.limit(200)
      if (error) throw error
      return data as Article[]
    },
  })
}

export async function lookupBarcode(barcode: string): Promise<SkuLookup | null> {
  const { data, error } = await supabase.from('v_sku_lookup').select('*').eq('barcode', barcode).maybeSingle()
  if (error) throw error
  return data as SkuLookup | null
}

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

export function errMsg(e: unknown) {
  return e instanceof Error ? e.message : String(e)
}
