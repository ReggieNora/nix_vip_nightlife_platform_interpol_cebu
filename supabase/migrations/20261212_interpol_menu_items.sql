-- =============================================================================
-- Nix VIP Nightlife Platform — Interpol Cebu Real Menu & Assets Migration
-- Creates public.menu_items, public SELECT RLS, public `menu-assets` storage
-- bucket, and seeds Interpol Cebu's complete real menu (idempotent upsert).
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. PUBLIC.MENU_ITEMS TABLE
-- -----------------------------------------------------------------------------
create table if not exists public.menu_items (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  category text not null,
  bottle_price numeric(12, 2) not null default 0,
  shot_price numeric(12, 2),
  variants jsonb,
  image_url text not null,
  is_available boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.menu_items add column if not exists slug text;
alter table public.menu_items add column if not exists name text;
alter table public.menu_items add column if not exists category text;
alter table public.menu_items add column if not exists bottle_price numeric(12, 2) not null default 0;
alter table public.menu_items add column if not exists shot_price numeric(12, 2);
alter table public.menu_items add column if not exists variants jsonb;
alter table public.menu_items add column if not exists image_url text not null default '/menu/grey-goose.png';
alter table public.menu_items add column if not exists is_available boolean not null default true;
alter table public.menu_items add column if not exists sort_order integer not null default 0;
alter table public.menu_items add column if not exists created_at timestamptz not null default now();

create unique index if not exists idx_menu_items_slug on public.menu_items (slug);
create index if not exists idx_menu_items_category_sort on public.menu_items (category, sort_order);

-- -----------------------------------------------------------------------------
-- 2. ROW LEVEL SECURITY (Public SELECT for Guest Web, Staff POS & Bar Display)
-- -----------------------------------------------------------------------------
alter table public.menu_items enable row level security;

drop policy if exists "Public read menu_items" on public.menu_items;
create policy "Public read menu_items"
  on public.menu_items
  for select
  to anon, authenticated
  using (true);

-- -----------------------------------------------------------------------------
-- 3. PUBLIC STORAGE BUCKET: `menu-assets`
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'menu-assets',
  'menu-assets',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public read menu-assets objects" on storage.objects;
create policy "Public read menu-assets objects"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'menu-assets');

-- -----------------------------------------------------------------------------
-- 4. SEED INTERPOL CEBU COMPLETE MENU (Idempotent Upsert by `slug`)
-- -----------------------------------------------------------------------------
insert into public.menu_items
  (slug, name, category, bottle_price, shot_price, variants, image_url, is_available, sort_order)
values
  -- 1. Whisky
  ('bushmills-original', 'Bushmills Original', 'whisky', 2000, null, null, '/menu/jw-black.png', true, 1),
  ('johnnie-walker-black', 'Johnnie Walker Black', 'whisky', 2800, 350, null, '/menu/jw-black.png', true, 2),
  ('jw-double-black', 'JW Double Black', 'whisky', 3500, null, null, '/menu/jw-black.png', true, 3),
  ('johnnie-walker-gold', 'Johnnie Walker Gold', 'whisky', 5000, null, null, '/menu/jw-gold.png', true, 4),
  ('johnnie-walker-blue', 'Johnnie Walker Blue', 'whisky', 16900, null, null, '/menu/jw-blue.png', true, 5),
  ('jw-blue-dragon', 'JW Blue Dragon', 'whisky', 30000, null, null, '/menu/jw-blue.png', true, 6),
  ('jw-xr-21', 'JW XR 21', 'whisky', 16000, null, null, '/menu/jw-gold.png', true, 7),
  ('chivas-regal-12y', 'Chivas Regal 12Y', 'whisky', 2500, 350, null, '/menu/chivas-12.png', true, 8),
  ('dewars-12y', 'Dewar''s 12Y', 'whisky', 3000, null, null, '/menu/chivas-12.png', true, 9),
  ('jw-black-ruby', 'JW Black Ruby', 'whisky', 5000, null, null, '/menu/jw-black.png', true, 10),

  -- 2. Scotch Whisky
  ('glenfiddich-12y', 'Glenfiddich 12Y', 'scotch', 5500, null, null, '/menu/macallan-12.png', true, 11),
  ('glenlivet-12y', 'Glenlivet 12Y', 'scotch', 5500, null, null, '/menu/macallan-12.png', true, 12),
  ('macallan-fine-oak-12y', 'Macallan Fine Oak 12Y', 'scotch', 14000, null, null, '/menu/macallan-12.png', true, 13),
  ('macallan-fine-oak-18y', 'Macallan Fine Oak 18Y', 'scotch', 49900, null, null, '/menu/macallan-12.png', true, 14),
  ('singleton-12y', 'Singleton 12Y', 'scotch', 4200, null, null, '/menu/macallan-12.png', true, 15),

  -- 3. Bourbon
  ('jack-daniels', 'Jack Daniel''s', 'bourbon', 2500, 300, null, '/menu/jack-daniels.png', true, 16),
  ('jim-beam', 'Jim Beam', 'bourbon', 2400, null, null, '/menu/jack-daniels.png', true, 17),

  -- 4. Tequila
  ('jose-cuervo-especial-reposado', 'Jose Cuervo Especial Reposado', 'tequila', 2000, 250, null, '/menu/don-julio-1942.png', true, 18),
  ('jose-cuervo-especial-silver', 'Jose Cuervo Especial Silver', 'tequila', 2500, null, null, '/menu/patron-silver.png', true, 19),
  ('jose-cuervo-tradicional-reposado', 'Jose Cuervo Tradicional Reposado', 'tequila', 3250, null, null, '/menu/don-julio-1942.png', true, 20),
  ('jose-cuervo-tradicional-silver', 'Jose Cuervo Tradicional Silver', 'tequila', 3200, null, null, '/menu/patron-silver.png', true, 21),
  ('1800-cristalino', '1800 Cristalino', 'tequila', 6300, null, null, '/menu/patron-silver.png', true, 22),
  ('1800-anejo', '1800 Añejo', 'tequila', 5500, null, null, '/menu/don-julio-1942.png', true, 23),
  ('1800-reposado', '1800 Reposado', 'tequila', 3500, null, null, '/menu/don-julio-1942.png', true, 24),
  ('1800-blanco', '1800 Blanco', 'tequila', 3300, null, null, '/menu/patron-silver.png', true, 25),
  ('maestro-dobel-diamante', 'Maestro Dobel Diamante', 'tequila', 8800, null, null, '/menu/patron-silver.png', true, 26),
  ('400-conejos-joven-mezcal', '400 Conejos Joven Mezcal', 'tequila', 5000, null, null, '/menu/patron-silver.png', true, 27),
  ('clase-azul-plata', 'Clase Azul Plata', 'tequila', 24000, null, null, '/menu/clase-azul-reposado.png', true, 28),
  ('clase-azul-reposado', 'Clase Azul Reposado', 'tequila', 26000, null, null, '/menu/clase-azul-reposado.png', true, 29),
  ('818-reposado', '818 Reposado', 'tequila', 8500, null, null, '/menu/don-julio-1942.png', true, 30),
  ('patron-anejo', 'Patrón Añejo', 'tequila', 7900, null, null, '/menu/patron-silver.png', true, 31),
  ('patron-reposado', 'Patrón Reposado', 'tequila', 7500, null, null, '/menu/patron-silver.png', true, 32),
  ('patron-silver', 'Patrón Silver', 'tequila', 7000, null, null, '/menu/patron-silver.png', true, 33),
  ('patron-el-cielo', 'Patrón El Cielo', 'tequila', 18000, null, null, '/menu/patron-silver.png', true, 34),
  ('cazadores-reposado', 'Cazadores Reposado', 'tequila', 3000, null, null, '/menu/don-julio-1942.png', true, 35),
  ('mojitos-gold', 'Mojitos Gold', 'tequila', 850, null, null, '/menu/don-julio-1942.png', true, 36),
  ('don-julio-1942', 'Don Julio 1942', 'tequila', 20000, null, null, '/menu/don-julio-1942.png', true, 37),
  ('volcan-xa', 'Volcán X.A', 'tequila', 31000, null, null, '/menu/clase-azul-reposado.png', true, 38),
  ('tequila-mandala', 'Tequila Mandala', 'tequila', 17000, null, null, '/menu/clase-azul-reposado.png', true, 39),

  -- 5. Vodka
  ('absolut-blue', 'Absolut Blue', 'vodka', 2000, 300, null, '/menu/absolut-blue.png', true, 40),
  ('absolut-wild-berri', 'Absolut Wild Berri', 'vodka', 2500, null, null, '/menu/absolut-blue.png', true, 41),
  ('absolut-citron', 'Absolut Citron', 'vodka', 2500, null, null, '/menu/absolut-blue.png', true, 42),
  ('grey-goose', 'Grey Goose', 'vodka', 4500, 400, null, '/menu/grey-goose.png', true, 43),
  ('belvedere', 'Belvedere', 'vodka', 4000, null, null, '/menu/belvedere.png', true, 44),
  ('smirnoff-red', 'Smirnoff Red', 'vodka', 1200, null, null, '/menu/absolut-blue.png', true, 45),
  ('artisan-vodka', 'Artisan Vodka', 'vodka', 975, null, null, '/menu/absolut-blue.png', true, 46),
  ('stoli-vodka', 'Stoli Vodka', 'vodka', 1200, null, null, '/menu/absolut-blue.png', true, 47),
  ('platinum-vodka', 'Platinum Vodka', 'vodka', 700, null, null, '/menu/absolut-blue.png', true, 48),

  -- 6. Gin
  ('bombay-sapphire', 'Bombay Sapphire', 'gin', 2400, null, null, '/menu/bombay-sapphire.png', true, 49),
  ('tanqueray-london-dry', 'Tanqueray London Dry Gin', 'gin', 2400, null, null, '/menu/bombay-sapphire.png', true, 50),
  ('tanqueray-no-ten', 'Tanqueray No. Ten', 'gin', 4500, 300, null, '/menu/bombay-sapphire.png', true, 51),
  ('hendricks-gin', 'Hendrick''s', 'gin', 5000, null, null, '/menu/bombay-sapphire.png', true, 52),

  -- 7. Liqueur & Rhum
  ('jagermeister', 'Jägermeister', 'liqueur', 2200, 300, null, '/menu/jagermeister.png', true, 53),
  ('tequila-rose', 'Tequila Rose', 'liqueur', 2100, null, null, '/menu/jagermeister.png', true, 54),
  ('baileys', 'Baileys', 'liqueur', 2000, 300, null, '/menu/jagermeister.png', true, 55),
  ('disaronno', 'Disaronno', 'liqueur', 1900, 300, null, '/menu/jagermeister.png', true, 56),
  ('malibu', 'Malibu', 'liqueur', 1900, null, null, '/menu/jagermeister.png', true, 57),

  -- 8. Champagne & Sparkling
  ('dom-perignon', 'Dom Pérignon', 'champagne', 32500, null, null, '/menu/dom-perignon.png', true, 58),
  ('moet-chandon-brut', 'Moët & Chandon Brut', 'champagne', 6500, null, null, '/menu/moet-brut.png', true, 59),
  ('moet-chandon-rose', 'Moët & Chandon Rosé', 'champagne', 8500, null, null, '/menu/moet-brut.png', true, 60),
  ('astoria-moscato', 'Astoria Moscato', 'champagne', 2000, null, null, '/menu/moet-brut.png', true, 61),
  ('astoria-prosecco', 'Astoria Prosecco', 'champagne', 2000, null, null, '/menu/moet-brut.png', true, 62),
  ('astoria-gold', 'Astoria Gold', 'champagne', 3000, null, null, '/menu/dom-perignon.png', true, 63),
  ('martini-asti', 'Martini Asti', 'champagne', 1900, null, null, '/menu/moet-brut.png', true, 64),

  -- 9. Cognac
  ('hennessy-xo', 'Hennessy XO', 'cognac', 25000, null, null, '/menu/hennessy-vsop.png', true, 65),
  ('hennessy-vsop', 'Hennessy VSOP', 'cognac', 9000, null, null, '/menu/hennessy-vsop.png', true, 66),
  ('remy-martin-vsop', 'Rémy Martin VSOP', 'cognac', 9000, null, null, '/menu/hennessy-vsop.png', true, 67),
  ('remy-martin-xo', 'Rémy Martin XO', 'cognac', 25000, null, null, '/menu/hennessy-vsop.png', true, 68),

  -- 10. Wines
  ('yellow-tail-chardonnay', 'Yellow Tail Chardonnay', 'wines', 1100, null, null, '/menu/wine-reserve.png', true, 69),
  ('yellow-tail-moscato', 'Yellow Tail Moscato', 'wines', 1100, null, null, '/menu/wine-reserve.png', true, 70),
  ('castillo-cielo-red', 'Castillo Cielo Red', 'wines', 700, null, null, '/menu/wine-reserve.png', true, 71),
  ('castillo-cielo-white', 'Castillo Cielo White', 'wines', 700, null, null, '/menu/wine-reserve.png', true, 72),
  ('rothbury-estate-shiraz-cabernet', 'Rothbury Estate Shiraz Cabernet', 'wines', 1000, null, null, '/menu/wine-reserve.png', true, 73),
  ('rothbury-estate-chardonnay', 'Rothbury Estate Chardonnay', 'wines', 1000, null, null, '/menu/wine-reserve.png', true, 74),
  ('mapu-cabernet-sauvignon-carmenere', 'Mapu Cabernet Sauvignon Carmenere', 'wines', 1400, null, null, '/menu/wine-reserve.png', true, 75),
  ('mapu-sauvignon-blanc-chardonnay', 'Mapu Sauvignon Blanc Chardonnay', 'wines', 1400, null, null, '/menu/wine-reserve.png', true, 76),
  ('memoro-italia-rosso', 'Memoro Italia Rosso', 'wines', 2100, null, null, '/menu/wine-reserve.png', true, 77),
  ('memoro-italia-bianco', 'Memoro Italia Bianco', 'wines', 2100, null, null, '/menu/wine-reserve.png', true, 78),

  -- 11. Beers
  ('corona', 'Corona', 'beers', 200, null, null, '/menu/soda-mixer.png', true, 79),
  ('smirnoff-mule', 'Smirnoff Mule', 'beers', 200, null, null, '/menu/tonic.png', true, 80),
  ('heineken', 'Heineken', 'beers', 200, null, null, '/menu/soda-mixer.png', true, 81),
  ('heineken-bucket', 'Heineken Bucket', 'beers', 900, null, null, '/menu/ice-sparkler.png', true, 82),
  ('heineken-silver', 'Heineken Silver', 'beers', 250, null, null, '/menu/tonic.png', true, 83),
  ('san-miguel-light', 'San Miguel Light', 'beers', 120, null, null, '/menu/soda-mixer.png', true, 84),
  ('sml-bucket', 'SML Bucket', 'beers', 595, null, null, '/menu/ice-sparkler.png', true, 85),
  ('san-miguel-pilsen', 'San Miguel Pilsen', 'beers', 120, null, null, '/menu/soda-mixer.png', true, 86),
  ('beer-pitcher', 'Beer Pitcher', 'beers', 750, null, null, '/menu/cranberry-pitcher.png', true, 87),
  ('sm-apple', 'SM Apple', 'beers', 120, null, null, '/menu/soda-mixer.png', true, 88),
  ('red-horse-stallion', 'Red Horse Stallion', 'beers', 120, null, null, '/menu/soda-mixer.png', true, 89),
  ('stallion-bucket', 'Stallion Bucket', 'beers', 595, null, null, '/menu/ice-sparkler.png', true, 90),

  -- 12. Cocktails, Shooters & Exotic
  ('shooters', 'Shooters', 'cocktails', 300, null, '["Hot Apple Pie","Flaming Ferrari","Blow Job"]'::jsonb, '/menu/ice-sparkler.png', true, 91),
  ('exotic-drinks', 'Exotic Drinks', 'cocktails', 300, null, '["Mudslide","Orgasm","Brown Cow"]'::jsonb, '/menu/cocktail-signature.png', true, 92),
  ('margarita', 'Margarita', 'cocktails', 350, null, '["Plain","Frozen Blue"]'::jsonb, '/menu/cocktail-signature.png', true, 93),
  ('strawberry-gin', 'Strawberry Gin', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 94),
  ('absolut-cocktail', 'Absolut Mix', 'cocktails', 350, null, '["Red Bull","Cranberry"]'::jsonb, '/menu/absolut-blue.png', true, 95),
  ('absolut-citron-cocktail', 'Absolut Citron Mix', 'cocktails', 350, null, '["Mandarin","Tonic","Soda"]'::jsonb, '/menu/absolut-blue.png', true, 96),
  ('daiquiri', 'Daiquiri', 'cocktails', 350, null, '["Plain","Mango","Pineapple"]'::jsonb, '/menu/cocktail-signature.png', true, 97),
  ('gin-cocktail', 'Gin Mix', 'cocktails', 350, null, '["Tonic","Sprite","Soda"]'::jsonb, '/menu/bombay-sapphire.png', true, 98),
  ('vodka-cocktail', 'Vodka Mix', 'cocktails', 350, null, '["Red Bull","Cranberry"]'::jsonb, '/menu/cocktail-signature.png', true, 99),
  ('black-russian', 'Black Russian', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 100),
  ('screwdriver', 'Screwdriver', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 101),
  ('tequila-sunrise', 'Tequila Sunrise', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 102),
  ('long-island-iced-tea', 'Long Island Iced Tea', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 103),
  ('weng-weng', 'Weng-Weng', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 104),
  ('mai-tai', 'Mai Tai', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 105),
  ('zombie', 'Zombie', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 106),
  ('mojito', 'Mojito', 'cocktails', 350, null, null, '/menu/tonic.png', true, 107),
  ('kamikaze', 'Kamikaze', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 108),
  ('tom-collins', 'Tom Collins', 'cocktails', 350, null, null, '/menu/tonic.png', true, 109),
  ('bahama-mama', 'Bahama Mama', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 110),
  ('cuba-libre', 'Cuba Libre', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 111),
  ('tequila-sour', 'Tequila Sour', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 112),
  ('pina-colada', 'Piña Colada', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 113),
  ('sex-on-the-beach', 'Sex on the Beach', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 114),
  ('singapore-sling', 'Singapore Sling', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 115),
  ('cosmopolitan', 'Cosmopolitan', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 116),
  ('blue-hawaiian', 'Blue Hawaiian', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 117),
  ('amaretto-sour', 'Amaretto Sour', 'cocktails', 350, null, null, '/menu/cocktail-signature.png', true, 118),
  ('jagerbomb', 'Jägerbomb', 'cocktails', 350, null, null, '/menu/jagermeister.png', true, 119),
  ('premium-cocktails', 'Premium Cocktails', 'cocktails', 380, null, '["JW Soda","JW Tonic","JW Coke","Jack Daniel''s Soda","Jack Daniel''s Tonic","Jack Daniel''s Coke"]'::jsonb, '/menu/cocktail-signature.png', true, 120),
  ('grey-goose-red-bull', 'Grey Goose / Red Bull', 'cocktails', 400, null, null, '/menu/grey-goose.png', true, 121),

  -- 13. Mixers & Non-Alcohol
  ('canned-juices', 'Canned Juices', 'mixers', 100, null, '["Pineapple","Pineapple Orange","Mango","Four Seasons"]'::jsonb, '/menu/citrus-juice.png', true, 122),
  ('coke', 'Coke', 'mixers', 100, null, null, '/menu/soda-mixer.png', true, 123),
  ('sprite', 'Sprite', 'mixers', 100, null, null, '/menu/tonic.png', true, 124),
  ('cranberry-juice', 'Cranberry Juice', 'mixers', 250, null, null, '/menu/cranberry-pitcher.png', true, 125),
  ('red-bull', 'Red Bull', 'mixers', 185, null, null, '/menu/redbull.png', true, 126),
  ('mineral-water', 'Mineral Water', 'mixers', 50, null, null, '/menu/mineral-water.png', true, 127),
  ('tonic-water', 'Tonic Water', 'mixers', 100, null, null, '/menu/tonic.png', true, 128),
  ('soda-water', 'Soda Water', 'mixers', 100, null, null, '/menu/soda-mixer.png', true, 129),

  -- 14. Food & Bar Chow
  ('crispy-pata', 'Crispy Pata', 'food', 1100, null, null, '/menu/citrus-juice.png', true, 130),
  ('lechon-kawali', 'Lechon Kawali', 'food', 550, null, null, '/menu/citrus-juice.png', true, 131),
  ('chicken-wingz-half', 'Chicken Wingz (Half Dozen)', 'food', 400, null, '["Plain","Mild Buffalo","Honey Sriracha","Garlic Parmesan","Honey BBQ","Angry Buffalo"]'::jsonb, '/menu/citrus-juice.png', true, 132),
  ('chicken-wingz-dozen', 'Chicken Wingz (One Dozen)', 'food', 800, null, '["Plain","Mild Buffalo","Honey Sriracha","Garlic Parmesan","Honey BBQ","Angry Buffalo"]'::jsonb, '/menu/citrus-juice.png', true, 133),
  ('boneless-chicken', 'Boneless Chicken', 'food', 350, null, '["Plain","Mild Buffalo","Honey Sriracha","Garlic Parmesan","Honey BBQ","Angry Buffalo"]'::jsonb, '/menu/citrus-juice.png', true, 134),
  ('pizza', 'Pizza', 'food', 400, null, '["Beef Pepperoni","Six Cheese","Ham & Bacon","Chef''s Choice"]'::jsonb, '/menu/citrus-juice.png', true, 135),
  ('sizzling-pork-sisig', 'Sizzling Pork Sisig', 'food', 300, null, null, '/menu/citrus-juice.png', true, 136),
  ('sizzling-gambas', 'Sizzling Gambas', 'food', 450, null, null, '/menu/citrus-juice.png', true, 137),
  ('calamares', 'Calamares', 'food', 380, null, null, '/menu/citrus-juice.png', true, 138),
  ('grilled-pork-belly', 'Grilled Pork Belly', 'food', 350, null, null, '/menu/citrus-juice.png', true, 139),
  ('french-fries', 'French Fries', 'food', 100, null, null, '/menu/citrus-juice.png', true, 140),
  ('spam-fries', 'Spam Fries', 'food', 250, null, null, '/menu/citrus-juice.png', true, 141),

  -- 15. Cigarettes, IQOS & ZYN
  ('marlboro', 'Marlboro', 'tobacco', 220, null, '["Red","Black","Ice Blast","Gold"]'::jsonb, '/menu/jw-black.png', true, 142),
  ('marlboro-titanium-gold', 'Marlboro Titanium Gold', 'tobacco', 240, null, null, '/menu/jw-gold.png', true, 143),
  ('iqos-terea', 'IQOS Terea', 'tobacco', 190, null, '["Amber","Yellow","Blue","Purple","Pearl"]'::jsonb, '/menu/jw-blue.png', true, 144),
  ('zyn', 'ZYN', 'tobacco', 180, null, '["Dark Purple","Espresso","Fresh Breeze"]'::jsonb, '/menu/belvedere.png', true, 145)
on conflict (slug) do update set
  name = excluded.name,
  category = excluded.category,
  bottle_price = excluded.bottle_price,
  shot_price = excluded.shot_price,
  variants = excluded.variants,
  image_url = excluded.image_url,
  is_available = excluded.is_available,
  sort_order = excluded.sort_order;

notify pgrst, 'reload schema';
