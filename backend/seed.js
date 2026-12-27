import { readFile } from 'node:fs/promises'
import { admin } from './config.js'
import { unwrap } from './store.js'

const directory = new URL('../data/', import.meta.url)
for (const kind of ['restaurants', 'dishes']) {
  const records = JSON.parse(await readFile(new URL(kind + '.json', directory), 'utf8'))
  for (let offset = 0; offset < records.length; offset += 250) {
    const batch = records.slice(offset, offset + 250).map(data => ({ id: data.id, data }))
    unwrap(await admin.from('twiggy_' + kind).upsert(batch))
  }
  console.log('Seeded %s %s', records.length, kind)
}
