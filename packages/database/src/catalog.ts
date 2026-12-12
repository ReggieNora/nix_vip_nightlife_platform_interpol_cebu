import type {
  DrinkCatalogCategory,
  DrinkCatalogItem,
  DrinkTicketItem,
  MenuCategoryMeta,
  PromoterAttribution,
  StaffTableSnapshot,
  TicketBottleImage,
} from './types';

export const MENU_CATEGORIES: MenuCategoryMeta[] = [
  { id: 'whisky', label: 'Whisky', shortLabel: 'Whisky', isSpiritBottle: true },
  { id: 'scotch', label: 'Scotch Whisky', shortLabel: 'Scotch', isSpiritBottle: true },
  { id: 'bourbon', label: 'Bourbon', shortLabel: 'Bourbon', isSpiritBottle: true },
  { id: 'tequila', label: 'Tequila', shortLabel: 'Tequila', isSpiritBottle: true },
  { id: 'vodka', label: 'Vodka', shortLabel: 'Vodka', isSpiritBottle: true },
  { id: 'gin', label: 'Gin', shortLabel: 'Gin', isSpiritBottle: true },
  { id: 'liqueur', label: 'Liqueur & Rhum', shortLabel: 'Liqueur', isSpiritBottle: true },
  { id: 'champagne', label: 'Champagne & Sparkling', shortLabel: 'Champagne', isSpiritBottle: true },
  { id: 'cognac', label: 'Cognac', shortLabel: 'Cognac', isSpiritBottle: true },
  { id: 'wines', label: 'Wines', shortLabel: 'Wines', isSpiritBottle: true },
  { id: 'beers', label: 'Beers', shortLabel: 'Beers' },
  { id: 'cocktails', label: 'Cocktails & Shooters', shortLabel: 'Cocktails' },
  { id: 'mixers', label: 'Mixers & Non-Alcohol', shortLabel: 'Mixers' },
  { id: 'food', label: 'Food & Bar Chow', shortLabel: 'Food' },
  { id: 'tobacco', label: 'Cigarettes, IQOS & ZYN', shortLabel: 'Tobacco' },
];

export const MENU_CATEGORY_LABELS: Record<DrinkCatalogCategory, string> = MENU_CATEGORIES.reduce(
  (acc, item) => {
    acc[item.id] = item.label;
    return acc;
  },
  {} as Record<DrinkCatalogCategory, string>
);

interface RawMenuSeed {
  slug: string;
  name: string;
  shortName?: string;
  category: DrinkCatalogCategory;
  bottle_price: number;
  shot_price?: number;
  variants?: string[];
  badge?: string;
  imageUrl: string;
}

const WING_FLAVORS = [
  'Plain',
  'Mild Buffalo',
  'Honey Sriracha',
  'Garlic Parmesan',
  'Honey BBQ',
  'Angry Buffalo',
];

const RAW_INTERPOL_MENU: RawMenuSeed[] = [
  // =========================================================================
  // 1. WHISKY
  // =========================================================================
  { slug: 'bushmills-original', name: 'Bushmills Original', category: 'whisky', bottle_price: 2000, imageUrl: '/menu/jw-black.png' },
  { slug: 'johnnie-walker-black', name: 'Johnnie Walker Black', shortName: 'JW Black', category: 'whisky', bottle_price: 2800, shot_price: 350, badge: 'Popular', imageUrl: '/menu/jw-black.png' },
  { slug: 'jw-double-black', name: 'JW Double Black', category: 'whisky', bottle_price: 3500, imageUrl: '/menu/jw-black.png' },
  { slug: 'johnnie-walker-gold', name: 'Johnnie Walker Gold', shortName: 'JW Gold', category: 'whisky', bottle_price: 5000, imageUrl: '/menu/jw-gold.png' },
  { slug: 'johnnie-walker-blue', name: 'Johnnie Walker Blue', shortName: 'JW Blue', category: 'whisky', bottle_price: 16900, badge: 'Reserve', imageUrl: '/menu/jw-blue.png' },
  { slug: 'jw-blue-dragon', name: 'JW Blue Dragon', category: 'whisky', bottle_price: 30000, badge: 'Limited', imageUrl: '/menu/jw-blue.png' },
  { slug: 'jw-xr-21', name: 'JW XR 21', category: 'whisky', bottle_price: 16000, imageUrl: '/menu/jw-gold.png' },
  { slug: 'chivas-regal-12y', name: 'Chivas Regal 12Y', shortName: 'Chivas 12Y', category: 'whisky', bottle_price: 2500, shot_price: 350, imageUrl: '/menu/chivas-12.png' },
  { slug: 'dewars-12y', name: "Dewar's 12Y", category: 'whisky', bottle_price: 3000, imageUrl: '/menu/chivas-12.png' },
  { slug: 'jw-black-ruby', name: 'JW Black Ruby', category: 'whisky', bottle_price: 5000, imageUrl: '/menu/jw-black.png' },

  // =========================================================================
  // 2. SCOTCH WHISKY
  // =========================================================================
  { slug: 'glenfiddich-12y', name: 'Glenfiddich 12Y', category: 'scotch', bottle_price: 5500, imageUrl: '/menu/macallan-12.png' },
  { slug: 'glenlivet-12y', name: 'Glenlivet 12Y', category: 'scotch', bottle_price: 5500, imageUrl: '/menu/macallan-12.png' },
  { slug: 'macallan-fine-oak-12y', name: 'Macallan Fine Oak 12Y', shortName: 'Macallan 12Y', category: 'scotch', bottle_price: 14000, badge: 'Single Malt', imageUrl: '/menu/macallan-12.png' },
  { slug: 'macallan-fine-oak-18y', name: 'Macallan Fine Oak 18Y', shortName: 'Macallan 18Y', category: 'scotch', bottle_price: 49900, badge: 'Ultra VIP', imageUrl: '/menu/macallan-12.png' },
  { slug: 'singleton-12y', name: 'Singleton 12Y', category: 'scotch', bottle_price: 4200, imageUrl: '/menu/macallan-12.png' },

  // =========================================================================
  // 3. BOURBON
  // =========================================================================
  { slug: 'jack-daniels', name: "Jack Daniel's", category: 'bourbon', bottle_price: 2500, shot_price: 300, imageUrl: '/menu/jack-daniels.png' },
  { slug: 'jim-beam', name: 'Jim Beam', category: 'bourbon', bottle_price: 2400, imageUrl: '/menu/jack-daniels.png' },

  // =========================================================================
  // 4. TEQUILA
  // =========================================================================
  { slug: 'jose-cuervo-especial-reposado', name: 'Jose Cuervo Especial Reposado', shortName: 'Cuervo Reposado', category: 'tequila', bottle_price: 2000, shot_price: 250, imageUrl: '/menu/don-julio-1942.png' },
  { slug: 'jose-cuervo-especial-silver', name: 'Jose Cuervo Especial Silver', shortName: 'Cuervo Silver', category: 'tequila', bottle_price: 2500, imageUrl: '/menu/patron-silver.png' },
  { slug: 'jose-cuervo-tradicional-reposado', name: 'Jose Cuervo Tradicional Reposado', shortName: 'Tradicional Rep.', category: 'tequila', bottle_price: 3250, imageUrl: '/menu/don-julio-1942.png' },
  { slug: 'jose-cuervo-tradicional-silver', name: 'Jose Cuervo Tradicional Silver', shortName: 'Tradicional Silver', category: 'tequila', bottle_price: 3200, imageUrl: '/menu/patron-silver.png' },
  { slug: '1800-cristalino', name: '1800 Cristalino', category: 'tequila', bottle_price: 6300, imageUrl: '/menu/patron-silver.png' },
  { slug: '1800-anejo', name: '1800 Añejo', category: 'tequila', bottle_price: 5500, imageUrl: '/menu/don-julio-1942.png' },
  { slug: '1800-reposado', name: '1800 Reposado', category: 'tequila', bottle_price: 3500, imageUrl: '/menu/don-julio-1942.png' },
  { slug: '1800-blanco', name: '1800 Blanco', category: 'tequila', bottle_price: 3300, imageUrl: '/menu/patron-silver.png' },
  { slug: 'maestro-dobel-diamante', name: 'Maestro Dobel Diamante', shortName: 'Dobel Diamante', category: 'tequila', bottle_price: 8800, imageUrl: '/menu/patron-silver.png' },
  { slug: '400-conejos-joven-mezcal', name: '400 Conejos Joven Mezcal', shortName: '400 Conejos', category: 'tequila', bottle_price: 5000, imageUrl: '/menu/patron-silver.png' },
  { slug: 'clase-azul-plata', name: 'Clase Azul Plata', category: 'tequila', bottle_price: 24000, badge: 'VIP Icon', imageUrl: '/menu/clase-azul-reposado.png' },
  { slug: 'clase-azul-reposado', name: 'Clase Azul Reposado', shortName: 'Clase Azul Rep.', category: 'tequila', bottle_price: 26000, badge: 'Parade', imageUrl: '/menu/clase-azul-reposado.png' },
  { slug: '818-reposado', name: '818 Reposado', category: 'tequila', bottle_price: 8500, imageUrl: '/menu/don-julio-1942.png' },
  { slug: 'patron-anejo', name: 'Patrón Añejo', category: 'tequila', bottle_price: 7900, imageUrl: '/menu/patron-silver.png' },
  { slug: 'patron-reposado', name: 'Patrón Reposado', category: 'tequila', bottle_price: 7500, imageUrl: '/menu/patron-silver.png' },
  { slug: 'patron-silver', name: 'Patrón Silver', category: 'tequila', bottle_price: 7000, imageUrl: '/menu/patron-silver.png' },
  { slug: 'patron-el-cielo', name: 'Patrón El Cielo', category: 'tequila', bottle_price: 18000, badge: 'Prestige', imageUrl: '/menu/patron-silver.png' },
  { slug: 'cazadores-reposado', name: 'Cazadores Reposado', category: 'tequila', bottle_price: 3000, imageUrl: '/menu/don-julio-1942.png' },
  { slug: 'mojitos-gold', name: 'Mojitos Gold', category: 'tequila', bottle_price: 850, imageUrl: '/menu/don-julio-1942.png' },
  { slug: 'don-julio-1942', name: 'Don Julio 1942', category: 'tequila', bottle_price: 20000, badge: 'Sparklers', imageUrl: '/menu/don-julio-1942.png' },
  { slug: 'volcan-xa', name: 'Volcán X.A', category: 'tequila', bottle_price: 31000, badge: 'Ultra VIP', imageUrl: '/menu/clase-azul-reposado.png' },
  { slug: 'tequila-mandala', name: 'Tequila Mandala', category: 'tequila', bottle_price: 17000, imageUrl: '/menu/clase-azul-reposado.png' },

  // =========================================================================
  // 5. VODKA
  // =========================================================================
  { slug: 'absolut-blue', name: 'Absolut Blue', category: 'vodka', bottle_price: 2000, shot_price: 300, imageUrl: '/menu/absolut-blue.png' },
  { slug: 'absolut-wild-berri', name: 'Absolut Wild Berri', category: 'vodka', bottle_price: 2500, imageUrl: '/menu/absolut-blue.png' },
  { slug: 'absolut-citron', name: 'Absolut Citron', category: 'vodka', bottle_price: 2500, imageUrl: '/menu/absolut-blue.png' },
  { slug: 'grey-goose', name: 'Grey Goose', category: 'vodka', bottle_price: 4500, shot_price: 400, badge: 'Best Seller', imageUrl: '/menu/grey-goose.png' },
  { slug: 'belvedere', name: 'Belvedere', category: 'vodka', bottle_price: 4000, badge: 'LED Bottle', imageUrl: '/menu/belvedere.png' },
  { slug: 'smirnoff-red', name: 'Smirnoff Red', category: 'vodka', bottle_price: 1200, imageUrl: '/menu/absolut-blue.png' },
  { slug: 'artisan-vodka', name: 'Artisan Vodka', category: 'vodka', bottle_price: 975, imageUrl: '/menu/absolut-blue.png' },
  { slug: 'stoli-vodka', name: 'Stoli Vodka', category: 'vodka', bottle_price: 1200, imageUrl: '/menu/absolut-blue.png' },
  { slug: 'platinum-vodka', name: 'Platinum Vodka', category: 'vodka', bottle_price: 700, imageUrl: '/menu/absolut-blue.png' },

  // =========================================================================
  // 6. GIN
  // =========================================================================
  { slug: 'bombay-sapphire', name: 'Bombay Sapphire', category: 'gin', bottle_price: 2400, imageUrl: '/menu/bombay-sapphire.png' },
  { slug: 'tanqueray-london-dry', name: 'Tanqueray London Dry Gin', shortName: 'Tanqueray Dry', category: 'gin', bottle_price: 2400, imageUrl: '/menu/bombay-sapphire.png' },
  { slug: 'tanqueray-no-ten', name: 'Tanqueray No. Ten', category: 'gin', bottle_price: 4500, shot_price: 300, imageUrl: '/menu/bombay-sapphire.png' },
  { slug: 'hendricks-gin', name: "Hendrick's", category: 'gin', bottle_price: 5000, imageUrl: '/menu/bombay-sapphire.png' },

  // =========================================================================
  // 7. LIQUEUR & RHUM
  // =========================================================================
  { slug: 'jagermeister', name: 'Jägermeister', category: 'liqueur', bottle_price: 2200, shot_price: 300, imageUrl: '/menu/jagermeister.png' },
  { slug: 'tequila-rose', name: 'Tequila Rose', category: 'liqueur', bottle_price: 2100, imageUrl: '/menu/jagermeister.png' },
  { slug: 'baileys', name: 'Baileys', category: 'liqueur', bottle_price: 2000, shot_price: 300, imageUrl: '/menu/jagermeister.png' },
  { slug: 'disaronno', name: 'Disaronno', category: 'liqueur', bottle_price: 1900, shot_price: 300, imageUrl: '/menu/jagermeister.png' },
  { slug: 'malibu', name: 'Malibu', category: 'liqueur', bottle_price: 1900, imageUrl: '/menu/jagermeister.png' },

  // =========================================================================
  // 8. CHAMPAGNE & SPARKLING
  // =========================================================================
  { slug: 'dom-perignon', name: 'Dom Pérignon', category: 'champagne', bottle_price: 32500, badge: 'Parade', imageUrl: '/menu/dom-perignon.png' },
  { slug: 'moet-chandon-brut', name: 'Moët & Chandon Brut', shortName: 'Moët Brut', category: 'champagne', bottle_price: 6500, badge: 'VIP Classic', imageUrl: '/menu/moet-brut.png' },
  { slug: 'moet-chandon-rose', name: 'Moët & Chandon Rosé', shortName: 'Moët Rosé', category: 'champagne', bottle_price: 8500, imageUrl: '/menu/moet-brut.png' },
  { slug: 'astoria-moscato', name: 'Astoria Moscato', category: 'champagne', bottle_price: 2000, imageUrl: '/menu/moet-brut.png' },
  { slug: 'astoria-prosecco', name: 'Astoria Prosecco', category: 'champagne', bottle_price: 2000, imageUrl: '/menu/moet-brut.png' },
  { slug: 'astoria-gold', name: 'Astoria Gold', category: 'champagne', bottle_price: 3000, imageUrl: '/menu/dom-perignon.png' },
  { slug: 'martini-asti', name: 'Martini Asti', category: 'champagne', bottle_price: 1900, imageUrl: '/menu/moet-brut.png' },

  // =========================================================================
  // 9. COGNAC
  // =========================================================================
  { slug: 'hennessy-xo', name: 'Hennessy XO', category: 'cognac', bottle_price: 25000, badge: 'Prestige', imageUrl: '/menu/hennessy-vsop.png' },
  { slug: 'hennessy-vsop', name: 'Hennessy VSOP', category: 'cognac', bottle_price: 9000, badge: 'VIP Classic', imageUrl: '/menu/hennessy-vsop.png' },
  { slug: 'remy-martin-vsop', name: 'Rémy Martin VSOP', category: 'cognac', bottle_price: 9000, imageUrl: '/menu/hennessy-vsop.png' },
  { slug: 'remy-martin-xo', name: 'Rémy Martin XO', category: 'cognac', bottle_price: 25000, imageUrl: '/menu/hennessy-vsop.png' },

  // =========================================================================
  // 10. WINES
  // =========================================================================
  { slug: 'yellow-tail-chardonnay', name: 'Yellow Tail Chardonnay', shortName: 'Yellow Tail Chard.', category: 'wines', bottle_price: 1100, imageUrl: '/menu/wine-reserve.png' },
  { slug: 'yellow-tail-moscato', name: 'Yellow Tail Moscato', category: 'wines', bottle_price: 1100, imageUrl: '/menu/wine-reserve.png' },
  { slug: 'castillo-cielo-red', name: 'Castillo Cielo Red', category: 'wines', bottle_price: 700, imageUrl: '/menu/wine-reserve.png' },
  { slug: 'castillo-cielo-white', name: 'Castillo Cielo White', category: 'wines', bottle_price: 700, imageUrl: '/menu/wine-reserve.png' },
  { slug: 'rothbury-estate-shiraz-cabernet', name: 'Rothbury Estate Shiraz Cabernet', shortName: 'Rothbury Shiraz', category: 'wines', bottle_price: 1000, imageUrl: '/menu/wine-reserve.png' },
  { slug: 'rothbury-estate-chardonnay', name: 'Rothbury Estate Chardonnay', shortName: 'Rothbury Chard.', category: 'wines', bottle_price: 1000, imageUrl: '/menu/wine-reserve.png' },
  { slug: 'mapu-cabernet-sauvignon-carmenere', name: 'Mapu Cabernet Sauvignon Carmenere', shortName: 'Mapu Cabernet', category: 'wines', bottle_price: 1400, imageUrl: '/menu/wine-reserve.png' },
  { slug: 'mapu-sauvignon-blanc-chardonnay', name: 'Mapu Sauvignon Blanc Chardonnay', shortName: 'Mapu Sauv. Blanc', category: 'wines', bottle_price: 1400, imageUrl: '/menu/wine-reserve.png' },
  { slug: 'memoro-italia-rosso', name: 'Memoro Italia Rosso', shortName: 'Memoro Rosso', category: 'wines', bottle_price: 2100, imageUrl: '/menu/wine-reserve.png' },
  { slug: 'memoro-italia-bianco', name: 'Memoro Italia Bianco', shortName: 'Memoro Bianco', category: 'wines', bottle_price: 2100, imageUrl: '/menu/wine-reserve.png' },

  // =========================================================================
  // 11. BEERS
  // =========================================================================
  { slug: 'corona', name: 'Corona', category: 'beers', bottle_price: 200, imageUrl: '/menu/soda-mixer.png' },
  { slug: 'smirnoff-mule', name: 'Smirnoff Mule', category: 'beers', bottle_price: 200, imageUrl: '/menu/tonic.png' },
  { slug: 'heineken', name: 'Heineken', category: 'beers', bottle_price: 200, imageUrl: '/menu/soda-mixer.png' },
  { slug: 'heineken-bucket', name: 'Heineken Bucket', category: 'beers', bottle_price: 900, badge: 'Bucket', imageUrl: '/menu/ice-sparkler.png' },
  { slug: 'heineken-silver', name: 'Heineken Silver', category: 'beers', bottle_price: 250, imageUrl: '/menu/tonic.png' },
  { slug: 'san-miguel-light', name: 'San Miguel Light', category: 'beers', bottle_price: 120, imageUrl: '/menu/soda-mixer.png' },
  { slug: 'sml-bucket', name: 'SML Bucket', category: 'beers', bottle_price: 595, badge: 'Bucket', imageUrl: '/menu/ice-sparkler.png' },
  { slug: 'san-miguel-pilsen', name: 'San Miguel Pilsen', category: 'beers', bottle_price: 120, imageUrl: '/menu/soda-mixer.png' },
  { slug: 'beer-pitcher', name: 'Beer Pitcher', category: 'beers', bottle_price: 750, imageUrl: '/menu/cranberry-pitcher.png' },
  { slug: 'sm-apple', name: 'SM Apple', category: 'beers', bottle_price: 120, imageUrl: '/menu/soda-mixer.png' },
  { slug: 'red-horse-stallion', name: 'Red Horse Stallion', shortName: 'Red Horse', category: 'beers', bottle_price: 120, imageUrl: '/menu/soda-mixer.png' },
  { slug: 'stallion-bucket', name: 'Stallion Bucket', category: 'beers', bottle_price: 595, badge: 'Bucket', imageUrl: '/menu/ice-sparkler.png' },

  // =========================================================================
  // 12. COCKTAILS, SHOOTERS & EXOTIC
  // =========================================================================
  {
    slug: 'shooters',
    name: 'Shooters',
    category: 'cocktails',
    bottle_price: 300,
    variants: ['Hot Apple Pie', 'Flaming Ferrari', 'Blow Job'],
    badge: 'Flaming',
    imageUrl: '/menu/ice-sparkler.png',
  },
  {
    slug: 'exotic-drinks',
    name: 'Exotic Drinks',
    category: 'cocktails',
    bottle_price: 300,
    variants: ['Mudslide', 'Orgasm', 'Brown Cow'],
    imageUrl: '/menu/cocktail-signature.png',
  },
  {
    slug: 'margarita',
    name: 'Margarita',
    category: 'cocktails',
    bottle_price: 350,
    variants: ['Plain', 'Frozen Blue'],
    imageUrl: '/menu/cocktail-signature.png',
  },
  { slug: 'strawberry-gin', name: 'Strawberry Gin', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  {
    slug: 'absolut-cocktail',
    name: 'Absolut Mix',
    category: 'cocktails',
    bottle_price: 350,
    variants: ['Red Bull', 'Cranberry'],
    imageUrl: '/menu/absolut-blue.png',
  },
  {
    slug: 'absolut-citron-cocktail',
    name: 'Absolut Citron Mix',
    category: 'cocktails',
    bottle_price: 350,
    variants: ['Mandarin', 'Tonic', 'Soda'],
    imageUrl: '/menu/absolut-blue.png',
  },
  {
    slug: 'daiquiri',
    name: 'Daiquiri',
    category: 'cocktails',
    bottle_price: 350,
    variants: ['Plain', 'Mango', 'Pineapple'],
    imageUrl: '/menu/cocktail-signature.png',
  },
  {
    slug: 'gin-cocktail',
    name: 'Gin Mix',
    category: 'cocktails',
    bottle_price: 350,
    variants: ['Tonic', 'Sprite', 'Soda'],
    imageUrl: '/menu/bombay-sapphire.png',
  },
  {
    slug: 'vodka-cocktail',
    name: 'Vodka Mix',
    category: 'cocktails',
    bottle_price: 350,
    variants: ['Red Bull', 'Cranberry'],
    imageUrl: '/menu/cocktail-signature.png',
  },
  { slug: 'black-russian', name: 'Black Russian', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  { slug: 'screwdriver', name: 'Screwdriver', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  { slug: 'tequila-sunrise', name: 'Tequila Sunrise', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  { slug: 'long-island-iced-tea', name: 'Long Island Iced Tea', shortName: 'Long Island', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  { slug: 'weng-weng', name: 'Weng-Weng', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  { slug: 'mai-tai', name: 'Mai Tai', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  { slug: 'zombie', name: 'Zombie', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  { slug: 'mojito', name: 'Mojito', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/tonic.png' },
  { slug: 'kamikaze', name: 'Kamikaze', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  { slug: 'tom-collins', name: 'Tom Collins', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/tonic.png' },
  { slug: 'bahama-mama', name: 'Bahama Mama', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  { slug: 'cuba-libre', name: 'Cuba Libre', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  { slug: 'tequila-sour', name: 'Tequila Sour', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  { slug: 'pina-colada', name: 'Piña Colada', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  { slug: 'sex-on-the-beach', name: 'Sex on the Beach', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  { slug: 'singapore-sling', name: 'Singapore Sling', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  { slug: 'cosmopolitan', name: 'Cosmopolitan', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  { slug: 'blue-hawaiian', name: 'Blue Hawaiian', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  { slug: 'amaretto-sour', name: 'Amaretto Sour', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/cocktail-signature.png' },
  { slug: 'jagerbomb', name: 'Jägerbomb', category: 'cocktails', bottle_price: 350, imageUrl: '/menu/jagermeister.png' },
  {
    slug: 'premium-cocktails',
    name: 'Premium Cocktails',
    category: 'cocktails',
    bottle_price: 380,
    variants: [
      'JW Soda',
      'JW Tonic',
      'JW Coke',
      "Jack Daniel's Soda",
      "Jack Daniel's Tonic",
      "Jack Daniel's Coke",
    ],
    imageUrl: '/menu/cocktail-signature.png',
  },
  { slug: 'grey-goose-red-bull', name: 'Grey Goose / Red Bull', shortName: 'Goose Red Bull', category: 'cocktails', bottle_price: 400, imageUrl: '/menu/grey-goose.png' },

  // =========================================================================
  // 13. MIXERS & NON-ALCOHOL
  // =========================================================================
  {
    slug: 'canned-juices',
    name: 'Canned Juices',
    category: 'mixers',
    bottle_price: 100,
    variants: ['Pineapple', 'Pineapple Orange', 'Mango', 'Four Seasons'],
    imageUrl: '/menu/citrus-juice.png',
  },
  { slug: 'coke', name: 'Coke', category: 'mixers', bottle_price: 100, imageUrl: '/menu/soda-mixer.png' },
  { slug: 'sprite', name: 'Sprite', category: 'mixers', bottle_price: 100, imageUrl: '/menu/tonic.png' },
  { slug: 'cranberry-juice', name: 'Cranberry Juice', category: 'mixers', bottle_price: 250, imageUrl: '/menu/cranberry-pitcher.png' },
  { slug: 'red-bull', name: 'Red Bull', category: 'mixers', bottle_price: 185, badge: 'Fast Mover', imageUrl: '/menu/redbull.png' },
  { slug: 'mineral-water', name: 'Mineral Water', category: 'mixers', bottle_price: 50, imageUrl: '/menu/mineral-water.png' },
  { slug: 'tonic-water', name: 'Tonic Water', category: 'mixers', bottle_price: 100, imageUrl: '/menu/tonic.png' },
  { slug: 'soda-water', name: 'Soda Water', category: 'mixers', bottle_price: 100, imageUrl: '/menu/soda-mixer.png' },

  // =========================================================================
  // 14. FOOD & BAR CHOW
  // =========================================================================
  { slug: 'crispy-pata', name: 'Crispy Pata', category: 'food', bottle_price: 1100, badge: 'House Favorite', imageUrl: '/menu/citrus-juice.png' },
  { slug: 'lechon-kawali', name: 'Lechon Kawali', category: 'food', bottle_price: 550, imageUrl: '/menu/citrus-juice.png' },
  {
    slug: 'chicken-wingz-half',
    name: 'Chicken Wingz (Half Dozen)',
    shortName: 'Wingz Half Dozen',
    category: 'food',
    bottle_price: 400,
    variants: WING_FLAVORS,
    imageUrl: '/menu/citrus-juice.png',
  },
  {
    slug: 'chicken-wingz-dozen',
    name: 'Chicken Wingz (One Dozen)',
    shortName: 'Wingz One Dozen',
    category: 'food',
    bottle_price: 800,
    variants: WING_FLAVORS,
    imageUrl: '/menu/citrus-juice.png',
  },
  {
    slug: 'boneless-chicken',
    name: 'Boneless Chicken',
    category: 'food',
    bottle_price: 350,
    variants: WING_FLAVORS,
    imageUrl: '/menu/citrus-juice.png',
  },
  {
    slug: 'pizza',
    name: 'Pizza',
    category: 'food',
    bottle_price: 400,
    variants: ['Beef Pepperoni', 'Six Cheese', 'Ham & Bacon', "Chef's Choice"],
    imageUrl: '/menu/citrus-juice.png',
  },
  { slug: 'sizzling-pork-sisig', name: 'Sizzling Pork Sisig', shortName: 'Pork Sisig', category: 'food', bottle_price: 300, badge: 'Best Seller', imageUrl: '/menu/citrus-juice.png' },
  { slug: 'sizzling-gambas', name: 'Sizzling Gambas', category: 'food', bottle_price: 450, imageUrl: '/menu/citrus-juice.png' },
  { slug: 'calamares', name: 'Calamares', category: 'food', bottle_price: 380, imageUrl: '/menu/citrus-juice.png' },
  { slug: 'grilled-pork-belly', name: 'Grilled Pork Belly', shortName: 'Pork Belly', category: 'food', bottle_price: 350, imageUrl: '/menu/citrus-juice.png' },
  { slug: 'french-fries', name: 'French Fries', category: 'food', bottle_price: 100, imageUrl: '/menu/citrus-juice.png' },
  { slug: 'spam-fries', name: 'Spam Fries', category: 'food', bottle_price: 250, imageUrl: '/menu/citrus-juice.png' },

  // =========================================================================
  // 15. CIGARETTES, IQOS & ZYN
  // =========================================================================
  {
    slug: 'marlboro',
    name: 'Marlboro',
    category: 'tobacco',
    bottle_price: 220,
    variants: ['Red', 'Black', 'Ice Blast', 'Gold'],
    imageUrl: '/menu/jw-black.png',
  },
  { slug: 'marlboro-titanium-gold', name: 'Marlboro Titanium Gold', shortName: 'Marlboro Titanium', category: 'tobacco', bottle_price: 240, imageUrl: '/menu/jw-gold.png' },
  {
    slug: 'iqos-terea',
    name: 'IQOS Terea',
    category: 'tobacco',
    bottle_price: 190,
    variants: ['Amber', 'Yellow', 'Blue', 'Purple', 'Pearl'],
    imageUrl: '/menu/jw-blue.png',
  },
  {
    slug: 'zyn',
    name: 'ZYN',
    category: 'tobacco',
    bottle_price: 180,
    variants: ['Dark Purple', 'Espresso', 'Fresh Breeze'],
    imageUrl: '/menu/belvedere.png',
  },
];

export const INTERPOL_MENU_CATALOG: DrinkCatalogItem[] = RAW_INTERPOL_MENU.map((seed, index) => ({
  sku_id: seed.slug,
  slug: seed.slug,
  name: seed.name,
  shortName: seed.shortName ?? seed.name,
  category: seed.category,
  unit_price_php: seed.bottle_price,
  bottle_price: seed.bottle_price,
  shot_price: seed.shot_price ?? null,
  variants: seed.variants,
  badge: seed.badge,
  imageUrl: seed.imageUrl,
  is_available: true,
  sort_order: index + 1,
}));

// Backward-compatible primary catalog export consumed across apps/staff-pos, apps/bar-display, apps/guest-web
export const VIP_DRINK_CATALOG: DrinkCatalogItem[] = INTERPOL_MENU_CATALOG;

// Curated flagship VIP pre-order bottles for Guest Booking Checkout
const PREORDER_SLUGS = [
  'grey-goose',
  'belvedere',
  'moet-chandon-brut',
  'hennessy-vsop',
  'johnnie-walker-blue',
  'don-julio-1942',
  'clase-azul-reposado',
  'dom-perignon',
] as const;

export const VIP_PREORDER_BOTTLES: DrinkCatalogItem[] = PREORDER_SLUGS.map((slug) =>
  INTERPOL_MENU_CATALOG.find((item) => item.slug === slug)
).filter((item): item is DrinkCatalogItem => Boolean(item));

export type CartServeMode = 'bottle' | 'shot';

const SHOT_SUFFIX = '__shot';
const VARIANT_SEPARATOR = '__var__';

export function buildCartSkuKey(
  slug: string,
  options?: { serveMode?: CartServeMode; variant?: string | null }
): string {
  const serveMode = options?.serveMode ?? 'bottle';
  const variant = options?.variant?.trim();
  if (serveMode === 'shot') {
    return `${slug}${SHOT_SUFFIX}`;
  }
  if (variant) {
    return `${slug}${VARIANT_SEPARATOR}${variant}`;
  }
  return slug;
}

export function parseCartSkuKey(cartKey: string): {
  baseSlug: string;
  serveMode: CartServeMode;
  variant: string | null;
} {
  if (cartKey.endsWith(SHOT_SUFFIX)) {
    return {
      baseSlug: cartKey.slice(0, -SHOT_SUFFIX.length),
      serveMode: 'shot',
      variant: null,
    };
  }
  const varIdx = cartKey.indexOf(VARIANT_SEPARATOR);
  if (varIdx !== -1) {
    return {
      baseSlug: cartKey.slice(0, varIdx),
      serveMode: 'bottle',
      variant: cartKey.slice(varIdx + VARIANT_SEPARATOR.length) || null,
    };
  }
  return {
    baseSlug: cartKey,
    serveMode: 'bottle',
    variant: null,
  };
}

export function resolveCartLineItem(
  cartKey: string,
  qty: number,
  catalog: DrinkCatalogItem[] = INTERPOL_MENU_CATALOG
): DrinkTicketItem | null {
  if (qty <= 0) return null;
  const { baseSlug, serveMode, variant } = parseCartSkuKey(cartKey);
  const entry = catalog.find((item) => item.sku_id === baseSlug || item.slug === baseSlug);
  if (!entry) return null;

  if (serveMode === 'shot' && typeof entry.shot_price === 'number' && entry.shot_price > 0) {
    return {
      sku_id: cartKey,
      name: `${entry.name} (Shot)`,
      qty,
      unit_price_php: entry.shot_price,
    };
  }

  if (variant) {
    return {
      sku_id: cartKey,
      name: `${entry.name} (${variant})`,
      qty,
      unit_price_php: entry.bottle_price,
    };
  }

  return {
    sku_id: cartKey,
    name: entry.name,
    qty,
    unit_price_php: entry.bottle_price,
  };
}

export function isSpiritBottleCategory(category: DrinkCatalogCategory): boolean {
  return (
    category === 'whisky' ||
    category === 'scotch' ||
    category === 'bourbon' ||
    category === 'tequila' ||
    category === 'vodka' ||
    category === 'gin' ||
    category === 'liqueur' ||
    category === 'champagne' ||
    category === 'cognac' ||
    category === 'wines'
  );
}

export interface MezzanineBoothSpec {
  id: string;
  code: string;
  name: string;
  shortLabel: string;
  zone: 'dj' | 'vip';
  xPercent: number;
  yPercent: number;
  svgX: number;
  svgY: number;
  svgW: number;
  svgH: number;
  consumableMinimumPhp: number;
  depositPhp: number;
  maxPax: number;
  vibe: string;
}

export const INTERPOL_MEZZANINE_VIP_BOOTHS: readonly MezzanineBoothSpec[] = [
  {
    id: "OWNER'S TABLE",
    code: "OWNER'S TABLE",
    name: "Owner's Table",
    shortLabel: "OWNER'S",
    zone: 'dj',
    xPercent: 16,
    yPercent: 12,
    svgX: 18,
    svgY: 20,
    svgW: 80,
    svgH: 60,
    consumableMinimumPhp: 12000,
    depositPhp: 5000,
    maxPax: 10,
    vibe: 'DJ Left Flagship',
  },
  {
    id: 'VVIP 1',
    code: 'VVIP 1',
    name: 'VVIP 1',
    shortLabel: 'VVIP 1',
    zone: 'dj',
    xPercent: 62,
    yPercent: 12,
    svgX: 184,
    svgY: 20,
    svgW: 80,
    svgH: 60,
    consumableMinimumPhp: 12000,
    depositPhp: 5000,
    maxPax: 10,
    vibe: 'DJ Right Flagship',
  },
  {
    id: 'VIP 1',
    code: 'VIP 1',
    name: 'VIP 1',
    shortLabel: 'VIP 1',
    zone: 'vip',
    xPercent: 84,
    yPercent: 24,
    svgX: 272,
    svgY: 82,
    svgW: 70,
    svgH: 52,
    consumableMinimumPhp: 6500,
    depositPhp: 3000,
    maxPax: 8,
    vibe: 'Upper Mezzanine',
  },
  {
    id: 'VIP 2',
    code: 'VIP 2',
    name: 'VIP 2',
    shortLabel: 'VIP 2',
    zone: 'vip',
    xPercent: 84,
    yPercent: 37,
    svgX: 272,
    svgY: 140,
    svgW: 70,
    svgH: 52,
    consumableMinimumPhp: 8500,
    depositPhp: 3500,
    maxPax: 8,
    vibe: 'Mid-Upper Mezzanine',
  },
  {
    id: 'VIP 3',
    code: 'VIP 3',
    name: 'VIP 3',
    shortLabel: 'VIP 3',
    zone: 'vip',
    xPercent: 84,
    yPercent: 50,
    svgX: 272,
    svgY: 199,
    svgW: 70,
    svgH: 52,
    consumableMinimumPhp: 8500,
    depositPhp: 3500,
    maxPax: 8,
    vibe: 'Center Mezzanine',
  },
  {
    id: 'VIP 4',
    code: 'VIP 4',
    name: 'VIP 4',
    shortLabel: 'VIP 4',
    zone: 'vip',
    xPercent: 84,
    yPercent: 63,
    svgX: 272,
    svgY: 257,
    svgW: 70,
    svgH: 52,
    consumableMinimumPhp: 8500,
    depositPhp: 3500,
    maxPax: 8,
    vibe: 'Mid-Lower Mezzanine',
  },
  {
    id: 'VIP 5',
    code: 'VIP 5',
    name: 'VIP 5',
    shortLabel: 'VIP 5',
    zone: 'vip',
    xPercent: 84,
    yPercent: 76,
    svgX: 272,
    svgY: 316,
    svgW: 70,
    svgH: 52,
    consumableMinimumPhp: 8500,
    depositPhp: 3500,
    maxPax: 8,
    vibe: 'Mezzanine Above Bar',
  },
] as const;

export const INTERPOL_VIP_TABLES: StaffTableSnapshot[] = [
  {
    id: "OWNER'S TABLE",
    code: "OWNER'S TABLE",
    name: "Owner's Table",
    zone: 'dj',
    guestName: 'Carlo Reyes',
    minSpendPhp: 12000,
    baseSpendPhp: 9000,
    depositPhp: 5000,
    capacity: 10,
    status: 'seated',
  },
  {
    id: 'VVIP 1',
    code: 'VVIP 1',
    name: 'VVIP 1',
    zone: 'dj',
    guestName: 'Walk-In VIP',
    minSpendPhp: 12000,
    baseSpendPhp: 5000,
    depositPhp: 5000,
    capacity: 10,
    status: 'booked',
  },
  {
    id: 'VIP 1',
    code: 'VIP 1',
    name: 'VIP 1',
    zone: 'vip',
    guestName: 'Bianca Lim',
    minSpendPhp: 6500,
    baseSpendPhp: 4500,
    depositPhp: 3000,
    capacity: 8,
    status: 'seated',
  },
  {
    id: 'VIP 2',
    code: 'VIP 2',
    name: 'VIP 2',
    zone: 'vip',
    guestName: 'Arriving (Held)',
    minSpendPhp: 8500,
    baseSpendPhp: 3500,
    depositPhp: 3500,
    capacity: 8,
    status: 'held',
  },
  {
    id: 'VIP 3',
    code: 'VIP 3',
    name: 'VIP 3',
    zone: 'vip',
    guestName: 'Open Booth',
    minSpendPhp: 8500,
    baseSpendPhp: 0,
    depositPhp: 3500,
    capacity: 8,
    status: 'available',
  },
  {
    id: 'VIP 4',
    code: 'VIP 4',
    name: 'VIP 4',
    zone: 'vip',
    guestName: 'Miguel Santos',
    minSpendPhp: 8500,
    baseSpendPhp: 4500,
    depositPhp: 3500,
    capacity: 8,
    status: 'seated',
  },
  {
    id: 'VIP 5',
    code: 'VIP 5',
    name: 'VIP 5',
    zone: 'vip',
    guestName: 'Enzo Tan',
    minSpendPhp: 8500,
    baseSpendPhp: 8500,
    depositPhp: 3500,
    capacity: 8,
    status: 'seated',
  },
];

export const INTERPOL_PROMOTERS: PromoterAttribution[] = [
  {
    id: 'promo-marco',
    venue_id: 'interpol-cebu',
    ref_code: 'marco',
    full_name: 'Marco Reyes',
    handle: '@marco.cebu',
    commission_rate: 0.1,
    tables_booked: 4,
    total_volume_php: 68000,
  },
  {
    id: 'promo-camille',
    venue_id: 'interpol-cebu',
    ref_code: 'camille',
    full_name: 'Camille Uy',
    handle: '@camille.cebu',
    commission_rate: 0.1,
    tables_booked: 3,
    total_volume_php: 45000,
  },
  {
    id: 'promo-javi',
    venue_id: 'interpol-cebu',
    ref_code: 'javi',
    full_name: 'Javi Soriano',
    handle: '@javi.cebu',
    commission_rate: 0.1,
    tables_booked: 2,
    total_volume_php: 20000,
  },
];

export function formatPhpCurrency(amount: number): string {
  return `₱${Math.round(amount).toLocaleString('en-PH')}`;
}

const CATEGORY_PRIORITY: Record<DrinkCatalogCategory, number> = {
  champagne: 0,
  cognac: 1,
  tequila: 2,
  scotch: 3,
  whisky: 4,
  vodka: 5,
  bourbon: 6,
  gin: 7,
  liqueur: 8,
  wines: 9,
  cocktails: 10,
  beers: 11,
  mixers: 12,
  food: 13,
  tobacco: 14,
};

const LEGACY_SKU_ALIAS: Record<string, string> = {
  'greygoose-750': 'grey-goose',
  greygoose: 'grey-goose',
  'dj-1942': 'don-julio-1942',
  dj1942: 'don-julio-1942',
  'moet-imperial': 'moet-chandon-brut',
  moet: 'moet-chandon-brut',
  'johnnie-black': 'johnnie-walker-black',
  'belvedere-700': 'belvedere',
  hennessy: 'hennessy-vsop',
  'mixer-cranberry': 'cranberry-juice',
  'mixer-tonic-6': 'tonic-water',
  'mixer-redbull-4': 'red-bull',
  'mixer-ginger-6': 'soda-water',
  'chaser-calamansi': 'canned-juices',
  'chaser-water-6': 'mineral-water',
  'chaser-ice-sparkler': 'heineken-bucket',
};

const KEYWORD_TO_SKU: Array<{ pattern: RegExp; skuId: string }> = [
  { pattern: /\b(clase\s*azul|volcan|mandala)\b/, skuId: 'clase-azul-reposado' },
  { pattern: /\b(don\s*julio|1942)\b/, skuId: 'don-julio-1942' },
  { pattern: /\b(patron|dobel|cristalino|blanco|400\s*conejos)\b/, skuId: 'patron-silver' },
  { pattern: /\b(cuervo|1800|cazadores|tequila)\b/, skuId: 'jose-cuervo-especial-reposado' },
  { pattern: /\b(dom\s*perignon|astoria\s*gold)\b/, skuId: 'dom-perignon' },
  { pattern: /\b(moet|chandon|champagne|imperial|astoria|martini\s*asti)\b/, skuId: 'moet-chandon-brut' },
  { pattern: /\b(hennessy|remy|cognac|vsop|\bxo\b)\b/, skuId: 'hennessy-vsop' },
  { pattern: /\b(belvedere|luminous)\b/, skuId: 'belvedere' },
  { pattern: /\b(grey\s*goose|greygoose)\b/, skuId: 'grey-goose' },
  { pattern: /\b(absolut|smirnoff|stoli|artisan|platinum|vodka)\b/, skuId: 'absolut-blue' },
  { pattern: /\b(jw\s*blue|johnnie.*blue|blue\s*dragon)\b/, skuId: 'johnnie-walker-blue' },
  { pattern: /\b(jw\s*gold|johnnie.*gold|xr\s*21)\b/, skuId: 'johnnie-walker-gold' },
  { pattern: /\b(chivas|dewar)\b/, skuId: 'chivas-regal-12y' },
  { pattern: /\b(macallan|glenfiddich|glenlivet|singleton|scotch)\b/, skuId: 'macallan-fine-oak-12y' },
  { pattern: /\b(jack\s*daniel|jim\s*beam|bourbon)\b/, skuId: 'jack-daniels' },
  { pattern: /\b(johnnie|walker|jw\s*black|bushmills|whisk(?:e)?y)\b/, skuId: 'johnnie-walker-black' },
  { pattern: /\b(bombay|tanqueray|hendrick|gin)\b/, skuId: 'bombay-sapphire' },
  { pattern: /\b(jager|baileys|disaronno|malibu|tequila\s*rose)\b/, skuId: 'jagermeister' },
  { pattern: /\b(chardonnay|moscato|shiraz|cabernet|sauvignon|memoro|castillo|rothbury|mapu|wine)\b/, skuId: 'yellow-tail-chardonnay' },
  { pattern: /\b(heineken|corona|san\s*miguel|sml|pilsen|red\s*horse|stallion|beer|mule)\b/, skuId: 'heineken' },
  { pattern: /\b(red\s*bull|redbull|energy)\b/, skuId: 'red-bull' },
  { pattern: /\bcranberry\b/, skuId: 'cranberry-juice' },
  { pattern: /\b(tonic|schweppes|sprite)\b/, skuId: 'tonic-water' },
  { pattern: /\b(ginger|club\s*soda|soda|coke)\b/, skuId: 'soda-water' },
  { pattern: /\bwater\b/, skuId: 'mineral-water' },
  { pattern: /\b(shooter|flaming|margarita|daiquiri|mojito|cocktail|long\s*island|mai\s*tai|zombie|cosmopolitan|pina\s*colada|exotic)\b/, skuId: 'margarita' },
  { pattern: /\b(pata|lechon|wingz|chicken|pizza|sisig|gambas|calamares|pork|fries)\b/, skuId: 'crispy-pata' },
  { pattern: /\b(marlboro|iqos|terea|zyn)\b/, skuId: 'marlboro' },
];

function normalizeCatalogKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const CATALOG_BY_SKU = new Map<string, DrinkCatalogItem>(
  INTERPOL_MENU_CATALOG.map((entry) => [entry.sku_id.toLowerCase(), entry])
);

const CATALOG_BY_NORMALIZED_NAME = new Map<string, DrinkCatalogItem>();
for (const entry of INTERPOL_MENU_CATALOG) {
  CATALOG_BY_NORMALIZED_NAME.set(normalizeCatalogKey(entry.name), entry);
  CATALOG_BY_NORMALIZED_NAME.set(normalizeCatalogKey(entry.shortName), entry);
}

export function matchCatalogItem(item: DrinkTicketItem): DrinkCatalogItem | null {
  const rawSku = item.sku_id?.trim().toLowerCase();
  if (rawSku) {
    const parsed = parseCartSkuKey(rawSku);
    const canonicalSlug = LEGACY_SKU_ALIAS[parsed.baseSlug] ?? parsed.baseSlug;
    const exactSku = CATALOG_BY_SKU.get(canonicalSlug);
    if (exactSku) return exactSku;
  }

  const normalizedName = normalizeCatalogKey(item.name || '');
  if (normalizedName) {
    const exactName = CATALOG_BY_NORMALIZED_NAME.get(normalizedName);
    if (exactName) return exactName;

    for (const { pattern, skuId } of KEYWORD_TO_SKU) {
      if (pattern.test(normalizedName)) {
        return CATALOG_BY_SKU.get(skuId) ?? null;
      }
    }
  }

  if (rawSku) {
    const normalizedSku = normalizeCatalogKey(rawSku);
    for (const { pattern, skuId } of KEYWORD_TO_SKU) {
      if (pattern.test(normalizedSku)) {
        return CATALOG_BY_SKU.get(skuId) ?? null;
      }
    }
  }

  return null;
}

/**
 * Resolves a ticket's line items to deduplicated dark-studio product assets,
 * prioritizing flagship spirits/champagne ahead of cocktails, mixers, and bar chow.
 */
export function getTicketBottleImages(
  items: DrinkTicketItem[],
  maxImages = 3
): TicketBottleImage[] {
  if (!Array.isArray(items) || items.length === 0 || maxImages <= 0) {
    return [];
  }

  const byImageUrl = new Map<
    string,
    TicketBottleImage & { totalQty: number }
  >();

  for (const item of items) {
    const catalogItem = matchCatalogItem(item);
    if (!catalogItem?.imageUrl) continue;

    const unitPricePhp = Math.max(
      Number(item.unit_price_php) || 0,
      catalogItem.unit_price_php
    );
    const qty = Math.max(1, Number(item.qty) || 1);
    const existing = byImageUrl.get(catalogItem.imageUrl);

    if (existing) {
      existing.totalQty += qty;
      if (unitPricePhp > existing.unitPricePhp) {
        existing.unitPricePhp = unitPricePhp;
      }
    } else {
      byImageUrl.set(catalogItem.imageUrl, {
        skuId: catalogItem.sku_id,
        name: catalogItem.shortName || catalogItem.name,
        imageUrl: catalogItem.imageUrl,
        category: catalogItem.category,
        unitPricePhp,
        totalQty: qty,
      });
    }
  }

  return Array.from(byImageUrl.values())
    .sort((a, b) => {
      const catDiff = CATEGORY_PRIORITY[a.category] - CATEGORY_PRIORITY[b.category];
      if (catDiff !== 0) return catDiff;
      if (b.unitPricePhp !== a.unitPricePhp) return b.unitPricePhp - a.unitPricePhp;
      return b.totalQty - a.totalQty;
    })
    .slice(0, maxImages)
    .map(({ totalQty: _totalQty, ...rest }) => rest);
}
