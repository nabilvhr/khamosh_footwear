import { NavLink, Outlet } from 'react-router-dom'
import { clsx } from 'clsx'
import { useAuth, hasRole } from '../lib/auth'
import { ROLE_LABEL } from '../lib/types'
import { Button } from './ui'

interface NavItem {
  to: string
  label: string
  show: boolean
}

export function Layout() {
  const { profile, signOut } = useAuth()
  const purchasing = hasRole(profile, 'owner', 'store_manager', 'warehouse')
  const masters = hasRole(profile, 'owner', 'store_manager')
  const manager = hasRole(profile, 'owner', 'store_manager', 'dept_manager')

  const nav: NavItem[] = [
    { to: '/stock', label: 'Stock', show: true },
    { to: '/purchase-orders', label: 'Purchase orders', show: purchasing },
    { to: '/receive', label: 'Receive', show: purchasing },
    { to: '/transfers', label: 'Transfers', show: purchasing || manager },
    { to: '/opening-stock', label: 'Opening stock', show: purchasing },
    { to: '/articles', label: 'Articles', show: masters || hasRole(profile, 'warehouse') },
    { to: '/suppliers', label: 'Suppliers', show: purchasing },
    { to: '/users', label: 'Users', show: hasRole(profile, 'owner') },
  ]

  return (
    <div className="flex min-h-screen">
      <aside className="no-print flex w-64 flex-col bg-stone-900 p-4 text-stone-100">
        <div className="mb-6 px-2">
          <div className="text-2xl font-bold">Khamosh</div>
          <div className="text-sm text-stone-400">Footwear ERP</div>
        </div>
        <nav className="flex flex-1 flex-col gap-1">
          {nav
            .filter((n) => n.show)
            .map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                className={({ isActive }) =>
                  clsx('rounded-xl px-4 py-3 text-lg font-medium', isActive ? 'bg-emerald-700 text-white' : 'hover:bg-stone-800')
                }
              >
                {n.label}
              </NavLink>
            ))}
        </nav>
        <div className="mt-4 border-t border-stone-700 pt-4 text-sm">
          <div className="font-semibold">{profile?.full_name}</div>
          <div className="text-stone-400">{profile ? ROLE_LABEL[profile.role] : ''}</div>
          <Button variant="ghost" className="mt-2 w-full text-stone-300" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </aside>
      <main className="flex-1 p-6">
        <Outlet />
      </main>
    </div>
  )
}
