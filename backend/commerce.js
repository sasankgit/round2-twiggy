import { randomUUID } from 'node:crypto'
import { AppError, read, update } from './store.js'
import { compatible } from './diet.js'
import { cityCenters, distanceKm } from '../shared/location.js'

const lifecycle = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']
const confirmationMinutes = 5

function travel(restaurant, profile) {
  const distance = distanceKm(profile.location ?? cityCenters[profile.city], restaurant)
  return 5 + Math.ceil(distance * 1.25 * 60 / 24)
}

function publicRestaurant({ id, name, city, cuisine, rating, is_open, open_hours }) {
  return { id, name, city, cuisine, rating, is_open, open_hours }
}

function activeProfile(state) {
  if (!state.profile) throw new AppError('Set up your delivery profile first.', 409)
  return state.profile
}

function orderStatus(order) {
  if (order.cancelled_at) return { ...order, status: 'CANCELLED' }
  const seconds = (Date.now() - Date.parse(order.placed_at)) / 1000
  const phase = [10, 25, 50, 80].filter(threshold => seconds >= threshold).length
  return { ...order, status: lifecycle[phase] }
}

export function commerce({ restaurants, dishes }) {
  const restaurantById = new Map(restaurants.map(item => [item.id, item]))
  const dishById = new Map(dishes.map(item => [item.id, item]))
  const menus = Map.groupBy(dishes, item => item.restaurant_id)
  const find = (index, id, kind) => {
    const item = index.get(id)
    if (!item) throw new AppError(kind + ' not found.', 404)
    return item
  }

  function selectDishes(restaurant, profile, options) {
    const trip = travel(restaurant, profile)
    return (menus.get(restaurant.id) ?? []).flatMap(item => {
      const eta_minutes = item.prep_minutes + trip
      if (!compatible(item, profile, options) || (options.veg_only && item.veg_type !== 'veg')
        || item.price > Math.min(profile.budget, options.max_price ?? Infinity, options.max_total ?? Infinity)
        || eta_minutes > (options.max_eta ?? Infinity)) return []
      return [{ ...item, eta_minutes }]
    }).sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes)
  }

  function matches(query, ...values) {
    const words = query?.toLowerCase().split(/\s+/).filter(Boolean) ?? []
    const wordsInValues = values.join(' ').toLowerCase()
    return words.every(word => wordsInValues.includes(word))
  }

  function cartFor(state) {
    const profile = activeProfile(state)
    const rules = state.constraints ?? {}
    const items = state.cart.map(({ id, quantity }) => {
      const item = find(dishById, id, 'Dish')
      const restaurant = find(restaurantById, item.restaurant_id, 'Restaurant')
      return { ...item, quantity, line_total: quantity * item.price, eta_minutes: item.prep_minutes + travel(restaurant, profile) }
    })
    return {
      restaurant: items.length ? publicRestaurant(restaurantById.get(items[0].restaurant_id)) : null,
      items, total: items.reduce((sum, item) => sum + item.line_total, 0),
      eta_minutes: items.length ? Math.max(...items.map(item => item.eta_minutes)) : null,
      budget: Math.min(profile.budget, rules.max_total ?? Infinity), constraints: rules,
    }
  }

  function validateCart(cart, profile) {
    if (!cart.restaurant) throw new AppError('Your cart is empty.')
    if (!cart.restaurant.is_open) throw new AppError('This restaurant is closed.', 409)
    if (cart.restaurant.city !== profile.city) throw new AppError('This restaurant is outside your delivery city.')
    if (cart.items.some(item => item.restaurant_id !== cart.restaurant.id)) throw new AppError('Use one restaurant per cart.')
    if (cart.items.some(item => !compatible(item, profile, cart.constraints))) {
      throw new AppError('A cart item conflicts with your diet, allergens, or spice constraints.')
    }
    if (cart.total > cart.budget) throw new AppError('Cart total ₹' + cart.total + ' exceeds the ₹' + cart.budget + ' budget.')
    if (cart.eta_minutes > (cart.constraints.max_eta ?? Infinity)) throw new AppError('Cart exceeds the requested delivery ETA.')
  }

  function makePreview(state, cart, second = false) {
    const confirmation = {
      confirmation_id: randomUUID(),
      expires_at: new Date(Date.now() + confirmationMinutes * 60000).toISOString(),
      requires_second_confirmation: cart.total > 2000 && !second,
    }
    state.confirmation = confirmation
    return { ...confirmation, cart }
  }

  function findOrder(state, id) {
    return find(new Map(state.orders.map(item => [item.id, item])), id ?? state.orders.at(-1)?.id, 'Order')
  }

  function usualFor(state, constraints) {
    const profile = activeProfile(state)
    const candidates = new Map()
    for (const order of [...state.orders].reverse()) {
      if (order.cancelled_at) continue
      const items = order.cart.items.map(item => ({ id: item.id, quantity: item.quantity }))
        .sort((a, b) => a.id.localeCompare(b.id))
      const key = JSON.stringify(items)
      const other = candidates.get(key)
      if (other) {
        other.times_ordered++
        continue
      }
      try {
        const cart = cartFor({ profile, cart: items, constraints })
        validateCart(cart, profile)
        candidates.set(key, { cart, times_ordered: 1 })
      } catch (error) {
        if (!(error instanceof AppError)) throw error
      }
    }
    return [...candidates.values()].sort((a, b) => b.times_ordered - a.times_ordered)[0] ?? null
  }

  return {
    cities: [...new Set(restaurants.map(item => item.city))],
    async profile(user) { return (await read(user)).profile },
    setProfile(user, profile) {
      return update(user, state => {
        state.profile = profile
        state.confirmation = null
        if (state.cart.length) {
          try {
            validateCart(cartFor(state), profile)
          } catch (error) {
            if (!(error instanceof AppError)) throw error
            state.cart = []
            state.constraints = {}
          }
        }
        return profile
      })
    },
    async search(user, options) {
      const profile = activeProfile(await read(user))
      if (options.city && options.city !== profile.city) return { restaurants: [] }
      const results = restaurants.flatMap(restaurant => {
        if (restaurant.city !== profile.city || (options.open_only && !restaurant.is_open)
          || restaurant.rating < (options.min_rating ?? 0)
          || !matches(options.cuisine, restaurant.cuisine)) return []
        const items = selectDishes(restaurant, profile, options)
          .filter(item => matches(options.query, restaurant.name, restaurant.cuisine, item.name, restaurant.id, item.id))
        if (!items.length) return []
        return [{ ...publicRestaurant(restaurant), matching_dishes: items.slice(0, 4) }]
      })
      results.sort((a, b) => b.rating - a.rating || a.matching_dishes[0].eta_minutes - b.matching_dishes[0].eta_minutes)
      return { restaurants: results.slice(0, options.limit) }
    },
    async menu(user, { restaurant_id, ...options }) {
      const profile = activeProfile(await read(user))
      const restaurant = find(restaurantById, restaurant_id, 'Restaurant')
      if (restaurant.city !== profile.city) throw new AppError('This restaurant is outside your delivery city.')
      const selected = selectDishes(restaurant, profile, options)
        .filter(item => matches(options.query, item.name, item.id) && item.rating >= (options.min_rating ?? 0))
      return { restaurant: publicRestaurant(restaurant), dishes: selected.slice(0, options.limit) }
    },
    edit(user, { action, dish_id, replace_dish_id, quantity, constraints }) {
      return update(user, state => {
        activeProfile(state)
        const existing = state.cart.find(item => item.id === dish_id)
        if (action === 'clear') {
          state.cart = []
        } else {
          find(dishById, dish_id, 'Dish')
          if (action === 'remove') {
            if (!existing) throw new AppError('Dish is not in your cart.', 404)
            state.cart = state.cart.filter(item => item.id !== dish_id)
          } else if (action === 'replace') {
            const previous = state.cart.find(item => item.id === replace_dish_id)
            if (!previous) throw new AppError('The dish to replace is not in your cart.', 404)
            state.cart = state.cart.filter(item => item.id !== replace_dish_id && item.id !== dish_id)
            state.cart.push({ id: dish_id, quantity: (quantity ?? previous.quantity) + (existing === previous ? 0 : existing?.quantity ?? 0) })
          } else if (existing) {
            existing.quantity = action === 'set' ? quantity ?? 1 : existing.quantity + (quantity ?? 1)
          } else {
            state.cart.push({ id: dish_id, quantity: quantity ?? 1 })
          }
        }
        if (state.cart.some(item => item.quantity > 99)) throw new AppError('Maximum quantity is 99 per dish.')
        state.constraints = state.cart.length ? { ...state.constraints, ...constraints } : {}
        const cart = cartFor(state)
        if (cart.items.length) validateCart(cart, state.profile)
        state.confirmation = null
        return cart
      })
    },
    async cart(user) { return cartFor(await read(user)) },
    async usual(user, { constraints, add = false } = {}) {
      if (!add) return { usual: usualFor(await read(user), constraints) }
      return update(user, state => {
        if (state.cart.length) throw new AppError('Your cart already has items. Review it before reordering a past meal.', 409)
        const usual = usualFor(state, constraints)
        if (!usual) return { usual: null }
        state.cart = usual.cart.items.map(item => ({ id: item.id, quantity: item.quantity }))
        state.constraints = usual.cart.constraints
        state.confirmation = null
        return { usual }
      })
    },
    preview(user, { constraints } = {}) {
      return update(user, state => {
        state.constraints = { ...state.constraints, ...constraints }
        const cart = cartFor(state)
        validateCart(cart, state.profile)
        return makePreview(state, cart)
      })
    },
    place(user, { confirmation_id }) {
      return update(user, state => {
        const current = state.confirmation
        if (!current || current.confirmation_id !== confirmation_id || Date.parse(current.expires_at) <= Date.now()) {
          throw new AppError('Preview your current cart to get a valid confirmation ID.', 409)
        }
        const cart = cartFor(state)
        validateCart(cart, state.profile)
        if (current.requires_second_confirmation) return { preview: makePreview(state, cart, true) }
        const order = {
          id: randomUUID(), cart, delivery: state.profile,
          placed_at: new Date().toISOString(), cancelled_at: null,
        }
        state.orders.push(order)
        state.cart = []
        state.constraints = {}
        state.confirmation = null
        return { order: orderStatus(order) }
      })
    },
    async orders(user) { return (await read(user)).orders.map(orderStatus).reverse() },
    async track(user, { order_id }) { return orderStatus(findOrder(await read(user), order_id)) },
    cancel(user, { order_id }) {
      return update(user, state => {
        const order = findOrder(state, order_id)
        if (['OUT_FOR_DELIVERY', 'DELIVERED'].includes(orderStatus(order).status)) {
          throw new AppError('This order can no longer be cancelled.', 409)
        }
        order.cancelled_at ??= new Date().toISOString()
        return orderStatus(order)
      })
    },
  }
}
