import { clsx } from 'clsx'
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'
import { Link } from 'react-router-dom'

// Conventional ERP look: Inter, 14 px base, blue primary, 4-6 px corners, dense bordered tables.

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'
type Size = 'sm' | 'md' | 'lg'

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return (
    <button
      type={props.type ?? 'button'}
      {...props}
      className={clsx(
        'inline-flex items-center justify-center gap-1 whitespace-nowrap rounded border font-medium transition disabled:cursor-not-allowed disabled:opacity-40',
        size === 'sm' && 'h-7 px-2.5 text-xs',
        size === 'md' && 'h-9 px-3.5 text-sm',
        size === 'lg' && 'h-11 px-5 text-base',
        variant === 'primary' && 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800',
        variant === 'secondary' && 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50',
        variant === 'danger' && 'border-red-700 bg-red-700 text-white hover:bg-red-800',
        variant === 'ghost' && 'border-transparent text-slate-700 hover:bg-slate-100',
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
        'h-9 w-full rounded border border-slate-300 bg-white px-2.5 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50',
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
        'h-9 w-full rounded border border-slate-300 bg-white px-2 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50',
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
      <span className="mb-1 block text-xs font-medium text-slate-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  )
}

export function Card({ children, className, title, actions }: { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode }) {
  return (
    <div className={clsx('rounded-md border border-slate-200 bg-white', className)}>
      {(title || actions) && (
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2">
          <div className="text-sm font-semibold text-slate-800">{title}</div>
          {actions && <div className="flex gap-2">{actions}</div>}
        </div>
      )}
      <div className="p-4">{children}</div>
    </div>
  )
}

export interface Crumb {
  label: string
  to?: string
}

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav className="mb-1 flex items-center gap-1 text-xs text-slate-500">
      {items.map((c, i) => (
        <span key={i} className="flex items-center gap-1">
          {i > 0 && <span className="text-slate-300">/</span>}
          {c.to ? (
            <Link to={c.to} className="hover:text-blue-700 hover:underline">
              {c.label}
            </Link>
          ) : (
            <span className="text-slate-700">{c.label}</span>
          )}
        </span>
      ))}
    </nav>
  )
}

/** Page header: breadcrumbs, title (doc no + status chip for documents), actions on the right. */
export function PageTitle({ children, actions, crumbs, subtitle }: { children: ReactNode; actions?: ReactNode; crumbs?: Crumb[]; subtitle?: ReactNode }) {
  return (
    <div className="mb-4">
      {crumbs && <Breadcrumbs items={crumbs} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-3 text-xl font-semibold text-slate-900">{children}</h1>
          {subtitle && <div className="mt-0.5 text-sm text-slate-500">{subtitle}</div>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  )
}

export function Badge({ children, tone = 'stone' }: { children: ReactNode; tone?: 'stone' | 'green' | 'amber' | 'red' | 'blue' }) {
  const tones = {
    stone: 'border-slate-300 bg-slate-100 text-slate-700',
    green: 'border-green-300 bg-green-50 text-green-800',
    amber: 'border-amber-300 bg-amber-50 text-amber-800',
    red: 'border-red-300 bg-red-50 text-red-800',
    blue: 'border-blue-300 bg-blue-50 text-blue-800',
  }
  return <span className={clsx('inline-block rounded border px-2 py-0.5 text-xs font-semibold', tones[tone])}>{children}</span>
}

export function Notice({ tone, children }: { tone: 'ok' | 'warn' | 'error'; children: ReactNode }) {
  return (
    <div
      role="alert"
      className={clsx(
        'rounded border px-3 py-2 text-sm',
        tone === 'ok' && 'border-green-300 bg-green-50 text-green-900',
        tone === 'warn' && 'border-amber-300 bg-amber-50 text-amber-900',
        tone === 'error' && 'border-red-300 bg-red-50 text-red-900',
      )}
    >
      {children}
    </div>
  )
}

export function Spinner() {
  return <div className="p-8 text-center text-sm text-slate-500">Loading…</div>
}

/** Filter bar above a list table. */
export function Toolbar({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2">
      <div className="flex flex-wrap items-end gap-2">{children}</div>
      {right && <div className="flex items-center gap-2 text-sm text-slate-600">{right}</div>}
    </div>
  )
}

/** Status tabs for list pages (All / Open / Closed …). */
export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[] }) {
  return (
    <div className="mb-3 flex gap-1 border-b border-slate-200">
      {items.map((t) => (
        <button
          key={t.value}
          type="button"
          onClick={() => onChange(t.value)}
          className={clsx(
            '-mb-px border-b-2 px-3 py-2 text-sm font-medium',
            value === t.value ? 'border-blue-700 text-blue-700' : 'border-transparent text-slate-600 hover:text-slate-900',
          )}
        >
          {t.label}
          {t.count != null && <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

/** Dense bordered ERP table. Use className "num" on numeric cells. */
export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={clsx('overflow-x-auto rounded-md border border-slate-200 bg-white', className)}>
      <table className="erp">{children}</table>
    </div>
  )
}

export function EmptyRow({ cols, children }: { cols: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={cols} className="py-8 text-center text-slate-500">
        {children}
      </td>
    </tr>
  )
}

/** Label/value pair used in document header field groups. All fields align on a grid. */
export function KV({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="truncate text-sm font-medium text-slate-900">{children ?? '—'}</div>
    </div>
  )
}

export function FieldGroup({ children, cols = 4 }: { children: ReactNode; cols?: 3 | 4 | 5 | 6 }) {
  const c = { 3: 'md:grid-cols-3', 4: 'md:grid-cols-4', 5: 'md:grid-cols-5', 6: 'md:grid-cols-6' }[cols]
  return <div className={clsx('grid grid-cols-2 gap-x-6 gap-y-3', c)}>{children}</div>
}

export const money = (n: number | null | undefined) =>
  n == null ? '' : '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })

export const fmtDate = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—')
