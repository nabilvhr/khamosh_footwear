import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from './lib/auth'
import { Layout } from './components/Layout'
import { Login } from './pages/Login'
import { Spinner, Notice } from './components/ui'
import { StockPage } from './pages/Stock'
import { ArticlesPage } from './pages/Articles'
import { SuppliersPage } from './pages/Suppliers'
import { PurchaseOrdersPage } from './pages/PurchaseOrders'
import { PurchaseOrderDetail } from './pages/PurchaseOrderDetail'
import { NewPurchaseOrder } from './pages/NewPurchaseOrder'
import { ReceivePage } from './pages/Receive'
import { OpeningStockPage } from './pages/OpeningStock'
import { TransfersPage } from './pages/Transfers'
import { UsersPage } from './pages/Users'
import { LabelsPage } from './pages/Labels'

const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 10_000, retry: 1 } } })

function Gate() {
  const { session, profile, loading } = useAuth()
  if (loading) return <Spinner />
  if (!session) return <Login />
  if (!profile)
    return (
      <div className="p-8">
        <Notice tone="warn">Your login exists but has no profile yet. Ask the owner to add you under Users.</Notice>
      </div>
    )
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/stock" replace />} />
        <Route path="/stock" element={<StockPage />} />
        <Route path="/articles" element={<ArticlesPage />} />
        <Route path="/suppliers" element={<SuppliersPage />} />
        <Route path="/purchase-orders" element={<PurchaseOrdersPage />} />
        <Route path="/purchase-orders/new" element={<NewPurchaseOrder />} />
        <Route path="/purchase-orders/:id" element={<PurchaseOrderDetail />} />
        <Route path="/labels" element={<LabelsPage />} />
        <Route path="/receive" element={<ReceivePage />} />
        <Route path="/receive/:poId" element={<ReceivePage />} />
        <Route path="/opening-stock" element={<OpeningStockPage />} />
        <Route path="/transfers" element={<TransfersPage />} />
        <Route path="/users" element={<UsersPage />} />
        <Route path="*" element={<Navigate to="/stock" replace />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <BrowserRouter>
          <Gate />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}
