-- The Hawas Cafe browser app uses its own staff/admin login rather than Supabase Auth.
-- These client-facing policies expose only the cafe's product catalog and operational orders.
alter table public.orders alter column cashier_id drop not null;
alter table public.orders add column if not exists cashier_name text not null default 'Hawas Team';

drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products for select to anon using (true);
drop policy if exists products_public_write on public.products;
create policy products_public_write on public.products for all to anon using (true) with check (true);
grant select, insert, update, delete on public.products to anon;

drop policy if exists orders_public_read on public.orders;
create policy orders_public_read on public.orders for select to anon using (true);
drop policy if exists order_items_public_read on public.order_items;
create policy order_items_public_read on public.order_items for select to anon using (true);
grant select on public.orders, public.order_items to anon;

create or replace function public.sync_public_sale(
  p_id uuid,
  p_cashier_name text,
  p_payment_method public.payment_method,
  p_items jsonb
) returns setof public.orders
language plpgsql security definer set search_path=public as $$
declare new_order_id uuid; subtotal numeric(12,3); item jsonb;
begin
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
grant execute on function public.sync_public_sale(uuid,text,public.payment_method,jsonb) to anon;

create or replace function public.advance_public_order_status(p_id uuid,p_status public.order_status)
returns void language plpgsql security definer set search_path=public as $$
declare current_status public.order_status;
begin
  select status into current_status from public.orders where id=p_id for update;
  if not found then raise exception 'Order not found'; end if;
  if not ((current_status='preparing' and p_status in ('preparing','ready')) or (current_status='ready' and p_status in ('ready','completed')) or current_status=p_status) then
    raise exception 'Orders can only advance from Preparing to Ready to Completed';
  end if;
  update public.orders set status=p_status where id=p_id;
end $$;
grant execute on function public.advance_public_order_status(uuid,public.order_status) to anon;

do $$ begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime') then
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='orders') then alter publication supabase_realtime add table public.orders; end if;
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='order_items') then alter publication supabase_realtime add table public.order_items; end if;
  end if;
end $$;
