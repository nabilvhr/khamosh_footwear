import { useEffect, useRef } from 'react'
import bwipjs from 'bwip-js/browser'

/** Renders an EAN-13 (or Code 128 fallback) as SVG. */
export function Barcode({ value, height = 10, scale = 2 }: { value: string; height?: number; scale?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!ref.current) return
    try {
      const svg = bwipjs.toSVG({
        bcid: /^\d{13}$/.test(value) ? 'ean13' : 'code128',
        text: value,
        scale,
        height,
        includetext: true,
        textxalign: 'center',
      })
      ref.current.innerHTML = svg
    } catch {
      ref.current.textContent = value
    }
  }, [value, height, scale])
  return <div ref={ref} className="inline-block" />
}
