import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import * as s from './schemas.js'
import { AppError } from './store.js'

const orderId = z.object({ order_id: z.string().optional() })
const tool = (method, description, inputSchema, outputSchema, annotations = {}) =>
  ({ method, description, inputSchema, outputSchema, annotations })
const readOnly = { readOnlyHint: true }

export const tools = {
  search_restaurants: tool('search', 'Find restaurants and matching dishes in your delivery city. Filter by cuisine, dish or restaurant query, diet, allergens, price, spice, rating and maximum ETA. Results respect profile restrictions.', s.filters,
    z.object({ restaurants: z.array(s.restaurant.extend({ matching_dishes: z.array(s.dish) })) }), readOnly),
  get_menu: tool('menu', 'Get a restaurant menu filtered by your profile and optional preferences. Cuisine, city, and open_only are search filters.', s.filters.omit({ cuisine: true, city: true, open_only: true }).extend({ restaurant_id: z.string() }),
    z.object({ restaurant: s.restaurant, dishes: z.array(s.dish) }), readOnly),
  add_to_cart: tool('edit', 'Edit your cart. add increments quantity, set assigns it, remove deletes dish_id, replace swaps replace_dish_id for dish_id, and clear empties the cart. Pass request-specific constraints when adding or editing. A cart uses one restaurant.', s.edit, s.cart),
  view_cart: tool('cart', 'Read your current cart, quantities, total, and ETA.', z.object({}), s.cart, readOnly),
  get_usual: tool('usual', 'Find the most frequently ordered meal that still fits the current profile and request constraints. Set add=true only on an explicit reorder request. Adding requires an empty cart and still needs preview and confirmation.',
    z.object({ add: z.boolean().default(false), constraints: s.constraints.optional() }),
    z.object({ usual: z.object({ cart: s.cart, times_ordered: z.number().int() }).nullable() })),
  preview_order: tool('preview', 'Get a five-minute confirmation ID for the current cart. Show the user the total, cart and ETA and ask for consent before placing.', z.object({ constraints: s.constraints.optional() }), s.preview),
  place_order: tool('place', 'Place only after the user consents to the preview. Requires its confirmation_id. For totals above ₹2,000, the first call returns a second preview. Show it and obtain fresh consent before using its new ID.', z.object({ confirmation_id: z.uuid() }),
    z.object({ order: s.order.optional(), preview: s.preview.optional() }), { destructiveHint: false }),
  track_order: tool('track', 'Get the status of your order. Omit order_id for the latest order.', orderId, s.order, readOnly),
  cancel_order: tool('cancel', 'Cancel an order at the user’s explicit request, before it is out for delivery. Omit order_id for the latest order.', orderId, s.order),
}

export function createMcp(commerce, user) {
  const server = new McpServer({ name: 'twiggy', version: '1.0.0' })
  for (const [name, definition] of Object.entries(tools)) {
    server.registerTool(name, definition, async args => {
      try {
        const data = await commerce[definition.method](user, args)
        const structuredContent = definition.outputSchema.parse(data)
        return { structuredContent, content: [{ type: 'text', text: JSON.stringify(structuredContent) }] }
      } catch (error) {
        if (!(error instanceof AppError)) console.error(error)
        return { isError: true, content: [{ type: 'text', text: error instanceof AppError ? error.message : 'Twiggy could not complete this tool call.' }] }
      }
    })
  }
  return server
}

export async function connectLocal(commerce, user) {
  const server = createMcp(commerce, user)
  const client = new Client({ name: 'genie', version: '1.0.0' })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  try {
    await client.connect(clientTransport)
  } catch (error) {
    await server.close()
    throw error
  }
  return { client, close: async () => { await client.close(); await server.close() } }
}
