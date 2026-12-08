'use client'

import { useCallback, useEffect, useState } from 'react'
import { Bell, ChevronRight, Clock3 } from 'lucide-react'
import { getOrders, initializeStorage, subscribeStorage, updateOrderStatus } from '@/lib/storage'
import { useLanguage } from '@/lib/i18n'
import type { CafeOrder } from '@/lib/types'

const columns = [{ key: 'preparing', title: 'Preparing' }, { key: 'ready', title: 'Ready' }, { key: 'completed', title: 'Completed' }] as const

export default function OrdersPage() {
  const { language, t } = useLanguage()
  const [orders, setOrders] = useState<CafeOrder[]>([])
  const [now, setNow] = useState(Date.now())
  const [toast, setToast] = useState('')
  const notify = useCallback((message: string) => { setToast(message); window.setTimeout(() => setToast(''), 2800) }, [])
  const load = useCallback(() => { setOrders(getOrders() as CafeOrder[]) }, [])

  useEffect(() => {
    initializeStorage(); load()
    const unsubscribe=subscribeStorage(load)
    const tick=window.setInterval(()=>setNow(Date.now()),15000)
    return()=>{clearInterval(tick);unsubscribe()}
  },[load])

  function move(id: string, status: CafeOrder['status']) { updateOrderStatus(id,status) }
  function drop(event: React.DragEvent<HTMLDivElement>, status: CafeOrder['status']) {
    event.preventDefault()
    const id = event.dataTransfer.getData('text/plain')
    if (id) void move(id, status)
  }
  const elapsed = (created: string) => Math.max(0, Math.floor((now - new Date(created).getTime()) / 60000))
  const locale = language === 'ar' ? 'ar-JO' : 'en-JO'

  return <>
    <div className="page-heading"><div><div className="eyebrow">{t('Kitchen display')}</div><h1>{t('Live Orders')}</h1><p>{t('Move tickets through the barista workflow.')}</p></div><div className="heading-actions"><button className="btn" onClick={() => void load()}><Clock3 size={13}/>{t('Refresh board')}</button></div></div>
    <div className="orders-board">{columns.map((column, index) => {
      const items = orders.filter(order => order.status === column.key)
      return <div key={column.key} className={`order-column ${column.key === 'ready' ? 'ready-column' : ''} ${column.key === 'completed' ? 'completed-column' : ''}`} onDragOver={event => event.preventDefault()} onDrop={event => drop(event, column.key)}>
        <div className="column-head"><span className="column-title"><i className="column-dot"/>{t(column.title)}</span><span className="column-count tabular-nums">{items.length}</span></div>
        {items.length === 0 ? <div className="drop-placeholder">{orders.length === 0 && column.key === 'preparing' ? t('No active orders yet — ready for your first shift') : t('No orders in this stage yet')}</div> : items.map(order => {
          const minutes = elapsed(order.created_at)
          return <article key={order.id} className="order-card" draggable onDragStart={event => { event.dataTransfer.setData('text/plain', order.id); event.dataTransfer.effectAllowed = 'move'; event.currentTarget.classList.add('dragging') }} onDragEnd={event => event.currentTarget.classList.remove('dragging')}>
            <div className="order-card-head"><span>{t('Order number', { number: order.order_number })}</span><span className={`elapsed ${minutes > 10 ? 'hot' : minutes > 5 ? 'warm' : ''}`}><Clock3 size={10}/><bdi dir="ltr">{minutes} {t('min')}</bdi></span></div>
            <div className="item-sub">{new Date(order.created_at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })} · {t('Minutes elapsed', { minutes })}</div>
            <div className="order-card-items">{order.order_items.map(line => <div key={line.id} dir="auto"><bdi dir="ltr">{line.quantity} ×</bdi> {line.products?.name ?? t('Menu item unavailable')}</div>)}</div>
            <div className="order-card-actions"><button className="notify" onClick={() => notify(t('Customer notified for order #{number}.', { number: order.order_number }))}><Bell size={11}/>{t('Notify')}</button>{index < 2 && <button aria-label={t('Advance order', { number: order.order_number })} onClick={() => void move(order.id, columns[index + 1].key)}>{t('Advance')} <ChevronRight size={12}/></button>}</div>
          </article>
        })}
      </div>
    })}</div>
    {toast && <div className="toast" role="status"><Bell size={14}/>{toast}</div>}
  </>
}
