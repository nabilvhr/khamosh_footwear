import type { Sku } from '../lib/types'

/**
 * Size x colour grid for one article. qty is keyed by sku id.
 * Used by the PO screen, opening stock and transfers.
 */
export function SizeGrid({
  skus,
  sizes,
  qty,
  onChange,
  readOnly,
  extra,
}: {
  skus: Sku[]
  sizes: string[]
  qty: Record<string, number>
  onChange?: (skuId: string, qty: number) => void
  readOnly?: boolean
  /** optional secondary number shown under the input, e.g. stock on hand */
  extra?: Record<string, number>
}) {
  const colours = Array.from(new Set(skus.map((s) => s.colour)))
  const bySize = (c: string, sz: string) => skus.find((s) => s.colour === c && s.size === sz)
  const rowTotal = (c: string) => skus.filter((s) => s.colour === c).reduce((n, s) => n + (qty[s.id] || 0), 0)
  const total = skus.reduce((n, s) => n + (qty[s.id] || 0), 0)

  return (
    <table className="w-full border-collapse text-center">
      <thead>
        <tr className="text-sm text-stone-500">
          <th className="py-1 text-left">Colour</th>
          {sizes.map((sz) => (
            <th key={sz} className="py-1">
              {sz}
            </th>
          ))}
          <th className="py-1">Total</th>
        </tr>
      </thead>
      <tbody>
        {colours.map((c) => (
          <tr key={c} className="border-t border-stone-100">
            <td className="py-1 text-left font-semibold">{c}</td>
            {sizes.map((sz) => {
              const s = bySize(c, sz)
              if (!s) return <td key={sz} className="text-stone-300">—</td>
              return (
                <td key={sz} className="p-1">
                  {readOnly ? (
                    <span className="text-lg font-semibold">{qty[s.id] || 0}</span>
                  ) : (
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={qty[s.id] || ''}
                      onChange={(e) => onChange?.(s.id, Math.max(0, Number(e.target.value) || 0))}
                      onFocus={(e) => e.target.select()}
                      className="h-12 w-16 rounded-lg border-2 border-stone-300 text-center text-lg font-semibold focus:border-emerald-600 focus:outline-none"
                    />
                  )}
                  {extra && <div className="text-xs text-stone-500">{extra[s.id] ?? 0} in stock</div>}
                </td>
              )
            })}
            <td className="font-bold">{rowTotal(c)}</td>
          </tr>
        ))}
        <tr className="border-t-2 border-stone-300">
          <td className="py-2 text-left font-bold">Total pairs</td>
          <td colSpan={sizes.length}></td>
          <td className="text-xl font-bold">{total}</td>
        </tr>
      </tbody>
    </table>
  )
}
