/**
 * Label printing for the TSC TE244 (TSPL), 50 x 25 mm labels, 2 across on a 4-inch roll.
 * Primary path: raw TSPL through QZ Tray (https://qz.io) installed on the warehouse PC.
 * Fallback: a print window with one sticker per page, sent through the browser's print dialog.
 */

export interface LabelItem {
  barcode: string
  article_no: string
  article_name: string
  colour: string
  size: string
  mrp: number
  qty: number
}

const LABEL_W_MM = 50
const LABEL_H_MM = 25
const GAP_MM = 3
const ACROSS = 2
const DOTS = 8 // 203 dpi = 8 dots/mm

function esc(s: string) {
  return s.replace(/"/g, "'")
}

/** Builds TSPL for the whole run, two labels across per feed. */
export function buildTspl(items: LabelItem[]): string {
  const labels: LabelItem[] = []
  for (const it of items) for (let i = 0; i < it.qty; i++) labels.push(it)

  const out: string[] = []
  out.push(`SIZE ${LABEL_W_MM * ACROSS + GAP_MM} mm, ${LABEL_H_MM} mm`)
  out.push(`GAP ${GAP_MM} mm, 0 mm`)
  out.push('DIRECTION 1')
  out.push('DENSITY 8')
  out.push('SPEED 4')
  out.push('SET TEAR ON')

  for (let i = 0; i < labels.length; i += ACROSS) {
    out.push('CLS')
    for (let c = 0; c < ACROSS; c++) {
      const l = labels[i + c]
      if (!l) continue
      const x0 = c * (LABEL_W_MM + GAP_MM) * DOTS + 2 * DOTS
      const name = esc(`${l.article_no} ${l.article_name}`).slice(0, 26)
      const line2 = esc(`${l.colour}  Size ${l.size}`).slice(0, 26)
      const mrp = `MRP Rs.${Math.round(l.mrp)}`
      out.push(`TEXT ${x0},${2 * DOTS},"2",0,1,1,"${name}"`)
      out.push(`TEXT ${x0},${6 * DOTS},"2",0,1,1,"${line2}"`)
      out.push(`BARCODE ${x0},${10 * DOTS},"EAN13",${8 * DOTS},1,0,2,2,"${l.barcode.slice(0, 12)}"`)
      out.push(`TEXT ${x0 + 30 * DOTS},${6 * DOTS},"2",0,1,1,"${mrp}"`)
    }
    out.push('PRINT 1,1')
  }
  return out.join('\n') + '\n'
}

interface QZ {
  websocket: { isActive(): boolean; connect(): Promise<void> }
  printers: { getDefault(): Promise<string>; find(name?: string): Promise<string | string[]> }
  configs: { create(printer: string): unknown }
  print(config: unknown, data: unknown[]): Promise<void>
}

declare global {
  interface Window {
    qz?: QZ
  }
}

const PRINTER_KEY = 'khamosh.labelPrinter'
export const getSavedPrinter = () => localStorage.getItem(PRINTER_KEY)
export const savePrinter = (name: string) => localStorage.setItem(PRINTER_KEY, name)

/** Sends TSPL through QZ Tray. Returns false if QZ Tray is not available. */
export async function printViaQz(tspl: string): Promise<boolean> {
  const qz = window.qz
  if (!qz) return false
  if (!qz.websocket.isActive()) await qz.websocket.connect()
  let printer = getSavedPrinter()
  if (!printer) {
    const found = await qz.printers.find()
    const list = Array.isArray(found) ? found : [found]
    printer = list.find((p) => /tsc|te244|label/i.test(p)) ?? list[0]
    if (!printer) return false
    savePrinter(printer)
  }
  await qz.print(qz.configs.create(printer), [{ type: 'raw', format: 'plain', data: tspl }])
  return true
}

/** Fallback: opens a print window, one 50x25 mm sticker per page. */
export function printViaBrowser(items: LabelItem[], svgFor: (barcode: string) => string) {
  const labels: LabelItem[] = []
  for (const it of items) for (let i = 0; i < it.qty; i++) labels.push(it)
  const pages = labels
    .map(
      (l) => `<div class="label">
  <div class="t">${l.article_no} ${l.article_name}</div>
  <div class="t">${l.colour} &nbsp; Size ${l.size} &nbsp; MRP ₹${Math.round(l.mrp)}</div>
  <div class="b">${svgFor(l.barcode)}</div>
</div>`,
    )
    .join('')
  const html = `<!doctype html><html><head><title>Labels</title><style>
  @page { size: ${LABEL_W_MM}mm ${LABEL_H_MM}mm; margin: 0 }
  body { margin: 0; font-family: Arial, sans-serif }
  .label { width: ${LABEL_W_MM}mm; height: ${LABEL_H_MM}mm; padding: 1.5mm; box-sizing: border-box; page-break-after: always; overflow: hidden }
  .t { font-size: 8pt; font-weight: bold; white-space: nowrap; overflow: hidden }
  .b svg { height: 11mm; width: auto }
  </style></head><body>${pages}</body></html>`
  const w = window.open('', '_blank', 'width=600,height=400')
  if (!w) throw new Error('Pop-up blocked')
  w.document.write(html)
  w.document.close()
  w.focus()
  setTimeout(() => w.print(), 300)
}
