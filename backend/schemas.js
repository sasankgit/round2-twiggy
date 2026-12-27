import { z } from 'zod'

export const diets = ['veg', 'jain', 'eggetarian', 'nonveg']
export const cities = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']
export const city = z.string().trim().transform(value => cities.find(city => city.toLowerCase() === value.toLowerCase()) ?? value)
  .pipe(z.enum(cities))
export const money = z.number().finite().positive().max(100000)
export const allergens = z.array(z.string().trim().min(1).max(60)).max(30)
export const profile = z.object({
  city,
  diet: z.enum(diets),
  allergens: allergens.default([]),
  budget: money.default(500),
  address: z.string().trim().min(1).max(300).optional(),
  location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
})

export const constraints = z.object({
  diet: z.enum(diets).optional(),
  exclude_allergens: allergens.optional(),
  max_total: money.optional(),
  max_eta: z.number().int().positive().max(180).optional(),
  min_spice: z.number().int().min(1).max(5).optional(),
  max_spice: z.number().int().min(1).max(5).optional(),
})

export const filters = constraints.extend({
  city: city.optional(),
  query: z.string().trim().max(160).optional(),
  cuisine: z.string().trim().max(80).optional(),
  veg_only: z.boolean().optional(),
  max_price: money.optional(),
  min_rating: z.number().min(0).max(5).optional(),
  open_only: z.boolean().default(true),
  limit: z.number().int().min(1).max(25).default(10),
})

export const dish = z.object({
  id: z.string(), restaurant_id: z.string(), name: z.string(),
  veg_type: z.enum(['veg', 'egg', 'nonveg']), jain_friendly: z.boolean(),
  spice_level: z.number(), allergens: z.array(z.string()), price: z.number(),
  prep_minutes: z.number(), rating: z.number(), eta_minutes: z.number(),
})

export const restaurant = z.object({
  id: z.string(), name: z.string(), city: z.string(), cuisine: z.string(),
  rating: z.number(), is_open: z.boolean(), open_hours: z.string(),
})

export const cart = z.object({
  restaurant: restaurant.nullable(),
  items: z.array(dish.extend({ quantity: z.number(), line_total: z.number() })),
  total: z.number(), eta_minutes: z.number().nullable(), budget: z.number(),
  constraints,
})

export const preview = z.object({
  cart, confirmation_id: z.string(), expires_at: z.string(),
  requires_second_confirmation: z.boolean(),
})

export const order = z.object({
  id: z.string(), cart, placed_at: z.string(), cancelled_at: z.string().nullable(),
  status: z.enum(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']),
})

export const edit = z.object({
  action: z.enum(['add', 'set', 'remove', 'replace', 'clear']).default('add'),
  dish_id: z.string().optional(),
  replace_dish_id: z.string().optional(),
  quantity: z.number().int().min(1).max(99).optional(),
  constraints: constraints.optional(),
})
