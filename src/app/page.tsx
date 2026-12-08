'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { getSession } from '@/lib/storage'
export default function Home(){const router=useRouter();useEffect(()=>{const session=getSession();router.replace(session?(session.role==='admin'?'/owner':'/pos'):'/login')},[router]);return <div className="page-loading">جارٍ تجهيز مساحة العمل…</div>}
