'use client'

import { useCallback, useEffect, useState } from 'react'
import { BarChart3, Coffee, Plus, ShieldAlert, Trash2 } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import type { Product } from '@/lib/types'

const categories = ['Hot Coffee', 'Iced & Cold', 'Desserts & Waffles']

export default function OwnerPage() {
  const [products, setProducts] = useState<Product[]>([])
  const [revenue, setRevenue] = useState(0)
  const [orders, setOrders] = useState(0)
  const [authorized, setAuthorized] = useState(false)
  const [toast, setToast] = useState('')
  const [draft, setDraft] = useState({ name: '', category: categories[0], price: '', icon: '☕' })
  const notify = (message: string) => { setToast(message); window.setTimeout(() => setToast(''), 3000) }
  const load = useCallback(async () => {
    const db = supabase()
    if (!db) return
    const { data: user } = await db.auth.getUser()
    if (!user.user) return
    const { data: profile } = await db.from('profiles').select('role').eq('id', user.user.id).maybeSingle()
    if (profile?.role !== 'admin') return
    setAuthorized(true)
    const [productResult, orderResult] = await Promise.all([
      db.from('products').select('id,name,category,price_jod,icon,active').eq('active', true).order('name'),
      db.from('orders').select('total_jod', { count: 'exact' }).gte('created_at', new Date(new Date().setHours(0, 0, 0, 0)).toISOString()),
    ])
    if (productResult.data) setProducts(productResult.data as Product[])
    if (orderResult.data) setRevenue(orderResult.data.reduce((sum, order) => sum + Number(order.total_jod), 0))
    setOrders(orderResult.count ?? 0)
  }, [])
  useEffect(() => { void load() }, [load])

  async function save(event: React.FormEvent) {
    event.preventDefault()
    const db = supabase()
    if (!db) return
    const { error } = await db.from('products').insert({ name: draft.name.trim(), category: draft.category, price_jod: Number(draft.price), icon: draft.icon })
    if (error) notify(error.message)
    else { notify('Menu item saved.'); setDraft({ name: '', category: categories[0], price: '', icon: '☕' }); await load() }
  }
  async function remove(id: string) {
    const db = supabase()
    if (!db) return
    const { error } = await db.from('products').update({ active: false }).eq('id', id)
    if (error) notify(error.message)
    else setProducts(current => current.filter(product => product.id !== id))
  }
  async function savePrice(id: string, value: string) {
    const price = Number(value)
    if (!Number.isFinite(price) || price < 0) return
    const db = supabase()
    if (!db) return
    const { error } = await db.from('products').update({ price_jod: price }).eq('id', id)
    if (error) notify(`Price not saved: ${error.message}`)
    else setProducts(current => current.map(product => product.id === id ? { ...product, price_jod: price } : product))
  }

  if (!authorized) return <><div className="page-heading"><div><div className="eyebrow">ADMINISTRATION</div><h1>Owner Reports & Menu</h1><p>Sales summary and menu controls.</p></div></div><div className="panel empty-state"><ShieldAlert size={22}/><p>Admin access required</p><span>Sign in with an admin profile to view cafe reports and manage menu prices.</span></div></>

  return <><div className="page-heading"><div><div className="eyebrow">ADMINISTRATION</div><h1>Owner Reports & Menu</h1><p>Sales summary and controlled menu maintenance.</p></div><span className="role-chip admin-chip">Admin access</span></div>
    <div className="metric-grid"><article className="panel metric-card"><div className="metric-label">Today’s revenue</div><div className="metric-value tabular-nums">{revenue.toFixed(2)} JOD</div><div className="metric-sub">Hawas Cafe · current day</div></article><article className="panel metric-card"><div className="metric-label">Orders today</div><div className="metric-value tabular-nums">{orders}</div><div className="metric-sub">Completed and in progress</div></article><article className="panel metric-card"><div className="metric-label">Menu items</div><div className="metric-value tabular-nums">{products.length}</div><div className="metric-sub">Active catalog entries</div></article></div>
    <div className="stock-layout"><form className="panel form-panel" onSubmit={save}><h2><Coffee size={15}/>Add menu item</h2><p>New items are written to Supabase and appear on the register.</p><div className="form-stack"><div className="field"><label htmlFor="menu-name">Name</label><input id="menu-name" required maxLength={80} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} placeholder="Menu item name"/></div><div className="form-row"><div className="field"><label htmlFor="menu-category">Category</label><select id="menu-category" value={draft.category} onChange={event => setDraft({ ...draft, category: event.target.value })}>{categories.map(category => <option key={category}>{category}</option>)}</select></div><div className="field"><label htmlFor="menu-price">Price (JOD)</label><input id="menu-price" type="number" min="0" step="0.001" required value={draft.price} onChange={event => setDraft({ ...draft, price: event.target.value })}/></div></div><button className="btn btn-primary"><Plus size={13}/>Add to menu</button></div></form>
      <div className="panel data-table-wrap"><table className="data-table"><thead><tr><th>Menu item</th><th>Category</th><th>Price (JOD)</th><th/></tr></thead><tbody>{products.map(product => <tr key={product.id}><td><b>{product.icon} {product.name}</b></td><td>{product.category}</td><td><label className="price-editor"><span className="sr-only">Price for {product.name}</span><input className="inline-price tabular-nums" type="number" min="0" step="0.001" defaultValue={Number(product.price_jod)} onBlur={event => { if (Number(event.currentTarget.value) !== Number(product.price_jod)) void savePrice(product.id, event.currentTarget.value) }}/><span>JOD</span>{Number(product.price_jod) <= 0 && <small>Set real price</small>}</label></td><td><button className="icon-button danger-icon" title="Deactivate item" aria-label={`Deactivate ${product.name}`} onClick={() => void remove(product.id)}><Trash2 size={13}/></button></td></tr>)}</tbody></table>{products.length === 0 && <div className="empty-state"><ShieldAlert size={22}/>No menu items found. Apply the Hawas menu seed to get started.</div>}</div>
    </div>{toast && <div className="toast" role="status"><BarChart3 size={13}/>{toast}</div>}</>
}
