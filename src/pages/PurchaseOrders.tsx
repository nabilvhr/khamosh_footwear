import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useSuppliers } from '../lib/queries'
import type { PurchaseOrder } from '../lib/types'
import { Badge, Button, EmptyRow, Field, Input, PageTitle, Select, Spinner, Table, Tabs, Toolbar, fmtDate } from '../components/ui'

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

type Tab = 'all' | 'open' | 'partly_received' | 'closed'

interface PoRow extends PurchaseOrder {
  purchase_order_lines: { qty_ordered: number; qty_received: number }[]
}

export function PurchaseOrdersPage() {
  const [params] = useSearchParams()
  const [tab, setTab] = useState<Tab>((params.get('status') as Tab) || 'all')
  const [supplier, setSupplier] = useState('')
  const [q, setQ] = useState('')
  const { data: suppliers } = useSuppliers()
  const { data, isLoading } = useQuery({
    queryKey: ['purchase_orders'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('purchase_orders')
        .select('*, suppliers(name), purchase_order_lines(qty_ordered, qty_received)')
        .order('created_at', { ascending: false })
        .limit(500)
      if (error) throw error
      return data as PoRow[]
    },
  })

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (data ?? []).filter(
      (po) =>
        (tab === 'all' || po.status === tab) &&
        (!supplier || po.supplier_id === supplier) &&
        (!s || po.po_no.toLowerCase().includes(s) || (po.suppliers?.name ?? '').toLowerCase().includes(s)),
    )
  }, [data, tab, supplier, q])
  const count = (t: Tab) => (data ?? []).filter((po) => t === 'all' || po.status === t).length

  return (
    <div>
      <PageTitle
        crumbs={[{ label: 'Purchase' }, { label: 'Purchase orders' }]}
        actions={
          <Link to="/purchase-orders/new">
            <Button>+ New purchase order</Button>
          </Link>
        }
      >
        Purchase orders
      </PageTitle>
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'all', label: 'All', count: count('all') },
          { value: 'open', label: 'Open', count: count('open') },
          { value: 'partly_received', label: 'Partly received', count: count('partly_received') },
          { value: 'closed', label: 'Closed', count: count('closed') },
        ]}
      />
      <Toolbar right={<span>{rows.length} orders</span>}>
        <Field label="Search">
          <Input className="w-56" placeholder="PO number or supplier" value={q} onChange={(e) => setQ(e.target.value)} />
        </Field>
        <Field label="Supplier">
          <Select className="w-56" value={supplier} onChange={(e) => setSupplier(e.target.value)}>
            <option value="">All suppliers</option>
            {suppliers?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
      </Toolbar>
      {isLoading ? (
        <Spinner />
      ) : (
        <Table>
          <thead>
            <tr>
              <th>PO No.</th>
              <th>Date</th>
              <th>Supplier</th>
              <th>Expected</th>
              <th className="num">Ordered</th>
              <th className="num">Received</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((po) => {
              const ordered = po.purchase_order_lines.reduce((n, l) => n + l.qty_ordered, 0)
              const received = po.purchase_order_lines.reduce((n, l) => n + l.qty_received, 0)
              return (
                <tr key={po.id}>
                  <td>
                    <Link to={`/purchase-orders/${po.id}`} className="font-mono font-semibold text-blue-700 hover:underline">
                      {po.po_no}
                    </Link>
                  </td>
                  <td>{fmtDate(po.created_at)}</td>
                  <td>{po.suppliers?.name}</td>
                  <td>{fmtDate(po.expected_on)}</td>
                  <td className="num">{ordered}</td>
                  <td className="num">{received}</td>
                  <td>
                    <PoStatusBadge status={po.status} />
                  </td>
                </tr>
              )
            })}
            {rows.length === 0 && <EmptyRow cols={7}>No purchase orders here.</EmptyRow>}
          </tbody>
        </Table>
      )}
    </div>
  )
}
