'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Minus, Printer, Trash2, X, BellRing, Coffee } from 'lucide-react'
import { createSale, getCurrentShift, getProducts, getSession, initializeStorage, subscribeStorage } from '@/lib/storage'
import type { CartLine, Product } from '@/lib/types'
import { useLanguage } from '@/lib/i18n'

const categories = ['All Items', 'Hot Coffee', 'Iced Drinks', 'Desserts & Waffles'] as const
const jod = (amount: number) => `${amount.toFixed(3)} JOD`
const unitPrice = (product: Product) => product.promo_active && Number(product.promo_price_jod) > 0 && Number(product.promo_price_jod) < Number(product.price_jod) ? Number(product.promo_price_jod) : Number(product.price_jod)

export default function POSPage() {
  const { language, t, menuName } = useLanguage()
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
  const session = getSession()
  const activeShiftName = language==='ar' ? session?.name : session?.name_en
  const subtotal = useMemo(() => cart.reduce((sum, line) => sum + unitPrice(line.product) * line.quantity, 0), [cart])
  const tax = Math.round(subtotal * 0.16 * 1000) / 1000
  const total = subtotal + tax
  const notify = useCallback((message: string) => { setToast(message); window.setTimeout(() => setToast(''), 3500) }, [])
  const visible = useMemo(() => products.filter(product => (category === 'All Items' || product.category === category || (category === 'Iced Drinks' && product.category === 'Iced & Cold')) && `${product.name} ${product.name_ar || ''}`.toLowerCase().includes(search.toLowerCase())), [products, category, search])

  useEffect(() => {
    initializeStorage()
    const refresh = () => { const fresh=getProducts(); setProducts(fresh); const byId=new Map(fresh.map(product=>[product.id,product])); setCart(current=>current.map(line=>byId.has(line.product.id)?{...line,product:byId.get(line.product.id)!}:line)); setActiveShift(Boolean(getCurrentShift())) }
    refresh()
    return subscribeStorage(refresh)
  }, [])

  const add = useCallback((product: Product) => {
    if (Number(product.price_jod) <= 0) { notify(t('Price required notice')); return }
    setCart(current => {
      const found = current.find(line => line.product.id === product.id)
      return found ? current.map(line => line.product.id === product.id ? { ...line, quantity: line.quantity + 1 } : line) : [...current, { product, quantity: 1 }]
    })
  }, [notify, t])
  const change = (id: string, delta: number) => setCart(current => current.map(line => line.product.id === id ? { ...line, quantity: line.quantity + delta } : line).filter(line => line.quantity > 0))
  const remove = (id: string) => setCart(current => current.filter(line => line.product.id !== id))

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'F5') { event.preventDefault(); if (cart.length && activeShift) window.dispatchEvent(new Event('hawas-pos-pay')) }
      if (event.key === 'Escape' && cart.length && !confirmClear && !preview) { event.preventDefault(); setConfirmClear(true) }
      if (/^[1-9]$/.test(event.key) && !['INPUT', 'TEXTAREA', 'SELECT'].includes((event.target as HTMLElement).tagName)) {
        const product = visible.find(item => item.shortcut_key === event.key) || visible[Number(event.key) - 1]
        if (product) add(product)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  // Shortcuts always use the current register, cart, and shift state.
  }, [cart, visible, activeShift, confirmClear, preview, add])



  const pay = useCallback(async () => {
    if (!cart.length || busy || !activeShift) return
    setBusy(true)
    const lines = cart.map(line => ({ ...line }))
    const sale = createSale(cart, payment)
    setPreview({ number: String(sale.order_number), lines, subtotal:sale.subtotal_jod, tax:sale.tax_jod, total:sale.total_jod, method:payment.toUpperCase() })
    setCart([])
    setBusy(false)
    notify(t('Payment success notice'))
  }, [activeShift, busy, cart, payment, notify, t])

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
    <div className="page-heading"><div><div className="eyebrow">{t(activeShift ? 'Register · Active shift' : 'Register · Shift not open')}</div><h1>{t('POS Cashier')}</h1><p>{t('Build an order and send it to the barista.')}</p></div><div className="heading-actions"><span className={`connection-pill ${activeShift ? '' : 'offline-pill'}`}><i className={activeShift ? 'online-dot' : 'offline-dot'}/>{t(activeShift ? 'Ready for orders' : 'Open a shift to take orders')}</span></div></div>
    <section className="cashier-layout"><div className="cashier-left">
      <div className="field menu-search"><input aria-label={t('Search this menu…')} placeholder={t('Search this menu…')} value={search} onChange={event => setSearch(event.target.value)}/></div>
      <div className="category-tabs">{categories.map(item => <button key={item} className={category === item ? 'category-tab active' : 'category-tab'} onClick={() => setCategory(item)}>{t(item)}</button>)}</div>
      <div className="product-grid">{visible.map((product, index) => { const promo = unitPrice(product) < Number(product.price_jod); const name = language === 'ar' && product.name_ar ? product.name_ar : menuName(product.name); const shortcut = product.shortcut_key || (index < 9 ? String(index + 1) : ''); return <button key={product.id} className={`product-card ${promo ? 'product-card-offer' : ''}`} onClick={() => add(product)} aria-label={`${name}, ${promo ? `${jod(Number(product.price_jod))} ${language === 'ar' ? 'السعر الأصلي' : 'original price'}: ` : ''}${jod(unitPrice(product))}`}><span className="product-icon">{product.icon || <Coffee size={20}/>}</span>{promo && <span className="offer-badge"><bdi dir="ltr">OFFER</bdi><small>{language === 'ar' ? product.promo_label_ar || 'عرض اليوم' : product.promo_label_en || 'Daily Offer'}</small></span>}<span className="product-name">{name}</span><span className="product-meta">{promo && <del className="product-old-price tabular-nums">{jod(Number(product.price_jod))}</del>}<span className={`product-price tabular-nums ${Number(product.price_jod) <= 0 ? 'price-pending' : ''}`}>{Number(unitPrice(product)) > 0 ? jod(unitPrice(product)) : t('Set price pending')}</span>{shortcut && <kbd className="product-key" dir="ltr">[{shortcut}]</kbd>}</span>{product.low_stock && <span className="low-badge">{t('Low stock')}</span>}</button>})}
        {visible.length === 0 && <div className="empty-state menu-empty">{products.length ? t('No menu items match “{query}”.', { query: search }) : t('Your local catalog is empty. Add products from Admin Dashboard.')}</div>}
      </div>
    </div>
    <aside className="receipt-paper"><div className="receipt-inner"><div className="receipt-title">{t('Order · Active')}</div><div className="receipt-brand">{t('Hawas Cafe')}</div><div className="receipt-muted">{t('Amman')} · {new Intl.DateTimeFormat(language === 'ar' ? 'ar-JO' : 'en-JO', { dateStyle: 'medium' }).format(new Date())}</div><div className="receipt-rule"/><div className="receipt-items">{cart.length === 0 ? <div className="receipt-empty">{t('Your receipt is empty.')}<br/>{t('Choose a menu item to begin.')}</div> : cart.map(line => <div key={line.product.id} className="receipt-line"><div><div className="receipt-item-name">{language === 'ar' && line.product.name_ar ? line.product.name_ar : menuName(line.product.name)}</div><div className="receipt-item-price tabular-nums">{jod(unitPrice(line.product) * line.quantity)}</div></div><div className="receipt-controls"><button aria-label={t('Decrease item', { name: menuName(line.product.name) })} onClick={() => change(line.product.id, -1)}><Minus size={13}/></button><span className="tabular-nums">{line.quantity}</span><button aria-label={t('Increase item', { name: menuName(line.product.name) })} onClick={() => change(line.product.id, 1)}><Plus size={13}/></button><button className="trash" aria-label={t('Remove item', { name: menuName(line.product.name) })} title={t('Remove')} onClick={() => remove(line.product.id)}>{t('Remove')}</button></div></div>)}</div><div className="receipt-rule"/><div className="receipt-summary"><label className="payment-label" htmlFor="payment-method">{t('Payment method')}</label><select id="payment-method" className="payment-select" value={payment} onChange={event => setPayment(event.target.value as typeof payment)}><option value="cash">{t('Cash')}</option><option value="cliq">{t('CliQ')}</option><option value="card">{t('Card')}</option></select><div style={{ marginTop: 12 }}><span>{t('Subtotal')}</span><b className="tabular-nums">{jod(subtotal)}</b></div><div><span>{t('Tax · 16%')}</span><b className="tabular-nums">{jod(tax)}</b></div><div className="grand"><span>{t('Total')}</span><b className="tabular-nums">{jod(total)}</b></div></div><div className="receipt-actions"><button className="btn btn-primary" disabled={!cart.length || busy || !activeShift} onClick={() => void pay()}><Printer size={14}/>{busy ? t('Processing') : <><span>{t('Pay & Print')}</span><bdi dir="ltr">[F5]</bdi></>}</button><button className="btn btn-danger" onClick={() => cart.length && setConfirmClear(true)} disabled={!cart.length}><Trash2 size={13}/><span>{t('Clear order title')}</span><bdi dir="ltr">[Esc]</bdi></button></div></div></aside></section>
    {confirmClear && <div className="modal-backdrop"><section className="confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="clear-title"><div className="modal-title-row"><div><span className="overline">{t('Order control')}</span><h2 id="clear-title">{t('Clear this order?')}</h2></div><button className="icon-button" aria-label={t('Close dialog')} onClick={() => setConfirmClear(false)}><X size={17}/></button></div><p className="muted">{t('Clear confirmation count', { count: cart.length })}</p><div className="modal-actions"><button className="btn" onClick={() => setConfirmClear(false)}>{t('Keep order')}</button><button className="btn btn-danger" onClick={() => { setCart([]); setConfirmClear(false); notify(t('Order cleared notice')) }}>{t('Clear order')}</button></div></section></div>}
    {preview && <div className="modal-backdrop"><section className="confirm-modal receipt-preview" role="dialog" aria-modal="true" aria-labelledby="preview-title"><div className="modal-title-row"><div><span className="overline">{t(preview.number === 'OFFLINE' ? 'Sale queued' : 'Payment complete')}</span><h2 id="preview-title">{t('Receipt preview')}</h2></div><button className="icon-button" aria-label={t('Close dialog')} onClick={() => setPreview(null)}><X size={17}/></button></div><div className="preview-paper"><b>{t('Hawas Cafe')}</b><span>{t('Order number', { number: preview.number })}</span><span>{t('Shift')}: {activeShiftName}</span><span>{new Date().toLocaleString(language === 'ar' ? 'ar-JO' : 'en-JO')}</span><hr/>{preview.lines.map(line => <span key={line.product.id}><span dir="auto">{line.quantity} × {language==='ar'&&line.product.name_ar?line.product.name_ar:menuName(line.product.name)}</span><b className="tabular-nums">{jod(unitPrice(line.product) * line.quantity)}</b></span>)}<hr/><span>{t('Subtotal')}<b className="tabular-nums">{jod(preview.subtotal)}</b></span><span>{t('Tax 16%')}<b className="tabular-nums">{jod(preview.tax)}</b></span><strong>{t('Total')}<b className="tabular-nums">{jod(preview.total)}</b></strong><span>{preview.number === 'OFFLINE' ? t('Payment pending sync', { method: t(preview.method === 'CLIQ' ? 'CliQ' : preview.method === 'CARD' ? 'Card' : 'Cash') }) : t('Paid by {method}', { method: t(preview.method === 'CLIQ' ? 'CliQ' : preview.method === 'CARD' ? 'Card' : 'Cash') })}</span></div><div className="modal-actions"><button className="btn" onClick={() => setPreview(null)}>{t('Done')}</button><button className="btn btn-primary" onClick={() => window.print()}><Printer size={14}/>{t('Print receipt')}</button></div></section></div>}
    {toast && <div className="toast" role="status"><BellRing size={15}/>{toast}{preview && <button onClick={() => setPreview(preview)}>{t('Receipt preview')}</button>}</div>}
  </>
}
