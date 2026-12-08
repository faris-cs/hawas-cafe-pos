'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BarChart3, Bell, BookOpen, Boxes, Coffee, HelpCircle, Search, Settings2, ShieldCheck, ShoppingBag, Wifi, X } from 'lucide-react'
import { hasSupabaseConfig, supabase } from '@/lib/supabase'
import type { CafeRole } from '@/lib/types'

const routes = [
  { href: '/pos', label: 'POS Cashier', icon: ShoppingBag },
  { href: '/orders', label: 'Live Orders', icon: Bell },
  { href: '/inventory', label: 'Inventory & Recipes', icon: Boxes },
  { href: '/shift-close', label: 'Shift Close · Z-Report', icon: BookOpen },
]

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  const router = useRouter()
  const [role, setRole] = useState<CafeRole>('cashier')
  const [cashier, setCashier] = useState('Team member')
  const [clock, setClock] = useState('')
  const [connected, setConnected] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const tick = () => setClock(new Intl.DateTimeFormat('en-JO', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date()))
    tick(); const interval = window.setInterval(tick, 30_000)
    const check = async () => {
      const db = supabase(); if (!db) { setConnected(false); return }
      const { data: auth } = await db.auth.getUser()
      if (auth.user) {
        const {data:profile}=await db.from('profiles').select('full_name,role').eq('id',auth.user.id).maybeSingle()
        const {data:shift}=await db.from('shifts').select('cashier_name').eq('cashier_id',auth.user.id).is('closed_at',null).maybeSingle()
        setCashier(shift?.cashier_name||profile?.full_name||auth.user.user_metadata?.full_name||auth.user.email?.split('@')[0]||'Cashier')
        if (profile?.role === 'admin') setRole('admin')
      } else if (hasSupabaseConfig && path !== '/login') { router.replace('/login') }
      const { error } = await db.from('products').select('id', { head: true, count: 'exact' })
      setConnected(!error)
    }
    void check()
    const online = () => setConnected(hasSupabaseConfig)
    window.addEventListener('online', online); window.addEventListener('offline', () => setConnected(false))
    return () => { clearInterval(interval); window.removeEventListener('online', online) }
  }, [path, router])

  const focusSearch = useCallback(() => { searchRef.current?.focus() }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'F1') { event.preventDefault(); focusSearch() }
      if (event.key === '?' && !['INPUT', 'TEXTAREA'].includes((event.target as HTMLElement)?.tagName)) setHelpOpen(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focusSearch])

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault()
    if (/order|kitchen|ticket/i.test(query)) window.location.href = '/orders'
    else if (/stock|bean|milk|inventory|ingredient/i.test(query)) window.location.href = '/inventory'
    else if (query) window.location.href = '/pos?search=' + encodeURIComponent(query)
  }

    return <div className="app-frame">
    <aside className="sidebar"><Link className="brand" href="/pos"><span className="brand-mark"><Coffee size={20}/></span><span><strong>HAWAS CAFE</strong><small>POS & OPERATIONS</small></span></Link><div className="nav-caption">WORKSPACE</div><nav className="side-nav">{routes.map(({ href, label, icon: Icon }) => <Link key={href} href={href} className={path === href ? 'nav-link selected' : 'nav-link'}><Icon size={17}/><span>{label}</span></Link>)}{role === 'admin' && <Link href="/owner" className={path === '/owner' ? 'nav-link selected' : 'nav-link'}><BarChart3 size={17}/><span>Owner Reports & Menu</span></Link>}</nav><div className="side-bottom"><div className="cafe-status"><i className={connected ? 'online-dot' : 'offline-dot'}/>{connected ? 'Database connected' : 'Database unavailable'}</div><div className="profile"><span className="avatar">{cashier.split(/\s+/).map(s => s[0]).slice(0, 2).join('').toUpperCase()}</span><span className="profile-copy"><b>{cashier}</b><small>{role === 'admin' ? 'Administrator' : 'Cashier'}</small></span><span className="role-chip">{role}</span></div></div></aside>
    <div className="main-frame"><header className="topbar"><div className="top-brand"><span className="mobile-mark"><Coffee size={17}/></span><b>HAWAS CAFE</b><span className="top-divider"/><span className="cashier-label">{cashier} <i className="role-badge">{role}</i></span></div><div className="top-tools"><time className="live-clock">{clock}</time><span className="connection-pill"><i className={connected ? 'online-dot' : 'offline-dot'}/>{connected ? 'Supabase Online' : 'Supabase Offline'}</span><form className="quick-search" onSubmit={submitSearch}><Search size={15}/><input ref={searchRef} value={query} onChange={e => setQuery(e.target.value)} placeholder="Quick search" aria-label="Quick search"/><kbd>F1</kbd></form><button className="help-button" onClick={() => setHelpOpen(true)} aria-label="Open help and shortcuts"><HelpCircle size={16}/><span>[?]</span></button></div></header><main className="page-content">{children}</main></div>
    {helpOpen && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setHelpOpen(false) }}><section className="help-modal" role="dialog" aria-modal="true" aria-labelledby="help-title"><header className="modal-title-row"><div><span className="overline">HAWAS CAFE · HELP DESK</span><h2 id="help-title">Shortcuts & Troubleshooting</h2></div><button className="icon-button" aria-label="Close help" onClick={() => setHelpOpen(false)}><X size={18}/></button></header><div className="help-columns"><div className="help-box"><h3><Settings2 size={16}/>Keyboard shortcuts</h3><p><kbd>F1</kbd> Focus quick search</p><p><kbd>1–9</kbd> Add menu items in POS</p><p><kbd>F5</kbd> Pay & print active order</p><p><kbd>Esc</kbd> Clear cart after confirmation</p><p><kbd>← / →</kbd> Advance selected kitchen order</p></div><div className="help-box"><h3><ShieldCheck size={16}/>Printer & connection</h3><p>Check the thermal printer power and paper roll, then confirm USB or network connection.</p><p>Open a paid receipt preview and choose Print receipt to open the browser print dialog. Supabase Offline queues paid tickets locally until connection returns.</p><p>Keep the register tab open while queued tickets sync.</p></div></div><p className="modal-foot"><Wifi size={14}/> Hawas Cafe POS · Register support</p></section></div>}
  </div>
}
