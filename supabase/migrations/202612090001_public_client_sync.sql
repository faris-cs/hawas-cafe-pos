-- The Hawas Cafe browser app uses its own staff/admin login rather than Supabase Auth.
-- These client-facing policies expose only the cafe's product catalog and operational orders.
alter table public.orders alter column cashier_id drop not null;
alter table public.orders add column if not exists cashier_name text not null default 'Hawas Team';
insert into public.cafe_settings(key,value) values ('morning_shift_password','2026'),('evening_shift_password','2027'),('owner_security_pin','2026') on conflict(key) do nothing;

drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products for select to anon using (true);
drop policy if exists products_public_write on public.products;
revoke insert, update, delete on public.products from anon;
grant select on public.products to anon;

create or replace function public.save_public_product(p_admin_password text,p_product jsonb)
returns public.products language plpgsql security definer set search_path=public as $$
declare saved public.products;
begin
  if coalesce((select value from public.cafe_settings where key='owner_security_pin'),'2026')<>p_admin_password then raise exception 'Administrator password is incorrect'; end if;
  insert into public.products(id,name,name_ar,category,price_jod,icon,active,shortcut_key,promo_price_jod,promo_active,promo_label_en,promo_label_ar)
  values((p_product->>'id')::uuid,p_product->>'name',nullif(p_product->>'name_ar',''),p_product->>'category',(p_product->>'price_jod')::numeric,coalesce(p_product->>'icon','☕'),coalesce((p_product->>'active')::boolean,true),nullif(p_product->>'shortcut_key',''),nullif(p_product->>'promo_price_jod','')::numeric,coalesce((p_product->>'promo_active')::boolean,false),coalesce(p_product->>'promo_label_en','Daily Offer'),coalesce(p_product->>'promo_label_ar','عرض اليوم'))
  on conflict(id) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,price_jod=excluded.price_jod,icon=excluded.icon,active=excluded.active,shortcut_key=excluded.shortcut_key,promo_price_jod=excluded.promo_price_jod,promo_active=excluded.promo_active,promo_label_en=excluded.promo_label_en,promo_label_ar=excluded.promo_label_ar
  returning * into saved;
  return saved;
end $$;
create or replace function public.delete_public_product(p_admin_password text,p_id text,p_name text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if coalesce((select value from public.cafe_settings where key='owner_security_pin'),'2026')<>p_admin_password then raise exception 'Administrator password is incorrect'; end if;
  if p_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then delete from public.products where id=p_id::uuid; else delete from public.products where name=p_name; end if;
end $$;
grant execute on function public.save_public_product(text,jsonb) to anon;
grant execute on function public.delete_public_product(text,text,text) to anon;
create or replace function public.set_public_cafe_passwords(p_current_admin_password text,p_morning_password text,p_evening_password text,p_new_admin_password text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if coalesce((select value from public.cafe_settings where key='owner_security_pin'),'2026')<>p_current_admin_password then raise exception 'Administrator password is incorrect'; end if;
  if length(p_morning_password)<4 or length(p_evening_password)<4 or length(p_new_admin_password)<4 then raise exception 'Passwords must contain at least 4 characters'; end if;
  insert into public.cafe_settings(key,value) values ('morning_shift_password',p_morning_password),('evening_shift_password',p_evening_password),('owner_security_pin',p_new_admin_password)
  on conflict(key) do update set value=excluded.value,updated_at=now();
end $$;
grant execute on function public.set_public_cafe_passwords(text,text,text,text) to anon;

drop policy if exists orders_public_read on public.orders;
create policy orders_public_read on public.orders for select to anon using (true);
drop policy if exists order_items_public_read on public.order_items;
create policy order_items_public_read on public.order_items for select to anon using (true);
grant select on public.orders, public.order_items to anon;

drop function if exists public.sync_public_sale(uuid,text,public.payment_method,jsonb);
create or replace function public.sync_public_sale(
  p_id uuid,
  p_cashier_name text,
  p_employee_id text,
  p_password text,
  p_payment_method public.payment_method,
  p_items jsonb
) returns setof public.orders
language plpgsql security definer set search_path=public as $$
declare new_order_id uuid; subtotal numeric(12,3); item jsonb;
begin
  if not ((p_employee_id='100' and (select value from public.cafe_settings where key='morning_shift_password')=p_password)
       or (p_employee_id='200' and (select value from public.cafe_settings where key='evening_shift_password')=p_password)
       or (p_employee_id='999' and coalesce((select value from public.cafe_settings where key='owner_security_pin'),'2026')=p_password)) then raise exception 'Cafe account credentials are invalid'; end if;
  select id into new_order_id from public.orders where id=p_id;
  if found then return query select * from public.orders where id=new_order_id; return; end if;
  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Order must contain items'; end if;
  if exists(select 1 from jsonb_array_elements(p_items) l where coalesce((l.value->>'quantity')::integer,0)<=0) then raise exception 'Invalid item quantity'; end if;
  select coalesce(sum((line.value->>'quantity')::integer * case when p.promo_active and p.promo_price_jod is not null and p.promo_price_jod<p.price_jod then p.promo_price_jod else p.price_jod end),0)
    into subtotal from jsonb_array_elements(p_items) line(value)
    join public.products p on p.id=(line.value->>'product_id')::uuid and p.active;
  if subtotal<=0 then raise exception 'No active products in order'; end if;
  insert into public.orders(id,cashier_name,payment_method,subtotal_jod,tax_jod,total_jod)
    values(p_id,coalesce(nullif(p_cashier_name,''),'Hawas Team'),p_payment_method,subtotal,round(subtotal*0.16,3),subtotal+round(subtotal*0.16,3))
    returning id into new_order_id;
  for item in select value from jsonb_array_elements(p_items) loop
    insert into public.order_items(order_id,product_id,quantity,unit_price_jod)
    select new_order_id,p.id,(item->>'quantity')::integer,case when p.promo_active and p.promo_price_jod is not null and p.promo_price_jod<p.price_jod then p.promo_price_jod else p.price_jod end
      from public.products p where p.id=(item->>'product_id')::uuid and p.active;
    if not found then raise exception 'Product unavailable'; end if;
  end loop;
  return query select * from public.orders where id=new_order_id;
end $$;
grant execute on function public.sync_public_sale(uuid,text,text,text,public.payment_method,jsonb) to anon;

drop function if exists public.advance_public_order_status(uuid,public.order_status);
create or replace function public.advance_public_order_status(p_id uuid,p_status public.order_status,p_employee_id text,p_password text)
returns void language plpgsql security definer set search_path=public as $$
declare current_status public.order_status;
begin
  if not ((p_employee_id='100' and (select value from public.cafe_settings where key='morning_shift_password')=p_password)
       or (p_employee_id='200' and (select value from public.cafe_settings where key='evening_shift_password')=p_password)
       or (p_employee_id='999' and coalesce((select value from public.cafe_settings where key='owner_security_pin'),'2026')=p_password)) then raise exception 'Cafe account credentials are invalid'; end if;
  select status into current_status from public.orders where id=p_id for update;
  if not found then raise exception 'Order not found'; end if;
  if not ((current_status='preparing' and p_status in ('preparing','ready')) or (current_status='ready' and p_status in ('ready','completed')) or current_status=p_status) then
    raise exception 'Orders can only advance from Preparing to Ready to Completed';
  end if;
  update public.orders set status=p_status where id=p_id;
end $$;
grant execute on function public.advance_public_order_status(uuid,public.order_status,text,text) to anon;

do $$ begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime') then
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='orders') then alter publication supabase_realtime add table public.orders; end if;
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='order_items') then alter publication supabase_realtime add table public.order_items; end if;
  end if;
end $$;
