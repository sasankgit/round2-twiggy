import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { z } from 'zod'
import { admin, publicAuth, required } from './config.js'
import { AppError, loadCatalog, unwrap } from './store.js'
import { commerce } from './commerce.js'
import { createMcp, tools } from './mcp.js'
import { genie } from './genie.js'
import { profile } from './schemas.js'

const api = commerce(await loadCatalog())
const chat = genie(api)
const app = express()
const port = Number(process.env.PORT || 3001)
const allowedMcpOrigins = new Set((process.env.MCP_ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean))

app.disable('x-powered-by')
app.use(express.json({ limit: '32kb' }))
app.use(['/api', '/mcp'], (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store')
  next()
})

async function authenticated(req, res, next) {
  const token = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  const user = token && (await admin.auth.getUser(token)).data?.user
  if (!user) {
    res.setHeader('WWW-Authenticate', 'Bearer')
    throw new AppError('A valid Twiggy bearer token is required.', 401)
  }
  req.user = user.id
  next()
}

app.get('/api/config', (_req, res) => res.json({
  supabaseUrl: required('SUPABASE_URL'), supabaseAnonKey: required('SUPABASE_ANON_KEY'), cities: api.cities,
}))

app.post('/api/eval/token', async (req, res) => {
  if (process.env.ENABLE_EVAL_TOKEN !== 'true') throw new AppError('Eval accounts are disabled.', 404)
  const accountProfile = profile.parse(req.body)
  const name = randomUUID()
  const email = name + '@eval.twiggy.example'
  const password = randomUUID() + '!aA9'
  const { user } = unwrap(await admin.auth.admin.createUser({ email, password, email_confirm: true }))
  try {
    await api.setProfile(user.id, accountProfile)
    const { session } = unwrap(await publicAuth().auth.signInWithPassword({ email, password }))
    res.json({ token: session.access_token })
  } catch (error) {
    await admin.auth.admin.deleteUser(user.id)
    throw error
  }
})

app.use('/mcp', (req, _res, next) => {
  const origin = req.get('origin')
  if (origin && !allowedMcpOrigins.has(origin)) throw new AppError('MCP origin is not allowed.', 403)
  next()
}, authenticated)

app.post('/mcp', async (req, res) => {
  const server = createMcp(api, req.user)
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  res.once('close', () => { void server.close().catch(console.error) })
  await server.connect(transport)
  await transport.handleRequest(req, res, req.body)
})

app.all('/mcp', (_req, res) => res.set('Allow', 'POST').status(405).json({
  jsonrpc: '2.0', id: null, error: { code: -32000, message: 'This stateless MCP endpoint accepts POST.' },
}))

app.use('/api', authenticated)
app.get('/api/profile', async (req, res) => res.json(await api.profile(req.user)))
app.put('/api/profile', async (req, res) => res.json(await api.setProfile(req.user, profile.parse(req.body))))
app.get('/api/cart', async (req, res) => res.json(await api.cart(req.user)))
app.get('/api/usual', async (req, res) => res.json(await api.usual(req.user)))
const ordersFor = async user => tools.track_order.outputSchema.array().parse(await api.orders(user))
app.get('/api/orders', async (req, res) => res.json(await ordersFor(req.user)))
app.get('/api/orders/events', async (req, res) => {
  const { emit, controller } = startStream(res)
  let previous
  let timeout
  const stop = setTimeout(() => res.end(), 5 * 60000)
  controller.signal.addEventListener('abort', () => {
    clearTimeout(timeout)
    clearTimeout(stop)
  }, { once: true })
  async function push() {
    try {
      const orders = await ordersFor(req.user)
      if (controller.signal.aborted || res.writableEnded) return
      const version = JSON.stringify(orders.map(({ id, status }) => [id, status]))
      if (version !== previous) {
        emit('orders', orders)
        previous = version
      } else {
        res.write(': keepalive\n\n')
      }
      timeout = setTimeout(push, 3500)
    } catch (error) {
      if (!controller.signal.aborted) {
        console.error(error)
        res.end()
      }
    }
  }
  await push()
})
app.get('/api/orders/:id', async (req, res) => res.json(tools.track_order.outputSchema.parse(await api.track(req.user, { order_id: req.params.id }))))
app.post('/api/restaurants/search', async (req, res) => {
  res.json(await api.search(req.user, tools.search_restaurants.inputSchema.parse(req.body)))
})
app.post('/api/restaurants/:id/menu', async (req, res) => {
  res.json(await api.menu(req.user, tools.get_menu.inputSchema.parse({ ...req.body, restaurant_id: req.params.id })))
})
app.post('/api/cart/edit', async (req, res) => res.json(await api.edit(req.user, tools.add_to_cart.inputSchema.parse(req.body))))

function startStream(res) {
  const controller = new AbortController()
  res.once('close', () => controller.abort())
  res.set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'X-Accel-Buffering': 'no' })
  res.flushHeaders()
  const emit = (event, data) => {
    if (!controller.signal.aborted && !res.writableEnded) res.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n')
  }
  return { controller, emit }
}

const messageSchema = z.object({ conversation: z.uuid(), message: z.string().trim().min(1).max(2000) })
app.post('/api/chat', async (req, res) => {
  const input = messageSchema.parse(req.body)
  const { controller, emit } = startStream(res)
  const heartbeat = setInterval(() => { if (!controller.signal.aborted) res.write(': keepalive\n\n') }, 12000)
  try {
    await chat({ ...input, user: req.user, emit, signal: controller.signal })
  } catch (error) {
    if (!controller.signal.aborted) {
      console.error(error)
      emit('error', { error: error instanceof AppError ? error.message : 'Genie could not finish this message. Please try again.' })
    }
  } finally {
    clearInterval(heartbeat)
    res.end()
  }
})

app.use('/api', (_req, _res, next) => next(new AppError('API route not found.', 404)))
const dist = fileURLToPath(new URL('../dist/', import.meta.url))
if (existsSync(dist)) {
  app.use(express.static(dist))
  app.get('/', (_req, res) => res.sendFile(dist + 'index.html'))
}

app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error)
  if (error instanceof z.ZodError) return res.status(400).json({
    error: error.issues.map(issue => [issue.path.join('.'), issue.message].filter(Boolean).join(' · ')).join('\n'),
  })
  const status = error instanceof AppError ? error.status : error.status === 400 || error.status === 413 ? error.status : 500
  if (status === 500) console.error(error)
  res.status(status).json({ error: status === 500 ? 'Twiggy could not complete the request.' : error.message })
})

app.listen(port, () => console.log('Twiggy listening on port %d', port))
