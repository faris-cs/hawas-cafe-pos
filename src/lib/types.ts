export type CafeRole = 'admin' | 'cashier'
export type Product = { id: string; name: string; category: string; price_jod: number; icon: string; available?: boolean; low_stock?: boolean }
export type CartLine = { product: Product; quantity: number }
export type Material = { id: string; name: string; unit: string; quantity: number; minimum_quantity: number; unit_cost_jod: number; last_restocked_at: string | null }
export type CafeOrder = { id: string; order_number: number; status: 'preparing' | 'ready' | 'completed'; created_at: string; order_items: { id: string; quantity: number; unit_price_jod: number; products: { name: string } | null }[] }
