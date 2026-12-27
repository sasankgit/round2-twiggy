import { useEffect, useRef, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { readEvents } from '../shared/events.js'

const money = value => '₹' + (value ?? 0).toLocaleString('en-IN')
const button = 'rounded-lg bg-orange-700 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-800 disabled:opacity-50'
const secondary = 'rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium hover:bg-stone-100 disabled:opacity-50'
const panel = 'rounded-xl border border-stone-200 bg-white p-5'

async function request(path, token, options = {}) {
  const response = await fetch('/api' + path, {
    ...options,
    headers: {
      ...(options.body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: 'Bearer ' + token }),
    },
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.error ?? 'Twiggy is unavailable.')
  return data
}

function Auth({ supabase }) {
  const [signup, setSignup] = useState(false)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setStatus('')
    try {
      const { data, error } = signup
        ? await supabase.auth.signUp({ ...values, options: { emailRedirectTo: window.location.origin } })
        : await supabase.auth.signInWithPassword(values)
      if (error) throw error
      if (signup && !data.session) setStatus('Check your email to finish creating your account.')
    } catch (error) {
      setStatus(error.code === 'over_email_send_rate_limit'
        ? 'The signup email limit has been reached. Try again later.'
        : error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className={'mx-auto mt-20 max-w-sm ' + panel}>
      <h1 className="text-2xl font-bold">Twiggy Genie</h1>
      <form onSubmit={submit} className="mt-5 grid gap-3">
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password<input name="password" type="password" minLength={6} autoComplete={signup ? 'new-password' : 'current-password'} required /></label>
        <button className={button} disabled={busy}>{signup ? 'Create account' : 'Sign in'}</button>
      </form>
      {status && <p className="mt-3 text-sm" role="status">{status}</p>}
      <button className={'mt-3 ' + secondary} onClick={() => { setSignup(!signup); setStatus('') }}>
        {signup ? 'Back to sign in' : 'Create an account'}
      </button>
    </main>
  )
}

function Profile({ current, cities, onSave, onClose }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      if (Boolean(values.lat) !== Boolean(values.lng)) throw new Error('Enter both latitude and longitude.')
      await onSave({
        city: values.city, address: values.address.trim(), diet: values.diet, budget: Number(values.budget),
        allergens: values.allergens.split(',').map(item => item.trim()).filter(Boolean),
        ...(values.lat && values.lng ? { location: { lat: Number(values.lat), lng: Number(values.lng) } } : {}),
      })
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={panel}>
      <h2 className="text-lg font-semibold">Delivery profile</h2>
      <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={save}>
        <label>City<select name="city" defaultValue={current?.city} required>{cities.map(city => <option key={city}>{city}</option>)}</select></label>
        <label>Delivery address<input name="address" defaultValue={current?.address} maxLength={300} required /></label>
        <label>Diet<select name="diet" defaultValue={current?.diet ?? 'veg'}>
          <option value="veg">Vegetarian</option><option value="jain">Jain</option>
          <option value="eggetarian">Eggetarian</option><option value="nonveg">Non-vegetarian</option>
        </select></label>
        <label>Default budget (₹)<input name="budget" type="number" min="1" max="100000" defaultValue={current?.budget ?? 500} required /></label>
        <label className="sm:col-span-2">Allergens, separated by commas<input name="allergens" defaultValue={current?.allergens.join(', ')} placeholder="peanut, dairy" /></label>
        <label>Latitude (optional)<input name="lat" type="number" step="any" min="-90" max="90" defaultValue={current?.location?.lat} /></label>
        <label>Longitude (optional)<input name="lng" type="number" step="any" min="-180" max="180" defaultValue={current?.location?.lng} /></label>
        {error && <p className="text-red-800 sm:col-span-2" role="alert">{error}</p>}
        <div className="flex gap-2 sm:col-span-2">
          <button className={button} disabled={busy}>Save profile</button>
          {current && <button type="button" className={secondary} onClick={onClose} disabled={busy}>Close</button>}
        </div>
      </form>
    </section>
  )
}

function Cart({ cart, orders }) {
  return (
    <aside className="grid content-start gap-4">
      <section className={panel}>
        <h2 className="font-semibold">Cart</h2>
        {cart?.items.length ? <>
          <p className="mt-2 text-sm text-stone-600">{cart.restaurant.name} · {cart.eta_minutes} min estimated</p>
          <ul className="my-3 grid gap-2 text-sm">
            {cart.items.map(item => (
              <li key={item.id} className="flex justify-between gap-2"><span>{item.quantity} × {item.name}</span><span>{money(item.line_total)}</span></li>
            ))}
          </ul>
          <p className="flex justify-between border-t border-stone-200 pt-3 font-semibold"><span>Total</span> {money(cart.total)}</p>
          <p className="mt-1 text-xs text-stone-600">Budget {money(cart.budget)}</p>
        </> : <p className="mt-2 text-sm text-stone-600">Your cart is empty.</p>}
      </section>
      <section className={panel}>
        <h2 className="font-semibold">Orders</h2>
        {orders.length ? <ul className="mt-3 grid gap-3 text-sm">
          {orders.map(order => <li key={order.id} className="border-b border-stone-100 pb-2">
            <strong>{order.cart.restaurant.name}</strong>
            <div>{order.status.replaceAll('_', ' ').toLowerCase()} · {money(order.cart.total)}</div>
            <div className="break-all text-xs text-stone-500">{order.id}</div>
          </li>)}
        </ul> : <p className="mt-2 text-sm text-stone-600">No orders yet.</p>}
      </section>
    </aside>
  )
}

function Workspace({ token, cities, signOut }) {
  const [profile, setProfile] = useState(undefined)
  const [editing, setEditing] = useState(false)
  const [cart, setCart] = useState(null)
  const [orders, setOrders] = useState([])
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [conversation] = useState(() => crypto.randomUUID())
  const activeRequest = useRef(null)

  useEffect(() => {
    let active = true
    request('/profile', token).then(data => { if (active) setProfile(data) })
      .catch(error => { if (active) setError(error.message) })
    return () => { active = false }
  }, [token, loadAttempt])

  const hasProfile = Boolean(profile)
  useEffect(() => {
    if (!hasProfile) return
    let active = true
    request('/cart', token).then(data => { if (active) setCart(data) })
      .catch(error => { if (active) setError(error.message) })
    const refresh = () => request('/orders', token).then(data => { if (active) setOrders(data) })
      .catch(error => { if (active) setError(error.message) })
    refresh()
    const interval = setInterval(refresh, 4000)
    return () => { active = false; clearInterval(interval) }
  }, [token, hasProfile])

  useEffect(() => () => activeRequest.current?.abort(), [])

  async function send(event) {
    event.preventDefault()
    const message = draft.trim()
    if (!message || busy) return
    setDraft('')
    setBusy(true)
    setError('')
    const id = crypto.randomUUID()
    setMessages(items => [...items, { id: id + '-user', role: 'You', text: message }, { id, role: 'Genie', text: '', tools: [] }])
    const amend = change => setMessages(items => items.map(item => item.id === id ? change(item) : item))
    const controller = new AbortController()
    activeRequest.current = controller
    let finished = false
    try {
      const response = await fetch('/api/chat', {
        method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ conversation, message }),
      })
      await readEvents(response, (event, data) => {
        if (event === 'text') amend(item => ({ ...item, text: item.text + data.text }))
        if (event === 'tool_start') amend(item => ({ ...item, tools: [...item.tools, { name: data.name }] }))
        if (event === 'tool_result') {
          amend(item => ({ ...item, tools: [...item.tools.slice(0, -1), data] }))
          if (data.name === 'place_order' && data.result.order) setOrders(items => [data.result.order, ...items.filter(item => item.id !== data.result.order.id)])
        }
        if (event === 'cart') setCart(data)
        if (event === 'error') throw new Error(data.error)
        if (event === 'done') finished = true
      })
      if (!finished) throw new Error('The response was interrupted. Check your cart and orders before retrying.')
    } catch (error) {
      if (!controller.signal.aborted) setError(error.message)
    } finally {
      activeRequest.current = null
      setBusy(false)
    }
  }

  async function saveProfile(values) {
    const saved = await request('/profile', token, { method: 'PUT', body: JSON.stringify(values) })
    setProfile(saved)
    setEditing(false)
    setCart(await request('/cart', token))
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-6">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold">Twiggy Genie</h1>{profile && <p className="text-sm text-stone-600">{profile.city} · {money(profile.budget)} budget</p>}</div>
        <div className="flex gap-2">
          {profile && <button className={secondary} disabled={busy} onClick={() => setEditing(!editing)}>Profile</button>}
          <button className={secondary} onClick={signOut}>Sign out</button>
        </div>
      </header>
      {error && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
      {profile === undefined && (error
        ? <button className={secondary} onClick={() => { setError(''); setLoadAttempt(attempt => attempt + 1) }}>Retry</button>
        : <p>Loading profile…</p>)}
      {(editing || profile === null) && <Profile current={profile} cities={cities} onSave={saveProfile} onClose={() => setEditing(false)} />}
      {profile && !editing && <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_18rem]">
        <section className={panel}>
          <h2 className="font-semibold">Chat</h2>
          <div className="my-4 min-h-64 space-y-4" role="log" aria-label="Conversation" aria-live={busy ? 'off' : 'polite'}>
            {!messages.length && <p className="text-sm text-stone-600">Try “Find a spicy vegetarian dinner under ₹300 in 30 minutes.”</p>}
            {messages.map(item => (
              <article className="rounded-lg bg-stone-50 p-3" key={item.id}>
                <h3 className="text-sm font-semibold">{item.role}</h3>
                {item.tools?.map((tool, index) => (
                  <details className="mt-2 rounded border border-stone-200 p-2 text-xs" key={index}>
                    <summary className="cursor-pointer">{tool.name.replaceAll('_', ' ')} · {tool.ok == null ? 'running' : tool.ok ? 'done' : 'failed'}</summary>
                    {tool.result && <pre className="mt-2 max-h-44 overflow-auto whitespace-pre-wrap break-all">{JSON.stringify(tool.result, null, 2)}</pre>}
                  </details>
                ))}
                {item.text && <p className="mt-1 whitespace-pre-wrap text-sm">{item.text}</p>}
              </article>
            ))}
            {busy && <p className="text-sm text-stone-600">Genie is working…</p>}
          </div>
          <form onSubmit={send} className="flex gap-2">
            <input aria-label="Message" type="text" className="min-w-0 flex-1" placeholder="Ask Genie…" maxLength={2000} value={draft} onChange={event => setDraft(event.target.value)} />
            <button className={button} disabled={busy || !draft.trim()}>Send</button>
          </form>
        </section>
        <Cart cart={cart} orders={orders} />
      </div>}
    </main>
  )
}

export default function App() {
  const [setup, setSetup] = useState(null)
  const [session, setSession] = useState(undefined)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    let subscription
    request('/config').then(config => {
      if (!active) return
      const supabase = createClient(config.supabaseUrl, config.supabaseAnonKey)
      setSetup({ supabase, cities: config.cities })
      subscription = supabase.auth.onAuthStateChange((_event, current) => setSession(current)).data.subscription
    }).catch(error => { if (active) setError(error.message) })
    return () => { active = false; subscription?.unsubscribe() }
  }, [])

  if (error) return <p className="p-6 text-red-800" role="alert">{error}</p>
  if (!setup || session === undefined) return <p className="p-6">Loading Twiggy…</p>
  if (!session) return <Auth supabase={setup.supabase} />
  return <Workspace key={session.user.id} token={session.access_token} cities={setup.cities} signOut={() => setup.supabase.auth.signOut()} />
}
