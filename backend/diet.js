const aliases = new Map(Object.entries({
  peanuts: 'peanut', groundnut: 'peanut', groundnuts: 'peanut',
  eggs: 'egg', milk: 'dairy', lactose: 'dairy', tree_nuts: 'tree_nut',
  almonds: 'tree_nut', cashews: 'tree_nut', walnuts: 'tree_nut',
  soya: 'soy', soybeans: 'soy', prawn: 'shellfish', prawns: 'shellfish',
  shrimp: 'shellfish', crab: 'shellfish', wheat: 'gluten', moongfali: 'peanut', moongphali: 'peanut', anda: 'egg',
}))

const catalogAllergens = ['peanut', 'tree_nut', 'egg', 'dairy', 'soy', 'shellfish', 'gluten']
const allergyWords = [...catalogAllergens, ...aliases.keys(), 'nuts', 'nut', 'tree nuts'].join('|')
const allergenTerms = new RegExp('\\b(?:' + allergyWords + ')\\b', 'gi')
const allergenList = new RegExp(
  '\\b(?:no|without|avoid|allergic to|allergy to|bina)\\s+((?:' + allergyWords + ')\\b'
  + '(?:\\s*(?:,|and|or|/)\\s*(?:' + allergyWords + ')\\b)*)',
  'gi',
)
const allergenFree = new RegExp('\\b(' + allergyWords + ')[- ]free\\b', 'gi')

function allergyLabels(value) {
  const name = value.toLowerCase().trim().replaceAll(/[ -]+/g, '_')
  if (name === 'nuts' || name === 'nut') return ['peanut', 'tree_nut']
  return [aliases.get(name) ?? name]
}

export function requestConstraints(message, previous) {
  const rules = { ...previous }
  const terms = [
    ...Array.from(message.matchAll(allergenList), match => match[1].match(allergenTerms) ?? []).flat(),
    ...Array.from(message.matchAll(allergenFree), match => match[1]),
  ]
  if (terms.length) {
    rules.exclude_allergens = [...new Set([...(rules.exclude_allergens ?? []), ...terms.flatMap(allergyLabels)])]
  }
  const budget = message.match(/\b(?:under|below|at most|up to|max(?:imum)?(?: budget)?(?: of)?|budget(?: is| of)?)\s*(?:₹|rs\.?\s*)?\s*(\d[\d,]*)(?!\d)(?!\s*(?:min|hours?))/i)
    ?? message.match(/(?:₹\s*|\b)(\d[\d,]*)\s*(?:rupees?\s+)?(?:ke andar|se kam|tak)\b/i)
  if (budget) {
    const amount = Number(budget[1].replaceAll(',', ''))
    if (amount > 0 && amount <= 100000) rules.max_total = amount
  }
  const eta = message.match(/\b(?:in|within|under|at most)\s+(\d+)\s*(?:min(?:ute)?s?)\b/i)
    ?? message.match(/\b(\d+)\s*(?:min(?:ute)?s?)\s*(?:mein|me|ke andar)\b/i)
  if (eta && Number(eta[1]) > 0 && Number(eta[1]) <= 180) rules.max_eta = Number(eta[1])
  if (/\bjain\b/i.test(message)) rules.diet = 'jain'
  else if (/\b(?:vegetarian|veg)\b/i.test(message) && !/\bnon[- ]?(?:vegetarian|veg)\b/i.test(message)) rules.diet = 'veg'
  return rules
}

export function combineConstraints(suggested = {}, explicit = {}) {
  const result = { ...suggested, ...explicit }
  for (const key of ['max_total', 'max_eta', 'max_spice']) {
    if (suggested[key] !== undefined && explicit[key] !== undefined) result[key] = Math.min(suggested[key], explicit[key])
  }
  if (suggested.exclude_allergens || explicit.exclude_allergens) {
    result.exclude_allergens = [...new Set([...(explicit.exclude_allergens ?? []), ...(suggested.exclude_allergens ?? [])])]
  }
  return result
}

export function compatible(item, profile, rules = {}) {
  const diets = [profile.diet, rules.diet].filter(Boolean)
  const blocked = new Set([...profile.allergens, ...(rules.exclude_allergens ?? [])].flatMap(allergyLabels))
  return diets.every(diet => {
    if (diet === 'jain') return item.veg_type === 'veg' && item.jain_friendly
    if (diet === 'veg') return item.veg_type === 'veg'
    if (diet === 'eggetarian') return item.veg_type !== 'nonveg'
    return true
  }) && !item.allergens.flatMap(allergyLabels).some(name => blocked.has(name))
    && item.spice_level >= (rules.min_spice ?? 1) && item.spice_level <= (rules.max_spice ?? 5)
}
