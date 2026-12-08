import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { PurchaseOrder } from '../lib/types'
import { Badge, Button, Card, PageTitle, Spinner } from '../components/ui'

export function PoStatusBadge({ status }: { status: PurchaseOrder['status'] }) {
  const map = {
    open: ['Open', 'blue'],
    partly_received: ['Partly received', 'amber'],
    closed: ['Closed', 'green'],
    cancelled: ['Cancelled', 'red'],
  } as const
  const [label, tone] = map[status]
  return <Badge tone={tone}>{label}</Badge>
}

export function PurchaseOrdersPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['purchase_orders'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('purchase_orders')
        .select('*, suppliers(name)')
        .order('created_at', { ascending: false })
        .limit(200)
      if (error) throw error
      return data as PurchaseOrder[]
    },
  })

  return (
    <div>
      <PageTitle
        actions={
          <Link to="/purchase-orders/new">
            <Button>+ New purchase order</Button>
          </Link>
        }
      >
        Purchase orders
      </PageTitle>
      {isLoading ? (
        <Spinner />
      ) : (
        <Card>
          <table className="w-full text-left">
            <thead className="text-sm text-stone-500">
              <tr>
                <th className="py-2">PO</th>
                <th>Supplier</th>
                <th>Date</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data?.map((po) => (
                <tr key={po.id} className="border-t border-stone-100">
                  <td className="py-3 font-mono font-semibold">{po.po_no}</td>
                  <td>{po.suppliers?.name}</td>
                  <td>{new Date(po.created_at).toLocaleDateString('en-IN')}</td>
                  <td>
                    <PoStatusBadge status={po.status} />
                  </td>
                  <td className="text-right">
                    <Link to={`/purchase-orders/${po.id}`}>
                      <Button variant="secondary">Open</Button>
                    </Link>
                  </td>
                </tr>
              ))}
              {data?.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-stone-500">
                    No purchase orders yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
