'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Minus, Printer, Trash2, X, BellRing, Coffee } from 'lucide-react'
import { hasSupabaseConfig, supabase } from '@/lib/supabase'
import type { CartLine, Product } from '@/lib/types'

const categories = ['All Items', 'Hot Coffee', 'Iced & Cold', 'Desserts & Waffles']
const jod = (amount: number) => `${amount.toFixed(2)} JOD`

async function syncOfflineSales() {
  const db = supabase()
  if (!db || !navigator.onLine) return
  const pending = JSON.parse(localStorage.getItem('hawas-offline-sales') || '[]') as any[]
  if (!pending.length) return
  const { data: { user } } = await db.auth.getUser()
  if (!user) return
  const { data: shift } = await db.from('shifts').select('id').eq('cashier_id', user.id).is('closed_at', null).maybeSingle()
  const remaining = []
  for (const sale of pending) {
    const { error } = await db.rpc('create_sale', { p_shift_id: sale.shiftId || shift?.id || null, p_payment_method: sale.paymentMethod, p_items: sale.items, p_idempotency_key: sale.idempotencyKey })
    if (error) remaining.push(sale)
  }
  localStorage.setItem('hawas-offline-sales', JSON.stringify(remaining))
}

export default function POSPage() {
  const [products, setProducts] = useState<Product[]>([])
  const [category, setCategory] = useState('All Items')
  const [cart, setCart] = useState<CartLine[]>([])
  const [payment, setPayment] = useState<'cash' | 'cliq' | 'card'>('cash')
  const [search, setSearch] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const [preview, setPreview] = useState<{ number: string; lines: CartLine[]; subtotal: number; tax: number; total: number; method: string } | null>(null)
  const [toast, setToast] = useState('')
  const [busy, setBusy] = useState(false)
  const [activeShift, setActiveShift] = useState(false)
  const subtotal = useMemo(() => cart.reduce((sum, line) => sum + line.product.price_jod * line.quantity, 0), [cart])
  const tax = Math.round(subtotal * 0.16 * 100) / 100
  const total = subtotal + tax
  const notify = useCallback((message: string) => { setToast(message); window.setTimeout(() => setToast(''), 3500) }, [])
  const visible = useMemo(() => products.filter(product => (category === 'All Items' || product.category === category) && product.name.toLowerCase().includes(search.toLowerCase())), [products, category, search])

  useEffect(() => {
    const db = supabase()
    if (!db) return
    void (async () => {
      const [{ data, error }, { data: { user } }] = await Promise.all([
        db.from('products').select('id,name,category,price_jod,icon').eq('active', true).order('name'),
        db.auth.getUser(),
      ])
      if (!error && data) setProducts(data as Product[])
      if (user) {
        const { data: shift } = await db.from('shifts').select('id').eq('cashier_id', user.id).is('closed_at', null).maybeSingle()
        setActiveShift(Boolean(shift))
      }
      const { data: recipes } = await db.from('recipe_items').select('product_id,raw_materials(quantity,minimum_quantity)')
      if (recipes) {
        const lowIds = new Set((recipes as any[]).filter(row => row.raw_materials && Number(row.raw_materials.quantity) <= Number(row.raw_materials.minimum_quantity)).map(row => row.product_id))
        setProducts(current => current.map(product => ({ ...product, low_stock: lowIds.has(product.id) })))
      }
    })()
  }, [])

  const add = useCallback((product: Product) => {
    if (Number(product.price_jod) <= 0) { notify('An admin needs to set this menu item’s price before it can be ordered.'); return }
    setCart(current => {
      const found = current.find(line => line.product.id === product.id)
      return found ? current.map(line => line.product.id === product.id ? { ...line, quantity: line.quantity + 1 } : line) : [...current, { product, quantity: 1 }]
    })
  }, [notify])
  const change = (id: string, delta: number) => setCart(current => current.map(line => line.product.id === id ? { ...line, quantity: line.quantity + delta } : line).filter(line => line.quantity > 0))
  const remove = (id: string) => setCart(current => current.filter(line => line.product.id !== id))

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'F5') { event.preventDefault(); if (cart.length && activeShift) window.dispatchEvent(new Event('hawas-pos-pay')) }
      if (event.key === 'Escape' && cart.length && !confirmClear && !preview) { event.preventDefault(); setConfirmClear(true) }
      if (/^[1-9]$/.test(event.key) && !['INPUT', 'TEXTAREA', 'SELECT'].includes((event.target as HTMLElement).tagName)) {
        const product = visible[Number(event.key) - 1]
        if (product) add(product)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  // Shortcuts always use the current register, cart, and shift state.
  }, [cart, visible, activeShift, confirmClear, preview, add])

  useEffect(() => {
    void syncOfflineSales()
    window.addEventListener('online', syncOfflineSales)
    return () => window.removeEventListener('online', syncOfflineSales)
  }, [])

  const pay = useCallback(async () => {
    if (!cart.length || busy || !activeShift) return
    setBusy(true)
    const lines = cart.map(line => ({ ...line }))
    let number = ''
    const idempotencyKey = crypto.randomUUID()
    const db = supabase()
    if (!navigator.onLine || !db) {
      const queue = JSON.parse(localStorage.getItem('hawas-offline-sales') || '[]')
      queue.push({ shiftId: null, idempotencyKey, paymentMethod: payment, items: cart.map(line => ({ product_id: line.product.id, quantity: line.quantity })), createdAt: new Date().toISOString() })
      localStorage.setItem('hawas-offline-sales', JSON.stringify(queue))
      number = 'OFFLINE'
      notify('Sale queued on this device and will sync after reconnecting.')
    } else {
      const { data: userData } = await db.auth.getUser()
      if (!userData.user) { notify('Sign in to Supabase before accepting an online payment.'); setBusy(false); return }
      const { data: shift } = await db.from('shifts').select('id').eq('cashier_id', userData.user.id).is('closed_at', null).maybeSingle()
      if (!shift) { setActiveShift(false); notify('Open a cashier shift before accepting payment.'); setBusy(false); return }
      const { data, error } = await db.rpc('create_sale', { p_shift_id: shift.id, p_payment_method: payment, p_items: cart.map(line => ({ product_id: line.product.id, quantity: line.quantity })), p_idempotency_key: idempotencyKey })
      if (error) { notify(`Payment not recorded: ${error.message}`); setBusy(false); return }
      const savedOrder = await db.from('orders').select('order_number').eq('id', data).single()
      number = savedOrder.data ? String(savedOrder.data.order_number) : String(data).slice(0, 8)
      await syncOfflineSales()
    }
    setPreview({ number, lines, subtotal, tax, total, method: payment.toUpperCase() })
    setCart([])
    setBusy(false)
    if (number !== 'OFFLINE') notify('Payment complete · Hawas Cafe receipt ready to print.')
  }, [activeShift, busy, cart, payment, subtotal, tax, total, notify])

  useEffect(() => {
    const submitPay = () => { void pay() }
    window.addEventListener('hawas-pos-pay', submitPay)
    return () => window.removeEventListener('hawas-pos-pay', submitPay)
  }, [pay])

  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get('search')
    if (initial) { setSearch(initial); setCategory('All Items') }
  }, [])
  return <>
    <div className="page-heading"><div><div className="eyebrow">REGISTER · {activeShift ? 'ACTIVE SHIFT' : 'SHIFT NOT OPEN'}</div><h1>POS Cashier</h1><p>Build an order and send it to the barista.</p></div><div className="heading-actions"><span className={`connection-pill ${activeShift ? '' : 'offline-pill'}`}><i className={activeShift ? 'online-dot' : 'offline-dot'}/>{activeShift ? 'Ready for orders' : 'Open a shift to take orders'}</span></div></div>
    <section className="cashier-layout"><div className="cashier-left">
      <div className="field menu-search"><input aria-label="Search menu items" placeholder="Search this menu…" value={search} onChange={event => setSearch(event.target.value)}/></div>
      <div className="category-tabs">{categories.map(item => <button key={item} className={category === item ? 'category-tab active' : 'category-tab'} onClick={() => setCategory(item)}>{item}</button>)}</div>
      <div className="product-grid">{visible.map((product, index) => <button key={product.id} className="product-card" onClick={() => add(product)} aria-label={`${product.name}, ${Number(product.price_jod) > 0 ? jod(Number(product.price_jod)) : 'price not set'}`}><span className="product-icon">{product.icon || <Coffee size={20}/>}</span><span className="product-name">{product.name}</span><span className="product-meta"><span className={`product-price tabular-nums ${Number(product.price_jod) <= 0 ? 'price-pending' : ''}`}>{Number(product.price_jod) > 0 ? jod(Number(product.price_jod)) : 'Price pending'}</span>{index < 9 && <kbd className="product-key">[{index + 1}]</kbd>}</span>{product.low_stock && <span className="low-badge">Low stock</span>}</button>)}
        {visible.length === 0 && <div className="empty-state menu-empty">{products.length ? `No menu items match “${search}”.` : hasSupabaseConfig ? 'No menu items found. Add the Hawas Cafe menu seed in Supabase.' : 'Connect Supabase to load the Hawas Cafe menu.'}</div>}
      </div>
    </div>
    <aside className="receipt-paper"><div className="receipt-inner"><div className="receipt-title">ORDER · ACTIVE</div><div className="receipt-brand">Hawas Cafe</div><div className="receipt-muted">Amman · {new Intl.DateTimeFormat('en-JO', { dateStyle: 'medium' }).format(new Date())}</div><div className="receipt-rule"/><div className="receipt-items">{cart.length === 0 ? <div className="receipt-empty">Your receipt is empty.<br/>Choose a menu item to begin.</div> : cart.map(line => <div key={line.product.id} className="receipt-line"><div><div className="receipt-item-name">{line.product.name}</div><div className="receipt-item-price tabular-nums">{jod(line.product.price_jod * line.quantity)}</div></div><div className="receipt-controls"><button aria-label={`Decrease ${line.product.name}`} onClick={() => change(line.product.id, -1)}><Minus size={13}/></button><span className="tabular-nums">{line.quantity}</span><button aria-label={`Increase ${line.product.name}`} onClick={() => change(line.product.id, 1)}><Plus size={13}/></button><button className="trash" aria-label={`Remove ${line.product.name}`} title="Remove" onClick={() => remove(line.product.id)}>Remove</button></div></div>)}</div><div className="receipt-rule"/><div className="receipt-summary"><label className="payment-label" htmlFor="payment-method">Payment method</label><select id="payment-method" className="payment-select" value={payment} onChange={event => setPayment(event.target.value as typeof payment)}><option value="cash">Cash</option><option value="cliq">CliQ</option><option value="card">Card</option></select><div style={{ marginTop: 12 }}><span>Subtotal</span><b className="tabular-nums">{jod(subtotal)}</b></div><div><span>Tax · 16%</span><b className="tabular-nums">{jod(tax)}</b></div><div className="grand"><span>Total</span><b className="tabular-nums">{jod(total)}</b></div></div><div className="receipt-actions"><button className="btn btn-primary" disabled={!cart.length || busy || !activeShift} onClick={() => void pay()}><Printer size={14}/>{busy ? 'Processing…' : 'Pay & Print [F5]'}</button><button className="btn btn-danger" onClick={() => cart.length && setConfirmClear(true)} disabled={!cart.length}><Trash2 size={13}/>Clear Order [Esc]</button></div></div></aside></section>
    {confirmClear && <div className="modal-backdrop"><section className="confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="clear-title"><div className="modal-title-row"><div><span className="overline">ORDER CONTROL</span><h2 id="clear-title">Clear this order?</h2></div><button className="icon-button" aria-label="Close confirmation" onClick={() => setConfirmClear(false)}><X size={17}/></button></div><p className="muted">This removes {cart.length} item type{cart.length === 1 ? '' : 's'} from the active receipt.</p><div className="modal-actions"><button className="btn" onClick={() => setConfirmClear(false)}>Keep order</button><button className="btn btn-danger" onClick={() => { setCart([]); setConfirmClear(false); notify('Order cleared.') }}>Clear order</button></div></section></div>}
    {preview && <div className="modal-backdrop"><section className="confirm-modal receipt-preview" role="dialog" aria-modal="true" aria-labelledby="preview-title"><div className="modal-title-row"><div><span className="overline">{preview.number === 'OFFLINE' ? 'SALE QUEUED' : 'PAYMENT COMPLETE'}</span><h2 id="preview-title">Receipt preview</h2></div><button className="icon-button" aria-label="Close receipt preview" onClick={() => setPreview(null)}><X size={17}/></button></div><div className="preview-paper"><b>HAWAS CAFE</b><span>ORDER #{preview.number}</span><span>{new Date().toLocaleString()}</span><hr/>{preview.lines.map(line => <span key={line.product.id}>{line.quantity} × {line.product.name}<b>{jod(line.product.price_jod * line.quantity)}</b></span>)}<hr/><span>Subtotal<b>{jod(preview.subtotal)}</b></span><span>Tax 16%<b>{jod(preview.tax)}</b></span><strong>Total<b>{jod(preview.total)}</b></strong><span>{preview.number === 'OFFLINE' ? `Payment method ${preview.method} · pending sync` : `Paid by ${preview.method}`}</span></div><div className="modal-actions"><button className="btn" onClick={() => setPreview(null)}>Done</button><button className="btn btn-primary" onClick={() => window.print()}><Printer size={14}/>Print receipt</button></div></section></div>}
    {toast && <div className="toast" role="status"><BellRing size={15}/>{toast}{preview && <button onClick={() => setPreview(preview)}>Preview receipt</button>}</div>}
  </>
}
