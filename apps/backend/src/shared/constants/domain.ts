export const SUPPORTED_CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
] as const;

export type SupportedCity = (typeof SUPPORTED_CITIES)[number];

export const CITY_ALIASES: Readonly<Record<string, SupportedCity>> = {
  bengaluru: 'Bengaluru',
  bangalore: 'Bengaluru',
  blr: 'Bengaluru',
  mumbai: 'Mumbai',
  bombay: 'Mumbai',
  bom: 'Mumbai',
  delhi: 'Delhi',
  'new delhi': 'Delhi',
  'new-delhi': 'Delhi',
  ncr: 'Delhi',
  del: 'Delhi',
  hyderabad: 'Hyderabad',
  hyd: 'Hyderabad',
  chennai: 'Chennai',
  madras: 'Chennai',
  maa: 'Chennai',
  pune: 'Pune',
  poona: 'Pune',
  pnq: 'Pune',
};

/**
 * Deterministic city-center fallback coordinates used when an account
 * (such as an evaluation account) does not supply explicit lat/lng.
 * Stored alongside locationSource = 'city_default' so they remain
 * distinguishable from user-provided coordinates ('user').
 */
export const CITY_CENTER_COORDINATES: Readonly<
  Record<SupportedCity, { readonly lat: number; readonly lng: number }>
> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

export const USER_DIETS = ['veg', 'nonveg', 'jain', 'eggetarian'] as const;

export type UserDiet = (typeof USER_DIETS)[number];

export const USER_DIET_ALIASES: Readonly<Record<string, UserDiet>> = {
  veg: 'veg',
  vegetarian: 'veg',
  pure_veg: 'veg',
  nonveg: 'nonveg',
  'non-veg': 'nonveg',
  'non veg': 'nonveg',
  non_veg: 'nonveg',
  nonvegetarian: 'nonveg',
  'non-vegetarian': 'nonveg',
  jain: 'jain',
  eggetarian: 'eggetarian',
  egg: 'eggetarian',
  'ovo-vegetarian': 'eggetarian',
  ovo_vegetarian: 'eggetarian',
};

export const DISH_VEG_TYPES = ['veg', 'egg', 'nonveg'] as const;

export type DishVegType = (typeof DISH_VEG_TYPES)[number];

/**
 * Canonical allergen identifiers derived directly from dataset/dishes.json
 * and dataset/intents.json.
 */
export const CANONICAL_ALLERGENS = [
  'dairy',
  'egg',
  'gluten',
  'peanut',
  'shellfish',
  'soy',
  'tree_nut',
] as const;

export type CanonicalAllergen = (typeof CANONICAL_ALLERGENS)[number];

export const ALLERGEN_ALIASES: Readonly<Record<string, CanonicalAllergen>> = {
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  egg: 'egg',
  eggs: 'egg',
  gluten: 'gluten',
  wheat: 'gluten',
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  shellfish: 'shellfish',
  shell_fish: 'shellfish',
  crustacean: 'shellfish',
  crustaceans: 'shellfish',
  shrimp: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  soybeans: 'soy',
  tree_nut: 'tree_nut',
  tree_nuts: 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  walnut: 'tree_nut',
  walnuts: 'tree_nut',
  pistachio: 'tree_nut',
  pistachios: 'tree_nut',
};

export const LOCATION_SOURCES = ['user', 'city_default'] as const;

export type LocationSource = (typeof LOCATION_SOURCES)[number];

export const ACCOUNT_TYPES = ['standard', 'eval'] as const;

export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const MIN_PASSWORD_LENGTH = 8;
// bcrypt silently truncates passwords longer than 72 UTF-8 bytes
export const MAX_PASSWORD_BYTES = 72;
export const MAX_MONETARY_AMOUNT = 1_000_000;
