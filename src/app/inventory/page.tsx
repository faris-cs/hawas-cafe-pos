'use client'

import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, CircleHelp, Plus, RefreshCw, Warehouse } from 'lucide-react'
import { getMaterials, getProducts, getRecipeLinks, initializeStorage, recordMovement, subscribeStorage } from '@/lib/storage'
import { useLanguage } from '@/lib/i18n'
import type { Material } from '@/lib/types'

type FormState = { materialId: string; quantity: string; note: string }

export default function InventoryPage() {
  const { language, t, menuName } = useLanguage()
  const [materials, setMaterials] = useState<Material[]>([])
  const [recipes, setRecipes] = useState<{ product: string; items: string }[]>([])
  const [mode, setMode] = useState<'restock' | 'expense' | 'wastage'>('restock')
  const [form, setForm] = useState<FormState>({ materialId: '', quantity: '', note: '' })
  const [toast, setToast] = useState('')
  const [busy, setBusy] = useState(false)
  const locale = language === 'ar' ? 'ar-JO' : 'en-JO'
  const notify = (message: string) => { setToast(message); window.setTimeout(() => setToast(''), 3000) }

  const load = useCallback(() => {
    const materialsNow=getMaterials();setMaterials(materialsNow)
    setForm(current=>({...current,materialId:current.materialId&&materialsNow.some(item=>item.id===current.materialId)?current.materialId:materialsNow[0]?.id??''}))
    const productMap=new Map(getProducts(true).map(product=>[product.id,product.name]))
    const materialMap=new Map(materialsNow.map(material=>[material.id,material]))
    const grouped=new Map<string,string[]>()
    for(const row of getRecipeLinks()){const name=productMap.get(row.product_id)||t('Menu item unavailable');const material=materialMap.get(row.raw_material_id);const values=grouped.get(name)||[];values.push(`${row.quantity_per_unit} ${material?.unit??''} ${material?.name??''}`);grouped.set(name,values)}
    setRecipes([...grouped].map(([product,items])=>({product,items:items.join(' · ')})))
  },[t])

  useEffect(() => { initializeStorage();load();return subscribeStorage(load) }, [load])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const quantity = Number(form.quantity)
    if (!form.materialId || !Number.isFinite(quantity) || quantity <= 0) { notify(t('Enter a positive quantity and choose a material.')); return }
    setBusy(true)
    const movement=recordMovement(form.materialId,quantity,mode,form.note.trim()||t('Movement default note',{mode:t(mode==='restock'?'Restock':mode==='expense'?'Expense':'Wastage')}))
    if(!movement) notify(t('Enter a positive quantity and choose a material.'))
    else {notify(t(mode==='restock'?'Restock added':mode==='expense'?'Expense logged':'Wastage logged'));setForm(current=>({...current,quantity:'',note:''}));load()}
    setBusy(false)
  }

  const low = materials.filter(item => item.quantity > 0 && item.quantity <= item.minimum_quantity).length
  const out = materials.filter(item => item.quantity <= 0).length

  return <>
    <div className="page-heading"><div><div className="eyebrow">{t('Stock room')}</div><h1>{t('Inventory & Recipes')}</h1><p>{t('Monitor raw materials, stock movement, and recipe usage.')}</p></div><div className="heading-actions"><button className="btn" onClick={() => void load()}><RefreshCw size={13}/>{t('Refresh stock')}</button></div></div>
    <div className="metric-grid"><article className="panel metric-card"><div className="metric-label">{t('Total tracked materials')}</div><div className="metric-value tabular-nums">{materials.length}</div><div className="metric-sub">{t('Ingredients and cafe supplies')}</div></article><article className="panel metric-card"><div className="metric-label">{t('Low stock alerts')}</div><div className="metric-value tabular-nums" style={{ color: 'var(--amber)' }}>{low}</div><div className="metric-sub">{t('At or below minimum level')}</div></article><article className="panel metric-card"><div className="metric-label">{t('Out of stock')}</div><div className="metric-value tabular-nums" style={{ color: 'var(--red)' }}>{out}</div><div className="metric-sub">{t('Needs urgent restocking')}</div></article></div>
    <div className="stock-layout"><div className="panel data-table-wrap">{materials.length === 0 ? <div className="empty-state">{t('No inventory records yet — add real stock quantities to begin tracking.')}</div> : <><table className="data-table"><thead><tr><th>{t('Material')}</th><th>{t('On hand')}</th><th>{t('Minimum')}</th><th>{t('Stock health')}</th><th>{t('Unit cost')}</th></tr></thead><tbody>{materials.map(item => {
      const ratio = item.minimum_quantity ? Math.min(100, Number(item.quantity) / (Number(item.minimum_quantity) * 2) * 100) : 100
      const level = item.quantity <= 0 ? 'critical' : item.quantity <= item.minimum_quantity ? 'low' : 'good'
      const lastRestocked = item.last_restocked_at ? new Date(item.last_restocked_at).toLocaleDateString(locale) : t('Not recorded')
      const title = t('Material details', { date: lastRestocked, cost: Number(item.unit_cost_jod).toFixed(3), minimum: item.minimum_quantity, unit: item.unit })
      return <tr key={item.id}><td><div className="item-name">{item.name}</div><div className="item-sub">{item.unit}</div></td><td><b className="tabular-nums">{Number(item.quantity).toLocaleString(locale)} {item.unit}</b></td><td className="tabular-nums">{Number(item.minimum_quantity).toLocaleString(locale)} {item.unit}</td><td title={title} aria-label={title}><div className="stock-meter"><span className="stock-track"><i className={`stock-${level}`} style={{ width: `${ratio}%` }}/></span><b className={`status-${level}`}>{t(level === 'good' ? 'Good' : level === 'low' ? 'Low' : 'Critical')}</b><CircleHelp size={12} className="muted"/></div></td><td title={title} className="tabular-nums">{Number(item.unit_cost_jod).toFixed(3)} JOD</td></tr>
    })}</tbody></table><div className="stock-guide"><span><i className="online-dot"/>{t('Good')}</span><span><i className="offline-dot"/>{t('Low')}</span><span className="critical-legend">● {t('Critical')}</span></div></>}</div>
      <aside className="stock-forms"><form className="panel form-panel" onSubmit={submit}><h2>{t('Stock movement')}</h2><p>{t('Restock supplies or log expense and wastage.')}</p><div className="form-stack"><div className="field"><label htmlFor="movement-kind">{t('Movement type')}</label><select id="movement-kind" value={mode} onChange={event => setMode(event.target.value as typeof mode)}><option value="restock">{t('Restock')}</option><option value="expense">{t('Expense')}</option><option value="wastage">{t('Wastage')}</option></select></div><div className="field"><label htmlFor="material-select">{t('Material')}</label><select id="material-select" value={form.materialId || materials[0]?.id || ''} onChange={event => setForm(current => ({ ...current, materialId: event.target.value }))}>{materials.map(item => <option key={item.id} value={item.id}>{item.name} · {item.unit}</option>)}</select></div><div className="field"><label htmlFor="movement-quantity">{t('Quantity')} ({materials.find(item => item.id === (form.materialId || materials[0]?.id))?.unit ?? t('units')})</label><input id="movement-quantity" type="number" min="0.001" step="0.001" required value={form.quantity} onChange={event => setForm(current => ({ ...current, quantity: event.target.value }))} placeholder="0.000"/></div><div className="field"><label htmlFor="movement-note">{t('Note')}</label><input id="movement-note" maxLength={120} value={form.note} onChange={event => setForm(current => ({ ...current, note: event.target.value }))} placeholder={t('Supplier, reason, or reference')}/></div><button className="btn btn-primary" disabled={busy || materials.length === 0}><Plus size={13}/>{busy ? t('Saving') : t(mode === 'restock' ? 'Record restock' : mode === 'expense' ? 'Log expense' : 'Log wastage')}</button></div></form></aside>
    </div>
    <section className="panel recipe-panel"><div className="page-heading recipe-heading"><div><div className="eyebrow">{t('Production references')}</div><h2>{t('Recipe usage')}</h2><p>{t('Ingredient amounts deducted per sold menu item.')}</p></div><Warehouse size={18} className="muted"/></div>{recipes.length === 0 ? <div className="empty-state">{t('No recipe details yet.')}</div> : <div className="data-table-wrap"><table className="data-table"><thead><tr><th>{t('Menu item')}</th><th>{t('Recipe ingredients per sale')}</th></tr></thead><tbody>{recipes.map(row => <tr key={row.product}><td><b>{menuName(row.product)}</b></td><td>{row.items}</td></tr>)}</tbody></table></div>}</section>
    {toast && <div className="toast" role="status"><AlertTriangle size={14}/>{toast}</div>}
  </>
}
