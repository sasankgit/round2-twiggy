import { admin } from './config.js'

export class AppError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

export function unwrap({ data, error }) {
  if (error) throw new Error(error.message)
  return data
}

const accounts = () => admin.from('twiggy_accounts')
const initialState = () => ({ profile: null, cart: [], orders: [], confirmation: null })

async function row(user) {
  return unwrap(await accounts().select('state,revision').eq('user_id', user).maybeSingle())
}

export async function read(user) {
  return (await row(user))?.state ?? initialState()
}

export async function update(user, mutate) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const current = await row(user)
    const state = current?.state ?? initialState()
    const result = mutate(state)
    const saved = current
      ? await accounts().update({ state, revision: current.revision + 1 })
        .eq('user_id', user).eq('revision', current.revision).select('user_id')
      : await accounts().upsert({ user_id: user, state }, { onConflict: 'user_id', ignoreDuplicates: true })
        .select('user_id')
    if (unwrap(saved).length) return result
  }
  throw new AppError('Your account changed concurrently. Please retry.', 409)
}

async function all(table) {
  const records = []
  for (let start = 0; ; start += 500) {
    const page = unwrap(await admin.from(table).select('data').order('id').range(start, start + 499))
    records.push(...page.map(row => row.data))
    if (page.length < 500) return records
  }
}

export async function loadCatalog() {
  const [restaurants, dishes] = await Promise.all([all('twiggy_restaurants'), all('twiggy_dishes')])
  if (!restaurants.length || !dishes.length) throw new Error('Catalog is empty. Run npm run seed.')
  return { restaurants, dishes }
}
