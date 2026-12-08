'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Calculator, CheckCircle2, ClipboardCheck, LockKeyhole, Printer } from 'lucide-react'
import { closeCurrentShift, getCurrentShift, getSession, getShiftSummary, startShift } from '@/lib/storage'
import { useLanguage } from '@/lib/i18n'

type Shift = { id: string; employeeId: string; cashier_name: string; opening_cash_jod: number; opened_at: string }
const jod = (amount: number) => `${amount.toFixed(3)} JOD`

export default function ShiftClosePage() {
  const { language, t } = useLanguage()
  const [shift, setShift] = useState<Shift | null>(null)
  const [counted, setCounted] = useState('')
  const [cashSales, setCashSales] = useState(0)
  const [cashExpenses, setCashExpenses] = useState(0)
  const [toast, setToast] = useState('')
  const [busy, setBusy] = useState(false)
  const [closed, setClosed] = useState(false)
  const [openingCash, setOpeningCash] = useState('')
  const expected = useMemo(() => Number(shift?.opening_cash_jod ?? 0) + cashSales - cashExpenses, [shift, cashSales, cashExpenses])
  const variance = (Number(counted) || 0) - expected
  const locale = language === 'ar' ? 'ar-JO' : 'en-JO'
  const notify = (message: string) => { setToast(message); window.setTimeout(() => setToast(''), 3000) }

  const load = useCallback(() => {
    const active=getCurrentShift();setShift(active)
    if(active){const summary=getShiftSummary(active.id);setCashSales(summary.cashSales);setCashExpenses(summary.cashExpenses)}
  },[])

  useEffect(() => { void load() }, [load])

  async function closeShift(event: React.FormEvent) {
    event.preventDefault();if(!shift||Number(counted)<0)return
    setBusy(true);closeCurrentShift(Number(counted));setClosed(true);notify(t('Shift closed. Z-report saved successfully.'));setBusy(false)
  }

  async function openShift(event: React.FormEvent) {
    event.preventDefault();setBusy(true)
    const session=getSession();if(!session){notify(t('Sign in before opening a cashier shift.'));setBusy(false);return}
    startShift(session,Number(openingCash));setClosed(false);setCounted('');notify(t('Cashier shift opened.'));load();setBusy(false)
  }

  if (!shift && !closed) return <>
    <div className="page-heading"><div><div className="eyebrow">{t('Register · Shift start')}</div><h1>{t('Open Cashier Shift')}</h1><p>{t('Set the starting drawer float before serving customers.')}</p></div></div>
    <form className="panel form-panel shift-start-form" onSubmit={openShift}><h2>{t('Start shift')}</h2><p>{t('The active shift will be linked to your signed-in Hawas Cafe account.')}</p><div className="form-stack"><div className="field"><label htmlFor="opening-cash">{t('Opening drawer cash (JOD)')}</label><input id="opening-cash" type="number" min="0" step="0.001" required value={openingCash} onChange={event => setOpeningCash(event.target.value)} placeholder="0.000"/></div><button className="btn btn-primary" disabled={busy}>{busy ? t('Opening') : t('Start cashier shift')}</button></div></form>
    {toast && <div className="toast" role="status">{toast}</div>}
  </>

  return <>
    <div className="page-heading"><div><div className="eyebrow">{t('End of shift')}</div><h1>{t('Shift Close · Z-Report')}</h1><p>{t('Reconcile drawer cash and close the active shift.')}</p></div><button className="btn" onClick={() => void load()}><Calculator size={13}/>{t('Recalculate')}</button></div>
    {!shift && !closed ? <div className="panel empty-state"><ClipboardCheck size={27}/><p>{t('No open shift found for your signed-in cashier.')}</p><span>{t('Start a cashier shift before generating a Z-report.')}</span></div> : closed ? <div className="panel empty-state"><CheckCircle2 size={31} color="var(--green)"/><p>{t('This shift is closed.')}</p><span>{t('Hawas Cafe saved the Z-report and drawer variance.')}</span></div> : <>
      <div className="shift-grid"><article className="panel metric-card"><div className="metric-label">{t('Cashier')}</div><div className="metric-value cashier-metric">{language==='ar'?shift?.cashier_name:shift?.employeeId==='100'?'Morning Shift':'Evening Shift'}</div><div className="metric-sub">{t('Opened')} {shift && new Date(shift.opened_at).toLocaleString(locale)}</div></article><article className="panel metric-card"><div className="metric-label">{t('Opening cash')}</div><div className="metric-value tabular-nums">{jod(Number(shift?.opening_cash_jod))}</div><div className="metric-sub">{t('Starting drawer float')}</div></article><article className="panel metric-card"><div className="metric-label">{t('Cash sales · expenses')}</div><div className="metric-value compact-metric tabular-nums">{jod(cashSales)} − {jod(cashExpenses)}</div><div className="metric-sub">{t('Cash tendered less logged expenses')}</div></article></div>
      <div className="stock-layout"><section className="panel z-report"><div className="eyebrow">{t('Shift summary')}</div><h2>{t('Drawer reconciliation')}</h2><div className="z-row"><span>{t('Opening cash')}</span><b className="tabular-nums">{jod(Number(shift?.opening_cash_jod))}</b></div><div className="z-row"><span>{t('Cash sales')}</span><b className="tabular-nums">+ {jod(cashSales)}</b></div><div className="z-row"><span>{t('Cash expenses')}</span><b className="tabular-nums">− {jod(cashExpenses)}</b></div><div className="z-row z-total"><span>{t('Expected drawer cash')}</span><b className="tabular-nums">{jod(expected)}</b></div><div className="z-row"><span>{t('Actual counted cash')}</span><b className="tabular-nums">{counted ? jod(Number(counted)) : '—'}</b></div><div className="z-row"><span>{t('Variance')}</span><b className={`${variance < 0 ? 'variance-negative' : 'variance-positive'} tabular-nums`}>{counted ? `${variance >= 0 ? '+' : ''}${jod(variance)}` : '—'}</b></div></section>
        <form className="panel form-panel" onSubmit={closeShift}><h2>{t('Close cashier shift')}</h2><p>{t('Count cash in the physical drawer, then submit to lock this shift.')}</p><div className="form-stack"><div className="field"><label htmlFor="counted-cash">{t('Actual counted cash (JOD)')}</label><input id="counted-cash" type="number" min="0" step="0.001" required value={counted} onChange={event => setCounted(event.target.value)} placeholder="0.000"/></div><div className="field-hint">{t('Expected cash = Opening Cash + Cash Sales − Cash Expenses')}</div><button className="btn btn-primary" disabled={!shift || !counted || busy}><LockKeyhole size={13}/>{busy ? t('Closing shift…') : t('Close Shift & Save Z-Report')}</button><button type="button" className="btn" onClick={() => window.print()}><Printer size={13}/>{t('Print Z-Report')}</button></div></form>
      </div>
    </>}
    {toast && <div className="toast" role="status"><CheckCircle2 size={14}/>{toast}</div>}
  </>
}
