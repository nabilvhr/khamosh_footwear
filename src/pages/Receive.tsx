import { Navigate, useParams } from 'react-router-dom'

/** Receiving now happens inside the purchase order document. Old links redirect there. */
export function ReceivePage() {
  const { poId } = useParams()
  return <Navigate to={poId ? `/purchase-orders/${poId}?receive=1` : '/purchase-orders?status=open'} replace />
}
