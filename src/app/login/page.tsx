'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Coffee, KeyRound, LogIn } from 'lucide-react'
import { hasSupabaseConfig, supabase } from '@/lib/supabase'

export default function LoginPage(){const router=useRouter();const [email,setEmail]=useState('');const [password,setPassword]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('')
  async function submit(event:React.FormEvent){event.preventDefault();setError('');const db=supabase();if(!db){setError('Configure the Supabase URL and anon key to sign in.');return}setBusy(true);const {error:authError}=await db.auth.signInWithPassword({email:email.trim(),password});if(authError)setError(authError.message);else router.replace('/pos');setBusy(false)}
  return <main className="auth-wrap"><section className="panel auth-card"><div className="auth-brand-icon"><Coffee size={25}/></div><div className="overline">HAWAS CAFE · TEAM REGISTER</div><h1>Welcome back</h1><p className="muted">Sign in with your cafe account to open the register.</p>{!hasSupabaseConfig&&<div className="auth-warning">Supabase is not configured. Add the environment values from <code>.env.example</code>.</div>}<form onSubmit={submit} className="form-stack"><div className="field"><label htmlFor="email">Email address</label><input id="email" type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@hawascafe.com"/></div><div className="field"><label htmlFor="password">Password</label><input id="password" type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password"/></div>{error&&<p className="form-error-text" role="alert">{error}</p>}<button className="btn btn-primary" disabled={busy||!hasSupabaseConfig}><LogIn size={14}/>{busy?'Signing in…':'Sign in to POS'}</button></form><div className="auth-foot"><KeyRound size={13}/> Cafe accounts are provisioned by a Hawas Cafe administrator.</div></section></main>
}
