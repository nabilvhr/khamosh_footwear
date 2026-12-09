import { useEffect, useRef } from 'react'

/**
 * Listens for a keyboard-wedge barcode scanner anywhere on the page.
 * Scanners type the code fast and finish with Enter; humans type slowly.
 * Keys that arrive within 50 ms of each other are collected; Enter fires onScan.
 */
export function useScanner(onScan: (code: string) => void, enabled = true) {
  const buf = useRef('')
  const last = useRef(0)
  const cb = useRef(onScan)
  cb.current = onScan

  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      const now = Date.now()
      if (now - last.current > 80) buf.current = ''
      last.current = now
      if (e.key === 'Enter') {
        const code = buf.current.trim()
        buf.current = ''
        if (code.length >= 6) {
          e.preventDefault()
          // The scanner also typed the digits into whatever input had focus: take them back out
          // (through the native setter + input event so React state follows).
          const el = e.target as HTMLElement | null
          if (el instanceof HTMLInputElement && el.value.endsWith(code)) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
            setter?.call(el, el.value.slice(0, -code.length))
            el.dispatchEvent(new Event('input', { bubbles: true }))
          }
          cb.current(code)
        }
        return
      }
      if (e.key.length === 1) buf.current += e.key
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [enabled])
}

export function beep(ok = true) {
  try {
    const ctx = new AudioContext()
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.frequency.value = ok ? 1200 : 300
    g.gain.value = 0.15
    o.connect(g).connect(ctx.destination)
    o.start()
    o.stop(ctx.currentTime + (ok ? 0.08 : 0.3))
  } catch {
    /* no audio */
  }
}
