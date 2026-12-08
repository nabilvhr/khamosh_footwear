export type UserRole = 'owner' | 'store_manager' | 'dept_manager' | 'warehouse' | 'biller'

export interface Profile {
  id: string
  full_name: string
  role: UserRole
  location_id: string | null
  active: boolean
}

export interface Location {
  id: string
  code: string
  name: string
  kind: 'warehouse' | 'department'
  active: boolean
}

export interface Supplier {
  id: string
  name: string
  gstin: string | null
  state_code: string | null
  address: string | null
  phone: string | null
  email: string | null
  payment_terms: string | null
  active: boolean
}

export interface SizeSet {
  id: string
  name: string
  sizes: string[]
}

export interface Article {
  id: string
  article_no: string
  name: string
  brand: string | null
  category: string
  footwear_type: string
  hsn_code: string
  mrp: number
  cost_price: number | null
  size_set_id: string
  colours: string[]
  photo_url: string | null
  active: boolean
}

export interface Sku {
  id: string
  article_id: string
  colour: string
  size: string
  barcode: string
  mrp: number
  cost_price: number | null
  active: boolean
}

export interface SkuLookup {
  sku_id: string
  barcode: string
  colour: string
  size: string
  mrp: number
  article_id: string
  article_no: string
  article_name: string
  brand: string | null
  hsn_code: string
  photo_url: string | null
}

export type PoStatus = 'open' | 'partly_received' | 'closed' | 'cancelled'

export interface PurchaseOrder {
  id: string
  po_no: string
  supplier_id: string
  status: PoStatus
  expected_on: string | null
  notes: string | null
  created_at: string
  suppliers?: { name: string }
}

export interface PurchaseOrderLine {
  id: string
  po_id: string
  sku_id: string
  qty_ordered: number
  qty_received: number
  unit_cost: number | null
  skus?: Sku & { articles: Pick<Article, 'article_no' | 'name' | 'brand'> }
}

export interface StockRow {
  sku_id: string
  barcode: string
  colour: string
  size: string
  mrp: number
  cost_price: number | null
  article_id: string
  article_no: string
  article_name: string
  brand: string | null
  category: string
  footwear_type: string
  photo_url: string | null
  location_id: string
  location_code: string
  location_name: string
  qty: number
}

export type TransferStatus = 'draft' | 'in_transit' | 'received' | 'discrepancy' | 'cancelled'

export interface StockTransfer {
  id: string
  transfer_no: string
  from_location_id: string
  to_location_id: string
  status: TransferStatus
  notes: string | null
  sent_at: string | null
  received_at: string | null
  created_at: string
  from_loc?: { name: string }
  to_loc?: { name: string }
}

export const CATEGORIES = ['men', 'women', 'kids'] as const
export const FOOTWEAR_TYPES = ['sandal', 'sports', 'formal', 'casual', 'slipper', 'boot', 'school'] as const

export const ROLE_LABEL: Record<UserRole, string> = {
  owner: 'Owner',
  store_manager: 'Store manager',
  dept_manager: 'Department manager',
  warehouse: 'Warehouse',
  biller: 'Billing',
}
