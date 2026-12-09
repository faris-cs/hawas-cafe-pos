'use client'

import type { CafeOrder, Material, Product, CafeRole } from '@/lib/types'
import { hasSupabaseConfig, supabase } from '@/lib/supabase'

type Employee = { employeeId: string; password: string; name: string; name_en: string; role: CafeRole }
export type CafeSession = { employeeId: string; name: string; name_en: string; role: CafeRole; openedAt: string; openingCash: number }
type Shift = { id: string; employeeId: string; cashier_name: string; opening_cash_jod: number; opened_at: string; closed_at?: string; counted_cash_jod?: number }
type Sale = CafeOrder & { cashier_name: string; payment_method: string; subtotal_jod: number; tax_jod: number; total_jod: number; shift_id?:string; cloudSynced?:boolean }
type Movement = { id: string; raw_material_id: string; kind: 'restock'|'expense'|'wastage'; quantity_delta: number; unit_cost_jod: number; note: string; created_at: string; shift_id?: string }
type Store = { employees: Employee[]; products: Product[]; materials: Material[]; orders: Sale[]; shifts: Shift[]; movements: Movement[]; recipes:Array<{product_id:string;raw_material_id:string;quantity_per_unit:number}>; ownerPin:string; ownerPassphrase:string; nextOrder: number; pendingProducts:Array<{id:string;name?:string;deleted?:boolean}> }
const DATA_KEY = 'hawas-cafe-store-v1'
const SESSION_KEY = 'hawas-cafe-session-v1'
const CHANGE_EVENT = 'hawas-cafe-store-change'

const defaultEmployees: Employee[] = [
  { employeeId:'100', password:'2026', name:'الشفت الصباحي', name_en:'Morning Shift', role:'cashier' },
  { employeeId:'200', password:'2027', name:'الشفت المسائي', name_en:'Evening Shift', role:'cashier' },
]
const menu: Array<[string,string,string,number,string]> = [
  ['Espresso','إسبريسو','Hot Coffee',1.25,'☕'], ['Americano','أمريكانو','Hot Coffee',1.75,'☕'], ['Cappuccino','كابتشينو','Hot Coffee',2.25,'☕'],
  ['Cafe Latte','كافيه لاتيه','Hot Coffee',2.50,'☕'], ['Spanish Latte','سبانش لاتيه','Hot Coffee',2.75,'☕'], ['Turkish Coffee','قهوة تركية','Hot Coffee',1.50,'☕'],
  ['Hot Chocolate with Marshmallow','شوكولاتة ساخنة مع مارشميلو','Hot Coffee',2.50,'☕'], ['Iced Spanish Latte','سبانش لاتيه مثلج','Iced Drinks',3.00,'❄'],
  ['Iced Americano','أمريكانو مثلج','Iced Drinks',2.00,'❄'], ['Caramel Frappuccino','فرابتشينو كراميل','Iced Drinks',3.25,'❄'],
  ['Pistachio Latte','لاتيه فستق','Iced Drinks',3.50,'❄'], ['Classic Lemon Mint Mojito','موهيتو ليمون ونعناع','Iced Drinks',2.75,'❄'],
  ['Passion Fruit Mojito','موهيتو باشن فروت','Iced Drinks',2.75,'❄'], ['Nutella Milkshake','ميلك شيك نوتيلا','Iced Drinks',3.00,'❄'],
  ['Belgian Waffle','وافل بلجيكي','Desserts & Waffles',3.50,'✦'], ['Nutella Crepe','كريب نوتيلا','Desserts & Waffles',3.25,'✦'],
  ['Mini Pancakes','ميني بان كيك','Desserts & Waffles',3.00,'✦'], ['Fruit Salad with Cream','سلطة فواكه بالقشطة','Desserts & Waffles',2.75,'✦'],
  ['Honey & Nuts','عسل ومكسرات','Desserts & Waffles',2.50,'✦'], ['Dubai Pistachio Kataifi Chocolate','دبي تشوكليت بستاشيو وكنافة','Desserts & Waffles',4.50,'✦'],
]
const defaultProducts = (): Product[] => menu.map(([name,name_ar,category,price_jod,icon],i) => ({ id:`seed-product-${i+1}`, name, name_ar, category, price_jod, icon, active:true, promo_active:false }))
const defaultMaterials: Material[] = [
  {id:'seed-coffee',name:'Coffee beans',unit:'kg',quantity:8,minimum_quantity:2,unit_cost_jod:14,last_restocked_at:null},
  {id:'seed-milk',name:'Fresh milk',unit:'L',quantity:22,minimum_quantity:6,unit_cost_jod:1.1,last_restocked_at:null},
  {id:'seed-cups',name:'Paper cups',unit:'pcs',quantity:300,minimum_quantity:80,unit_cost_jod:0.06,last_restocked_at:null},
  {id:'seed-chocolate',name:'Chocolate sauce',unit:'L',quantity:5,minimum_quantity:1,unit_cost_jod:5.5,last_restocked_at:null},
]
const seed = (): Store => ({ employees:defaultEmployees, products:defaultProducts(), materials:defaultMaterials, orders:[], shifts:[], movements:[], recipes:[], ownerPin:'2026', ownerPassphrase:'', nextOrder:1001, pendingProducts:[] })
let memory: Store | null = null
let syncTimer: number | null = null
let cloudStarted = false
let cloudChannel: ReturnType<NonNullable<ReturnType<typeof supabase>>['channel']> | null = null
let cloudPassword=''

function browser() { return typeof window !== 'undefined' }
function shiftLabel(employeeId: string, language: 'ar'|'en') {
  if (employeeId === '100' || employeeId === '1001') return language === 'ar' ? 'الشفت الصباحي' : 'Morning Shift'
  return language === 'ar' ? 'الشفت المسائي' : 'Evening Shift'
}
function migrateStore(parsed: Partial<Store>): Store {
  const previous=Array.isArray(parsed.employees)?parsed.employees:[]
  const oldMorning=previous.find(person=>person.employeeId==='1001')
  const oldEvening=previous.find(person=>person.employeeId==='1002')
  const morningSource=previous.find(person=>person.employeeId==='100')||oldMorning
  const eveningSource=previous.find(person=>person.employeeId==='200')||oldEvening
  const migratedPassword=(source:Employee|undefined,legacyId:string,oldDefault:string,newDefault:string)=>!source||!source.password?newDefault:source.employeeId===legacyId&&source.password===oldDefault?newDefault:source.password
  const employees=defaultEmployees.map((account,index)=>({...account,password:index===0?migratedPassword(morningSource,'1001','2026','2026'):migratedPassword(eveningSource,'1002','1234','2027')}))
  const idMap=(id:string)=>id==='1001'?'100':id==='1002'?'200':id
  const shifts=(parsed.shifts||[]).map(shift=>{const employeeId=idMap(shift.employeeId);return {...shift,employeeId,cashier_name:employeeId==='100'||employeeId==='200'?shiftLabel(employeeId,'ar'):'Hawas Team'}})
  const shiftById=new Map(shifts.map(shift=>[shift.id,shift]))
  const orders=(parsed.orders||[]).map(order=>({...order,cashier_name:shiftById.get(order.shift_id||'')?.cashier_name||'Hawas Team'}))
  return {...seed(),...parsed,employees,shifts,orders,pendingProducts:Array.isArray(parsed.pendingProducts)?parsed.pendingProducts:[]}
}
function read(): Store {
  if (!browser()) return memory || seed()
  if (memory) return memory
  try {
    const raw = window.localStorage.getItem(DATA_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Store>
      memory = migrateStore(parsed)
    }
  } catch { /* recover from malformed local state with the seeded cafe data */ }
  if (!memory) memory = seed()
  persist(false)
  return memory
}
function persist(emit = true) {
  if (!browser() || !memory) return
  window.localStorage.setItem(DATA_KEY, JSON.stringify(memory))
  if (emit) window.dispatchEvent(new CustomEvent(CHANGE_EVENT))
}
function uuid() { return browser() && 'randomUUID' in crypto ? crypto.randomUUID() : `hawas-${Date.now()}-${Math.random().toString(16).slice(2)}` }
function requestSync() {
  if (!browser() || !hasSupabaseConfig || !navigator.onLine) return
  if (syncTimer) window.clearTimeout(syncTimer)
  syncTimer = window.setTimeout(() => { void syncProducts().then(syncPendingOrders) }, 180)
}
async function syncProducts() {
  const db = supabase(); if (!db) return
  const store=read(); const queue=[...store.pendingProducts]; if(!queue.length)return
  for(const task of queue){
    const product=store.products.find(item=>item.id===task.id)
    if(!cloudPassword)continue
    const result=task.deleted||!product
      ? await db.rpc('delete_public_product',{p_admin_password:cloudPassword,p_id:task.id,p_name:task.name||''})
      : await db.rpc('save_public_product',{p_admin_password:cloudPassword,p_product:toCloudProduct(product)})
    if(!result.error)store.pendingProducts=store.pendingProducts.filter(item=>item.id!==task.id)
  }
  persist(false)
}
function toCloudProduct(p:Product){return {id:p.id,name:p.name,name_ar:p.name_ar||null,category:p.category,price_jod:p.price_jod,icon:p.icon||'☕',active:p.active!==false,shortcut_key:p.shortcut_key||null,promo_price_jod:p.promo_price_jod??null,promo_active:Boolean(p.promo_active),promo_label_en:p.promo_label_en||'Daily Offer',promo_label_ar:p.promo_label_ar||'عرض اليوم'}}
function fromCloudProduct(p:Record<string,unknown>):Product{return {id:String(p.id),name:String(p.name),name_ar:p.name_ar as string|null,category:String(p.category),price_jod:Number(p.price_jod),icon:String(p.icon||'☕'),active:p.active!==false,shortcut_key:p.shortcut_key as string|null,promo_price_jod:p.promo_price_jod==null?null:Number(p.promo_price_jod),promo_active:Boolean(p.promo_active),promo_label_en:p.promo_label_en as string|null,promo_label_ar:p.promo_label_ar as string|null}}
async function loadCloudProducts(){
  const db=supabase();if(!db)return
  const {data,error}=await db.from('products').select('*').order('name')
  if(error){console.warn('Supabase product load failed; using local cache.',error.message);return}
  const store=read();let cloud=(data||[]).map(row=>fromCloudProduct(row as Record<string,unknown>))
  if(!cloud.length){
    const defaults=store.products.map(p=>({...p,id:isUuid(p.id)?p.id:uuid()}))
    if(!cloudPassword)return
    for(const product of defaults){const {error:seedError}=await db.rpc('save_public_product',{p_admin_password:cloudPassword,p_product:toCloudProduct(product)});if(seedError){console.warn('Supabase catalog bootstrap failed; retaining local cache.',seedError.message);return}}
    const seeded=await db.from('products').select('*').order('name');if(seeded.error)return;cloud=(seeded.data||[]).map(row=>fromCloudProduct(row as Record<string,unknown>))
  }
  const cloudByName=new Map(cloud.map(p=>[p.name,p]));
  // The initial schema seeds zero prices; preserve an already configured local catalog once during migration.
  for(const local of store.products){const remote=cloudByName.get(local.name);if(remote&&remote.price_jod===0&&local.price_jod>0&&!store.pendingProducts.some(x=>x.id===local.id)){local.id=remote.id;store.pendingProducts.push({id:remote.id,name:local.name})}}
  const pendingLocal=store.products.filter(p=>store.pendingProducts.some(x=>x.id===p.id&&!x.deleted));
  for(const local of pendingLocal){const remote=cloudByName.get(local.name);if(remote){const oldId=local.id;local.id=remote.id;Object.assign(local,{id:remote.id});store.pendingProducts=store.pendingProducts.map(x=>x.id===oldId?{...x,id:remote.id,name:local.name}:x)}else if(!isUuid(local.id)){const oldId=local.id;local.id=uuid();store.pendingProducts=store.pendingProducts.map(x=>x.id===oldId?{...x,id:local.id,name:local.name}:x)}}
  const cloudNames=new Set(cloud.map(p=>p.name));const pendingIds=new Set(store.pendingProducts.filter(x=>!x.deleted).map(x=>x.id));
  const pending=store.products.filter(p=>pendingIds.has(p.id)&&!cloudNames.has(p.name));
  store.products=[...cloud.map(remote=>{const local=pendingLocal.find(p=>p.name===remote.name);return local?{...local,id:remote.id}:remote}),...pending];persist()
  persist(false);requestSync()
}
function fromCloudOrder(row:Record<string,unknown>):Sale{
 const items=(Array.isArray(row.order_items)?row.order_items:[]) as Array<Record<string,unknown>>
 return {id:String(row.id),order_number:Number(row.order_number),status:row.status as CafeOrder['status'],created_at:String(row.created_at),cashier_name:String(row.cashier_name||'Hawas Team'),payment_method:String(row.payment_method||'cash'),subtotal_jod:Number(row.subtotal_jod||0),tax_jod:Number(row.tax_jod||0),total_jod:Number(row.total_jod||0),shift_id:undefined,cloudSynced:true,order_items:items.map((item,index)=>{const prod=(item.products||{}) as Record<string,unknown>;return {id:String(item.id||`${row.id}-${index}`),quantity:Number(item.quantity),unit_price_jod:Number(item.unit_price_jod),products:{name:String(prod.name||''),name_ar:prod.name_ar as string|null}}})}
}
async function loadCloudOrders(){
 const db=supabase();if(!db)return
 const {data,error}=await db.from('orders').select('*, order_items(*, products(name,name_ar))').order('created_at',{ascending:false})
 if(error){console.warn('Supabase order load failed; using local cache.',error.message);return}
 const store=read();const cloud=(data||[]).map(row=>fromCloudOrder(row as Record<string,unknown>));const cloudIds=new Set(cloud.map(o=>o.id));
 const unsynced=store.orders.filter(o=>!o.cloudSynced&&!cloudIds.has(o.id));store.orders=[...cloud,...unsynced];store.nextOrder=Math.max(store.nextOrder,...store.orders.map(o=>o.order_number+1),1001);persist()
}
async function syncPendingOrders(){
 const db=supabase();if(!db||!navigator.onLine)return
 for(const order of read().orders.filter(item=>!item.cloudSynced)){
   const items=order.order_items.map(item=>{const product=read().products.find(p=>p.name===(item.products?.name||''));return product&&isUuid(product.id)?{product_id:product.id,quantity:item.quantity}:null}).filter(Boolean)
   if(!items.length||items.length!==order.order_items.length)continue
   const actor=getSession();if(!actor||!cloudPassword)continue
   const {data,error}=await db.rpc('sync_public_sale',{p_id:order.id,p_cashier_name:order.cashier_name,p_employee_id:actor.employeeId,p_password:cloudPassword,p_payment_method:order.payment_method,p_items:items})
   if(error){console.warn('Supabase order sync deferred; keeping order in local outbox.',error.message);continue}
   const result=Array.isArray(data)?data[0]:data;const found=read().orders.find(item=>item.id===order.id);if(found){found.order_number=Number(result?.order_number||found.order_number);found.cloudSynced=true;persist()}
 }
}
async function refreshCloud(){await Promise.all([loadCloudProducts(),loadCloudOrders()]);await syncPendingOrders()}
export function initializeStorage() {
  read();if(!hasSupabaseConfig||!browser())return
  cloudPassword ||= sessionStorage.getItem('hawas-cafe-cloud-password')||''
  if(!cloudStarted){cloudStarted=true;void refreshCloud();const db=supabase();if(db){cloudChannel=db.channel('hawas-cafe-live-sync').on('postgres_changes',{event:'*',schema:'public',table:'products'},()=>{void loadCloudProducts()}).on('postgres_changes',{event:'*',schema:'public',table:'orders'},()=>{void loadCloudOrders()}).on('postgres_changes',{event:'*',schema:'public',table:'order_items'},()=>{void loadCloudOrders()}).subscribe(status=>{if(status==='SUBSCRIBED')void refreshCloud()})}window.addEventListener('online',requestSync)}
  requestSync()
}
function isUuid(value:string){return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)}
export function subscribeStorage(listener: () => void) {
  if (!browser()) return () => {}
  const storageListener = (event: StorageEvent) => { if (event.key === DATA_KEY) { memory = null; listener() } }
  window.addEventListener(CHANGE_EVENT, listener)
  window.addEventListener('storage', storageListener)
  return () => { window.removeEventListener(CHANGE_EVENT, listener); window.removeEventListener('storage', storageListener) }
}
export function getSession(): CafeSession | null {
  if (!browser()) return null
  try {
    const session=JSON.parse(localStorage.getItem(SESSION_KEY)||'null') as CafeSession|null
    if(!session)return null
    const employeeId=session.employeeId==='1001'?'100':session.employeeId==='1002'?'200':session.employeeId
    if(employeeId==='999'&&session.role==='admin') return {...session,employeeId,name:'المدير',name_en:'Owner',role:'admin'}
    const employee=read().employees.find(account=>account.employeeId===employeeId)
    if(!employee)return null
    const migrated={...session,employeeId,name:employee.name,name_en:employee.name_en,role:'cashier' as CafeRole}
    if(employeeId!==session.employeeId||session.name!==employee.name||session.name_en!==employee.name_en||session.role!=='admin')localStorage.setItem(SESSION_KEY,JSON.stringify(migrated))
    return migrated
  } catch { return null }
}
export function signInEmployee(employeeId: string, password: string, openingCash = 0): CafeSession | null {
  const db = read(); const employee = db.employees.find(person => person.employeeId === employeeId.trim() && person.password === password)
  if (!employee || employee.role!=='cashier' || !Number.isFinite(Number(openingCash)) || Number(openingCash)<0) return null
  const session: CafeSession = { employeeId:employee.employeeId, name:employee.name, name_en:employee.name_en, role:employee.role, openedAt:new Date().toISOString(), openingCash:Number(openingCash)||0 }
  localStorage.setItem(SESSION_KEY,JSON.stringify(session))
  cloudPassword=password; if(browser())sessionStorage.setItem('hawas-cafe-cloud-password',password)
  startShift(session, session.openingCash)
  return session
}
export function signInAdmin(employeeId:string,password:string):CafeSession|null {
  const db=read(); if(employeeId.trim()!=='999'||password!==db.ownerPin)return null
  const session:CafeSession={employeeId:'999',name:'المدير',name_en:'Owner',role:'admin',openedAt:new Date().toISOString(),openingCash:0}
  localStorage.setItem(SESSION_KEY,JSON.stringify(session));cloudPassword=password;if(browser())sessionStorage.setItem('hawas-cafe-cloud-password',password);return session
}
export function signOut() { if (browser()) {localStorage.removeItem(SESSION_KEY);sessionStorage.removeItem('hawas-cafe-cloud-password')}cloudPassword=''; window.dispatchEvent(new CustomEvent(CHANGE_EVENT)) }
export function getProducts(includeInactive = false) { return read().products.filter(p => includeInactive || p.active !== false) }
export function saveProduct(input: Partial<Product> & Pick<Product,'name'|'category'|'price_jod'>) {
  const db=read(); const product: Product = { id:input.id||uuid(), name:input.name, name_ar:input.name_ar||null, category:input.category, price_jod:Number(input.price_jod), icon:input.icon||'☕', active:input.active!==false, promo_active:Boolean(input.promo_active), promo_price_jod:input.promo_price_jod??null, promo_label_en:input.promo_label_en||'Daily Offer', promo_label_ar:input.promo_label_ar||'عرض اليوم', shortcut_key:input.shortcut_key||null }
  const index=db.products.findIndex(p=>p.id===product.id); if(index<0) db.products.unshift(product); else db.products[index]=product
  db.pendingProducts=db.pendingProducts.filter(item=>item.id!==product.id);db.pendingProducts.push({id:product.id,name:product.name})
  persist(); requestSync(); return product
}
export function deleteProduct(id:string) { const store=read();const product=store.products.find(item=>item.id===id);store.products=store.products.filter(item=>item.id!==id);store.recipes=store.recipes.filter(item=>item.product_id!==id);store.pendingProducts=store.pendingProducts.filter(item=>item.id!==id);store.pendingProducts.push({id,name:product?.name,deleted:true});persist();requestSync() }
export function updateProduct(id:string, changes:Partial<Product>) { const store=read();const p=store.products.find(item=>item.id===id); if(!p)return null; Object.assign(p,changes);store.pendingProducts=store.pendingProducts.filter(item=>item.id!==id);store.pendingProducts.push({id,name:p.name});persist(); requestSync(); return p }
export function deactivateProduct(id:string) { return updateProduct(id,{active:false}) }
export function getMaterials() { return read().materials }
export function saveMaterial(input:Omit<Material,'id'|'last_restocked_at'> & {id?:string}) { const store=read();const item:Material={...input,id:input.id||uuid(),last_restocked_at:null};store.materials.unshift(item);persist();return item }
export function getOrders() { return read().orders }
export function getShifts() { return read().shifts }
export function getRecipeLinks() { return read().recipes }
export function saveRecipeLink(product_id:string,raw_material_id:string,quantity_per_unit:number) { const store=read(); store.recipes=store.recipes.filter(r=>r.product_id!==product_id); store.recipes.push({product_id,raw_material_id,quantity_per_unit}); persist() }
export function verifyOwnerPin(pin:string) { return read().ownerPin===pin && getSession()?.role==='admin' }
export function getShiftCredentials() { return read().employees.filter(employee=>employee.employeeId==='100'||employee.employeeId==='200').map(({employeeId,password,name,name_en})=>({employeeId,password,name,name_en})) }
export function getOwnerSecurity() { const store=read(); return {pin:store.ownerPin,hasPassphrase:Boolean(store.ownerPassphrase)} }
export function saveShiftCredentials(morningPassword:string,eveningPassword:string,ownerPin:string,passphrase='') {
  const store=read();const previousOwnerPin=store.ownerPin; const morning=store.employees.find(employee=>employee.employeeId==='100');const evening=store.employees.find(employee=>employee.employeeId==='200')
  if(!morning||!evening) return false
  morning.password=morningPassword;evening.password=eveningPassword;store.ownerPin=ownerPin;if(passphrase)store.ownerPassphrase=passphrase
  persist()
  const db=supabase()
  if(db){void db.rpc('set_public_cafe_passwords',{p_current_admin_password:cloudPassword||previousOwnerPin,p_morning_password:morningPassword,p_evening_password:eveningPassword,p_new_admin_password:ownerPin}).then(({error})=>{if(error)console.warn('Supabase password sync failed.',error.message);else{cloudPassword=ownerPin;if(browser())sessionStorage.setItem('hawas-cafe-cloud-password',ownerPin)}})}
  return true
}
export function saveOwnerSecurity(pin:string,passphrase='') { return saveShiftCredentials(getShiftCredentials().find(account=>account.employeeId==='100')?.password||'2026',getShiftCredentials().find(account=>account.employeeId==='200')?.password||'2027',pin,passphrase) }
export function verifyOwnerCredentials(pin:string,_passphrase='') { const s=read(); return s.ownerPin===pin && getSession()?.role==='admin' }
export function getMovements() { return read().movements }
export function getCurrentShift() { const session=getSession(); return session ? read().shifts.find(s=>s.employeeId===session.employeeId&&!s.closed_at)||null : null }
export function startShift(session=getSession(), openingCash=0) {
  if(!session)return null
  const store=read(); const active=store.shifts.find(s=>s.employeeId===session.employeeId&&!s.closed_at); if(active)return active
  const shift:Shift={id:uuid(),employeeId:session.employeeId,cashier_name:shiftLabel(session.employeeId,'ar'),opening_cash_jod:Number(openingCash)||0,opened_at:new Date().toISOString()}
  store.shifts.unshift(shift); persist(); return shift
}
export function createSale(lines:Array<{product:Product;quantity:number}>,paymentMethod:string) {
  const store=read(); for(const line of lines){for(const recipe of store.recipes.filter(item=>item.product_id===line.product.id)){const material=store.materials.find(item=>item.id===recipe.raw_material_id);if(material)material.quantity=Math.max(0,Number(material.quantity)-recipe.quantity_per_unit*line.quantity)}} const sum=lines.reduce((n,line)=>n+Number(line.product.promo_active&&Number(line.product.promo_price_jod)>0&&Number(line.product.promo_price_jod)<Number(line.product.price_jod)?line.product.promo_price_jod:line.product.price_jod)*line.quantity,0)
  const subtotal=Number(sum.toFixed(3)); const tax=Number((subtotal*.16).toFixed(3)); const now=new Date().toISOString(); const orderNumber=store.nextOrder++
  const sale:Sale={id:uuid(),shift_id:getCurrentShift()?.id,order_number:orderNumber,status:'preparing',created_at:now,cashier_name:getSession()?.name||'',payment_method:paymentMethod,subtotal_jod:subtotal,tax_jod:tax,total_jod:subtotal+tax,order_items:lines.map((line,i)=>({id:`${orderNumber}-${i}`,quantity:line.quantity,unit_price_jod:Number(line.product.promo_active&&Number(line.product.promo_price_jod)>0&&Number(line.product.promo_price_jod)<Number(line.product.price_jod)?line.product.promo_price_jod:line.product.price_jod),products:{name:line.product.name,name_ar:line.product.name_ar||null}}))}
  store.orders.unshift(sale); persist(); requestSync(); return sale
}
export function updateOrderStatus(id:string,status:CafeOrder['status']) { const order=read().orders.find(o=>o.id===id); if(order){order.status=status;persist();const db=supabase();const actor=getSession();if(db&&order.cloudSynced&&actor&&cloudPassword)void db.rpc('advance_public_order_status',{p_id:id,p_status:status,p_employee_id:actor.employeeId,p_password:cloudPassword}).then(({error})=>{if(error)console.warn('Supabase order status update failed.',error.message)})} }
export function closeCurrentShift(countedCash:number) { const shift=getCurrentShift(); if(!shift)return null; shift.closed_at=new Date().toISOString(); shift.counted_cash_jod=countedCash; persist(); return shift }
export function recordMovement(materialId:string,quantity:number,kind:Movement['kind'],note:string) {
  const store=read(); const material=store.materials.find(m=>m.id===materialId); if(!material||quantity<=0)return null
  const delta=kind==='restock'?quantity:-quantity; material.quantity=Math.max(0,Number(material.quantity)+delta); material.last_restocked_at=kind==='restock'?new Date().toISOString():material.last_restocked_at
  const movement:Movement={id:uuid(),raw_material_id:materialId,kind,quantity_delta:delta,unit_cost_jod:Number(material.unit_cost_jod),note,created_at:new Date().toISOString(),shift_id:getCurrentShift()?.id}; store.movements.unshift(movement); persist(); return movement
}
export function getShiftSummary(shiftId:string) {
  const store=read(); const sales=store.orders.filter(o=>(o as Sale & {shift_id?:string}).shift_id===shiftId&&o.payment_method==='cash').reduce((n,o)=>n+o.total_jod,0)
  const expenses=store.movements.filter(m=>m.shift_id===shiftId&&m.kind!=='restock').reduce((n,m)=>n+Math.abs(m.quantity_delta)*m.unit_cost_jod,0)
  return {cashSales:sales,cashExpenses:expenses}
}
