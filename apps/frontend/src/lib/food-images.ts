import biryani from '../assets/food/biryani.jpg';
import burger from '../assets/food/burger.jpg';
import dosa from '../assets/food/dosa.jpg';
import paneer from '../assets/food/paneer.jpg';
import pasta from '../assets/food/pasta.jpg';
import hero from '../assets/food/hero-restaurant.webp';

export const editorialImages = { hero, paneer, dosa, biryani, burger, pasta };
export function illustrativeFoodImage(name: string): string {
  const value = name.toLowerCase();
  if (/dosa|idli|uttapam|vada/.test(value)) return dosa;
  if (/biryani|rice|pulao/.test(value)) return biryani;
  if (/burger|sandwich|wrap/.test(value)) return burger;
  if (/pasta|noodle|spaghetti/.test(value)) return pasta;
  if (/paneer|tikka|kebab/.test(value)) return paneer;
  return hero;
}
