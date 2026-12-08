'use client'

import { useCallback, useEffect, useState } from 'react'
import { Bell, ChevronRight, Clock3 } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import type { CafeOrder } from '@/lib/types'

const columns=[{key:'preparing',title:'Preparing'},{key:'ready',title:'Ready'},{key:'completed',title:'Completed'}] as const

export default function OrdersPage(){
  const [orders,setOrders]=useState<CafeOrder[]>([])
  const [now,setNow]=useState(Date.now())
  const [toast,setToast]=useState('')
  const notify=useCallback((message:string)=>{setToast(message);window.setTimeout(()=>setToast(''),2800)},[])
  const load=useCallback(async()=>{const db=supabase();if(!db){setOrders([]);return}const {data,error}=await db.from('orders').select('id,order_number,status,created_at,order_items(id,quantity,unit_price_jod,products(name))').order('created_at',{ascending:false}).limit(60);if(!error&&data)setOrders(data as unknown as CafeOrder[]);else if(error)setOrders([])},[])
  useEffect(()=>{void load();const tick=window.setInterval(()=>setNow(Date.now()),15000);const poll=window.setInterval(load,30000);const db=supabase();const channel=db?.channel('hawas-live-orders').on('postgres_changes',{event:'*',schema:'public',table:'orders'},()=>void load()).subscribe();return()=>{clearInterval(tick);clearInterval(poll);if(db&&channel)void db.removeChannel(channel)}},[load])
  async function move(id:string,status:CafeOrder['status']){setOrders(current=>current.map(o=>o.id===id?{...o,status}:o));const db=supabase();if(db){const {error}=await db.from('orders').update({status}).eq('id',id);if(error){notify('Could not update order status.');void load()}}}
  function drop(e:React.DragEvent<HTMLDivElement>,status:CafeOrder['status']){e.preventDefault();const id=e.dataTransfer.getData('text/plain');if(id)void move(id,status)}
  const elapsed=(created:string)=>Math.max(0,Math.floor((now-new Date(created).getTime())/60000))
  return <><div className="page-heading"><div><div className="eyebrow">KITCHEN DISPLAY</div><h1>Live Orders</h1><p>Move tickets through the barista workflow.</p></div><div className="heading-actions"><button className="btn" onClick={()=>void load()}><Clock3 size={13}/>Refresh board</button></div></div><div className="orders-board">{columns.map((column,index)=>{const items=orders.filter(o=>o.status===column.key);return <div key={column.key} className={`order-column ${column.key==='ready'?'ready-column':''} ${column.key==='completed'?'completed-column':''}`} onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,column.key)}><div className="column-head"><span className="column-title"><i className="column-dot"/>{column.title}</span><span className="column-count tabular-nums">{items.length}</span></div>{items.length===0?<div className="drop-placeholder">{orders.length===0&&column.key==='preparing'?'No active orders yet — ready for your first shift':'No orders in this stage yet'}</div>:items.map(order=>{const minutes=elapsed(order.created_at);return <article key={order.id} className="order-card" draggable onDragStart={e=>{e.dataTransfer.setData('text/plain',order.id);e.dataTransfer.effectAllowed='move';e.currentTarget.classList.add('dragging')}} onDragEnd={e=>e.currentTarget.classList.remove('dragging')}><div className="order-card-head"><span>Order #{order.order_number}</span><span className={`elapsed ${minutes>10?'hot':minutes>5?'warm':''}`}><Clock3 size={10}/> {minutes} min</span></div><div className="item-sub">{new Date(order.created_at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})} · {minutes} min elapsed</div><div className="order-card-items">{order.order_items.map(line=><div key={line.id}>{line.quantity} × {line.products?.name??'Menu item unavailable'}</div>)}</div><div className="order-card-actions"><button className="notify" onClick={()=>notify(`Customer notified for order #${order.order_number}.`)}><Bell size={11}/>Notify</button>{index<2&&<button aria-label={`Advance order ${order.order_number}`} onClick={()=>void move(order.id,columns[index+1].key)}>Advance <ChevronRight size={12}/></button>}</div></article>})}</div>})}</div>{toast&&<div className="toast" role="status"><Bell size={14}/>{toast}</div>}</>
}
