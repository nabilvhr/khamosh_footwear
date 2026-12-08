import { clsx } from 'clsx'
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'

// Every control is at least 56 px tall so it works on a touch screen.

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'

export function Button({
  variant = 'primary',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      className={clsx(
        'min-h-14 rounded-xl px-5 font-semibold transition disabled:cursor-not-allowed disabled:opacity-40',
        variant === 'primary' && 'bg-emerald-700 text-white hover:bg-emerald-800',
        variant === 'secondary' && 'border-2 border-stone-300 bg-white text-stone-900 hover:bg-stone-100',
        variant === 'danger' && 'bg-red-700 text-white hover:bg-red-800',
        variant === 'ghost' && 'text-stone-700 hover:bg-stone-200',
        className,
      )}
    />
  )
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={clsx(
        'min-h-14 w-full rounded-xl border-2 border-stone-300 bg-white px-4 outline-none focus:border-emerald-600',
        className,
      )}
    />
  )
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={clsx(
        'min-h-14 w-full rounded-xl border-2 border-stone-300 bg-white px-4 outline-none focus:border-emerald-600',
        className,
      )}
    >
      {children}
    </select>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-base font-medium text-stone-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm text-stone-500">{hint}</span>}
    </label>
  )
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx('rounded-2xl border border-stone-200 bg-white p-5 shadow-sm', className)}>{children}</div>
}

export function PageTitle({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-bold">{children}</h1>
      {actions && <div className="flex gap-3">{actions}</div>}
    </div>
  )
}

export function Badge({ children, tone = 'stone' }: { children: ReactNode; tone?: 'stone' | 'green' | 'amber' | 'red' | 'blue' }) {
  const tones = {
    stone: 'bg-stone-200 text-stone-800',
    green: 'bg-emerald-100 text-emerald-800',
    amber: 'bg-amber-100 text-amber-800',
    red: 'bg-red-100 text-red-800',
    blue: 'bg-sky-100 text-sky-800',
  }
  return <span className={clsx('inline-block rounded-full px-3 py-1 text-sm font-semibold', tones[tone])}>{children}</span>
}

export function Notice({ tone, children }: { tone: 'ok' | 'warn' | 'error'; children: ReactNode }) {
  return (
    <div
      role="alert"
      className={clsx(
        'rounded-xl border-2 p-4 text-lg font-medium',
        tone === 'ok' && 'border-emerald-300 bg-emerald-50 text-emerald-900',
        tone === 'warn' && 'border-amber-300 bg-amber-50 text-amber-900',
        tone === 'error' && 'border-red-300 bg-red-50 text-red-900',
      )}
    >
      {children}
    </div>
  )
}

export function Spinner() {
  return <div className="p-8 text-center text-stone-500">Loading…</div>
}

export const money = (n: number | null | undefined) =>
  n == null ? '' : '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })
