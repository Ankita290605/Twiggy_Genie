import biryani from '../assets/food/biryani.jpg';
import burger from '../assets/food/burger.jpg';
import dosa from '../assets/food/dosa.jpg';
import paneer from '../assets/food/paneer.jpg';
import pasta from '../assets/food/pasta.jpg';
import hero from '../assets/food/hero-restaurant.webp';
import pizza from '../assets/food/pizza.jpg';
import noodles from '../assets/food/noodles.jpg';
import dessert from '../assets/food/dessert.jpg';
import beverage from '../assets/food/beverage.jpg';
import chole from '../assets/food/chole-bhature.jpg';
import snack from '../assets/food/snack.jpg';
import neutral from '../assets/food/neutral-plate.svg';
import type { Restaurant } from './types';

export const editorialImages = { hero, paneer, dosa, biryani, burger, pasta };
/** Illustrations are category cues only; unknown or potentially misleading matches stay neutral. */
export function illustrativeFoodImage(name: string, vegType?: string): string {
  const value = name.toLowerCase();
  const nonveg = vegType === 'nonveg' || (!vegType && /\b(?:chicken|mutton|fish|prawn|meat|beef)\b/.test(value));
  if (/chole|chhole|bhature|bhatura/.test(value)) return chole;
  if (/dosa|idli|uttapam|vada/.test(value)) return dosa;
  if (/gulab|jamun|dessert|sweet|mithai|halwa|kheer|rasgulla/.test(value)) return dessert;
  if (/lassi|shake|smoothie|juice|beverage|drink/.test(value)) return beverage;
  if (/samosa|pakora|chaat|street food/.test(value)) return snack;
  if (/paneer|tikka/.test(value) && !nonveg) return paneer;
  if (/biryani|pulao/.test(value)) return biryani;
  if (/pizza/.test(value) && !nonveg) return pizza;
  if (/noodle|chow mein|chowmein|hakka/.test(value) && !nonveg) return noodles;
  if (/pasta|spaghetti/.test(value)) return pasta;
  if (/burger|sandwich|wrap/.test(value) && nonveg) return burger;
  return neutral;
}

export function illustrativeRestaurantImage(restaurant: Pick<Restaurant, 'id' | 'cuisine'>): string {
  const cuisine = restaurant.cuisine.toLowerCase();
  const choices = /north indian|punjabi|mughlai/.test(cuisine) ? [paneer, chole]
    : /south indian/.test(cuisine) ? [dosa]
      : /chinese|asian/.test(cuisine) ? [noodles]
        : /biryani/.test(cuisine) ? [biryani]
          : /street|snack/.test(cuisine) ? [snack, chole]
            : /dessert|sweet/.test(cuisine) ? [dessert, beverage]
              : /italian|pizza/.test(cuisine) ? [pizza, pasta]
                : [neutral];
  const hash = [...restaurant.id].reduce((value, char) => value * 31 + char.charCodeAt(0), 0);
  return choices[Math.abs(hash) % choices.length]!;
}
