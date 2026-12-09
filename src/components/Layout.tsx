import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { clsx } from 'clsx'
import { useAuth, hasRole } from '../lib/auth'
import { ROLE_LABEL } from '../lib/types'
import { lookupBarcode } from '../lib/queries'

interface NavItem {
  to: string
  label: string
  show: boolean
}
interface NavGroup {
  title: string
  items: NavItem[]
}

export function Layout() {
  const { profile, signOut } = useAuth()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const purchasing = hasRole(profile, 'owner', 'store_manager', 'warehouse')
  const masters = hasRole(profile, 'owner', 'store_manager')
  const manager = hasRole(profile, 'owner', 'store_manager', 'dept_manager')

  const groups: NavGroup[] = [
    {
      title: 'Purchase',
      items: [
        { to: '/purchase-orders', label: 'Purchase orders', show: purchasing },
        { to: '/labels', label: 'Labels', show: purchasing },
        { to: '/suppliers', label: 'Suppliers', show: purchasing },
      ],
    },
    {
      title: 'Inventory',
      items: [
        { to: '/stock', label: 'Stock', show: true },
        { to: '/transfers', label: 'Transfers', show: purchasing || manager },
        { to: '/opening-stock', label: 'Opening stock', show: purchasing },
        { to: '/articles', label: 'Articles', show: masters || hasRole(profile, 'warehouse') },
      ],
    },
    {
      title: 'Administration',
      items: [{ to: '/users', label: 'Users', show: hasRole(profile, 'owner') }],
    },
  ]

  // Global search: a scanned/typed barcode opens stock for that article; otherwise searches stock by text.
  const search = async (e: React.FormEvent) => {
    e.preventDefault()
    const t = q.trim()
    if (!t) return
    const sku = /^\d{12,13}$/.test(t) ? await lookupBarcode(t) : null
    nav(`/stock?q=${encodeURIComponent(sku ? sku.article_no : t)}`)
    setQ('')
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="no-print flex h-12 items-center gap-4 bg-slate-900 px-4 text-slate-100">
        <div className="flex items-baseline gap-2">
          <span className="text-base font-semibold tracking-tight">Khamosh Footwear</span>
          <span className="text-xs text-slate-400">ERP</span>
        </div>
        <form onSubmit={search} className="mx-auto w-full max-w-md">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search article, scan a barcode…"
            className="h-8 w-full rounded border border-slate-700 bg-slate-800 px-3 text-sm text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
        </form>
        <div className="flex items-center gap-3 text-sm">
          <div className="text-right leading-tight">
            <div className="font-medium">{profile?.full_name}</div>
            <div className="text-xs text-slate-400">{profile ? ROLE_LABEL[profile.role] : ''}</div>
          </div>
          <button type="button" onClick={signOut} className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800">
            Sign out
          </button>
        </div>
      </header>
      <div className="flex flex-1">
        <aside className="no-print w-56 shrink-0 border-r border-slate-200 bg-white">
          <nav className="py-3">
            {groups
              .filter((g) => g.items.some((i) => i.show))
              .map((g) => (
                <div key={g.title} className="mb-3">
                  <div className="px-4 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{g.title}</div>
                  {g.items
                    .filter((i) => i.show)
                    .map((i) => (
                      <NavLink
                        key={i.to}
                        to={i.to}
                        className={({ isActive }) =>
                          clsx(
                            'block border-l-2 px-4 py-1.5 text-sm',
                            isActive ? 'border-blue-700 bg-blue-50 font-medium text-blue-800' : 'border-transparent text-slate-700 hover:bg-slate-50',
                          )
                        }
                      >
                        {i.label}
                      </NavLink>
                    ))}
                </div>
              ))}
          </nav>
        </aside>
        <main className="min-w-0 flex-1 p-5">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
