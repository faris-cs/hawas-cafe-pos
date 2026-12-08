alter table public.products
  add column if not exists name_ar text,
  add column if not exists shortcut_key text check (shortcut_key is null or shortcut_key ~ '^[1-9]$'),
  add column if not exists promo_price_jod numeric(12,3) check (promo_price_jod is null or promo_price_jod >= 0),
  add column if not exists promo_active boolean not null default false,
  add column if not exists promo_label_en text not null default 'Daily Offer',
  add column if not exists promo_label_ar text not null default 'عرض اليوم';

do $$ begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='products') then
    alter publication supabase_realtime add table public.products;
  end if;
end $$;

-- Owner secrets are only checked and changed through these security-definer functions.
drop policy if exists cafe_authenticated_read on public.cafe_settings;
create policy cafe_settings_safe_read on public.cafe_settings for select to authenticated
  using (key not in ('owner_security_pin','owner_master_passphrase'));
drop policy if exists settings_admin_write on public.cafe_settings;
create policy settings_admin_insert on public.cafe_settings for insert to authenticated
  with check (public.is_cafe_admin());
create policy settings_admin_update on public.cafe_settings for update to authenticated
  using (public.is_cafe_admin()) with check (public.is_cafe_admin());
create policy settings_admin_delete on public.cafe_settings for delete to authenticated
  using (public.is_cafe_admin());

create or replace function public.verify_owner_access(p_pin text, p_passphrase text default '')
returns boolean language plpgsql security definer set search_path=public as $$
declare stored_pin text; stored_phrase text;
begin
  if auth.uid() is null or not public.is_cafe_admin() then return false; end if;
  select value into stored_pin from public.cafe_settings where key='owner_security_pin';
  select value into stored_phrase from public.cafe_settings where key='owner_master_passphrase';
  return coalesce(stored_pin,'2026') = p_pin
    and (coalesce(stored_phrase,'') = '' or coalesce(stored_phrase,'') = p_passphrase);
end $$;

create or replace function public.set_owner_security(p_pin text, p_passphrase text default null)
returns void language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null or not public.is_cafe_admin() then raise exception 'Administrator access required'; end if;
  if p_pin !~ '^([0-9]{4}|[0-9]{5}|[0-9]{6})$' then raise exception 'PIN must contain 4 to 6 digits'; end if;
  insert into public.cafe_settings(key,value) values ('owner_security_pin',p_pin)
    on conflict(key) do update set value=excluded.value,updated_at=now();
  if p_passphrase is not null then
    if length(p_passphrase) > 120 then raise exception 'Passphrase is too long'; end if;
    insert into public.cafe_settings(key,value) values ('owner_master_passphrase',p_passphrase)
      on conflict(key) do update set value=excluded.value,updated_at=now();
  end if;
end $$;

grant execute on function public.verify_owner_access(text,text) to authenticated;
grant execute on function public.set_owner_security(text,text) to authenticated;

create or replace function public.create_sale(p_shift_id uuid, p_payment_method public.payment_method, p_items jsonb, p_idempotency_key uuid default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare order_id uuid; subtotal numeric(12,3); tax numeric(12,3); item jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_shift_id is null or not exists(select 1 from public.shifts where id=p_shift_id and cashier_id=auth.uid() and closed_at is null) then raise exception 'Open cashier shift required'; end if;
  if p_idempotency_key is not null then
    select id into order_id from public.orders where idempotency_key=p_idempotency_key and cashier_id=auth.uid();
    if found then return order_id; end if;
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Order must contain items'; end if;
  select coalesce(sum((line.value->>'quantity')::integer * case when prod.promo_active and prod.promo_price_jod is not null and prod.promo_price_jod < prod.price_jod then prod.promo_price_jod else prod.price_jod end),0)
    into subtotal from jsonb_array_elements(p_items) as line(value)
    join public.products prod on prod.id = (line.value->>'product_id')::uuid and prod.active;
  if subtotal <= 0 then raise exception 'No valid active products in order'; end if;
  tax := round(subtotal * 0.16, 3);
  insert into public.orders(idempotency_key,shift_id,cashier_id,payment_method,subtotal_jod,tax_jod,total_jod)
    values(p_idempotency_key,p_shift_id,auth.uid(),p_payment_method,subtotal,tax,subtotal+tax) returning id into order_id;
  for item in select value from jsonb_array_elements(p_items) loop
    insert into public.order_items(order_id,product_id,quantity,unit_price_jod)
    select order_id, p.id, (item->>'quantity')::integer,
      case when p.promo_active and p.promo_price_jod is not null and p.promo_price_jod < p.price_jod then p.promo_price_jod else p.price_jod end
    from public.products p where p.id=(item->>'product_id')::uuid and p.active;
    if not found then raise exception 'Product unavailable'; end if;
  end loop;
  return order_id;
end $$;
