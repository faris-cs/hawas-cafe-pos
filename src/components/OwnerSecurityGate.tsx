'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { LockKeyhole, ShieldCheck } from 'lucide-react'
import { useLanguage } from '@/lib/i18n'
import { getSession, subscribeStorage, verifyOwnerCredentials } from '@/lib/storage'

const LockContext=createContext<()=>void>(()=>{})
export const useOwnerLock=()=>useContext(LockContext)
export function OwnerSecurityGate({children}:{children:React.ReactNode}){
 const {language}=useLanguage();const ar=language==='ar';const text=(en:string,arabic:string)=>ar?arabic:en
 const [checked,setChecked]=useState(false);const [authorized,setAuthorized]=useState(false);const [unlocked,setUnlocked]=useState(false);const [pin,setPin]=useState('');const [error,setError]=useState('')
 useEffect(()=>{const check=()=>{const session=getSession();setAuthorized(session?.role==='admin');setUnlocked(session?.role==='admin');setChecked(true)};check();return subscribeStorage(check)},[])
 const lock=()=>{setUnlocked(false);setPin('');setError('')}
 function unlock(e:React.FormEvent){e.preventDefault();if(verifyOwnerCredentials(pin)){setUnlocked(true);setPin('');setError('')}else setError(text('Password is incorrect.','كلمة المرور غير صحيحة.'))}
 if(!checked)return <div className="page-loading">{text('Preparing your workspace…','جارٍ تجهيز مساحة العمل…')}</div>
 if(!authorized)return <div className="panel empty-state owner-denied"><ShieldCheck size={28}/><h2>{text('Admin access required','يتطلب الدخول صلاحية المدير')}</h2><p>{text('Sign in with the Admin / Owner login mode to open this workspace.','سجّل الدخول من وضع المدير لفتح مساحة الإدارة.')}</p></div>
 return <LockContext.Provider value={lock}>{unlocked?children:<main className="owner-vault-wrap"><form className="owner-vault" onSubmit={unlock}><div className="vault-mark"><LockKeyhole size={23}/></div><span className="overline">Hawas Cafe · Admin</span><h1>{text('Admin Dashboard locked','لوحة الإدارة مقفلة')}</h1><p>{text('Enter the Admin password to continue.','أدخل كلمة مرور المدير للمتابعة.')}</p><label className="vault-label" htmlFor="admin-pin">{text('Admin password','كلمة مرور المدير')}</label><input id="admin-pin" className="vault-pin" type="password" autoFocus required value={pin} onChange={e=>setPin(e.target.value)} autoComplete="current-password"/>{error&&<div role="alert" className="vault-error">{error}</div>}<button className="btn btn-primary vault-submit"><ShieldCheck size={15}/>{text('Unlock Panel','فتح اللوحة')}</button></form></main>}</LockContext.Provider>
}
