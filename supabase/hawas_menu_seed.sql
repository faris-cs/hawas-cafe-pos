-- Hawas Cafe menu catalog. Prices intentionally remain 0 until an admin
-- enters the cafe's verified price list. This seed creates no sales or shifts.
update public.products set active = false where name not in (
  'Espresso','Americano','Cappuccino','Cafe Latte','Spanish Latte','Turkish Coffee','Hot Chocolate with Marshmallow',
  'Iced Spanish Latte','Iced Americano','Caramel Frappuccino','Pistachio Latte','Classic Lemon Mint Mojito','Passion Fruit Mojito','Nutella Milkshake',
  'Belgian Waffle','Nutella Crepe','Mini Pancakes','Fruit Salad with Cream','Honey & Nuts','Dubai Pistachio Kataifi Chocolate'
);

insert into public.products(name, category, price_jod, icon) values
  ('Espresso', 'Hot Coffee', 0.000, '☕'),
  ('Americano', 'Hot Coffee', 0.000, '☕'),
  ('Cappuccino', 'Hot Coffee', 0.000, '☕'),
  ('Cafe Latte', 'Hot Coffee', 0.000, '☕'),
  ('Spanish Latte', 'Hot Coffee', 0.000, '☕'),
  ('Turkish Coffee', 'Hot Coffee', 0.000, '☕'),
  ('Hot Chocolate with Marshmallow', 'Hot Coffee', 0.000, '☕'),
  ('Iced Spanish Latte', 'Iced & Cold', 0.000, '❄'),
  ('Iced Americano', 'Iced & Cold', 0.000, '❄'),
  ('Caramel Frappuccino', 'Iced & Cold', 0.000, '❄'),
  ('Pistachio Latte', 'Iced & Cold', 0.000, '❄'),
  ('Classic Lemon Mint Mojito', 'Iced & Cold', 0.000, '❄'),
  ('Passion Fruit Mojito', 'Iced & Cold', 0.000, '❄'),
  ('Nutella Milkshake', 'Iced & Cold', 0.000, '❄'),
  ('Belgian Waffle', 'Desserts & Waffles', 0.000, '✦'),
  ('Nutella Crepe', 'Desserts & Waffles', 0.000, '✦'),
  ('Mini Pancakes', 'Desserts & Waffles', 0.000, '✦'),
  ('Fruit Salad with Cream', 'Desserts & Waffles', 0.000, '✦'),
  ('Honey & Nuts', 'Desserts & Waffles', 0.000, '✦'),
  ('Dubai Pistachio Kataifi Chocolate', 'Desserts & Waffles', 0.000, '✦')
on conflict (name) do update
set category = excluded.category,
    icon = excluded.icon,
    active = true;
