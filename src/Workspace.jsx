import { useEffect, useRef, useState } from 'react'
import { mealPeriod } from '../shared/meal.js'
import { readEvents } from '../shared/events.js'
import { Brand, CartPanel, Icon, Timeline } from './ui.jsx'
import { money } from './format.js'

const toolLabels = {
  search_restaurants: 'Searched restaurants', get_menu: 'Checked menu', add_to_cart: 'Updated cart',
  view_cart: 'Checked cart', preview_order: 'Prepared checkout', place_order: 'Checked confirmation',
  track_order: 'Tracked delivery', cancel_order: 'Cancelled order', get_usual: 'Checked past orders',
}

function Activity({ tools }) {
  if (!tools?.length) return null
  return <details className="activity">
    <summary><Icon name="sliders" size={15} /> {tools.length} tool {tools.length === 1 ? 'call' : 'calls'}</summary>
    <div className="activity-log">{tools.map((tool, index) => <details key={index}>
      <summary><span>{toolLabels[tool.name] ?? tool.name}</span><span className={tool.ok === false ? 'failed' : ''}>{tool.ok == null ? 'Running' : tool.ok ? 'Done' : 'Blocked'}</span></summary>
      <pre>{JSON.stringify({ input: tool.args, output: tool.result }, null, 2)}</pre>
    </details>)}</div>
  </details>
}

function Confirm({ preview, onReply, busy }) {
  const [expired, setExpired] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), Math.max(0, Date.parse(preview.expires_at) - Date.now()))
    return () => clearTimeout(timer)
  }, [preview.expires_at])
  return <div className="confirm">
    <div><Icon name="shield" size={18} /><strong>{preview.second ? 'Final confirmation' : 'Review your order'} · {money(preview.cart.total)}</strong></div>
    <p>{expired ? 'This preview expired. Review the cart to continue.' : preview.cart.restaurant.name + ' · estimated ' + preview.cart.eta_minutes + ' min'}</p>
    <div className="confirm-actions">
      <button className="primary" disabled={busy || expired} onClick={() => onReply('yes')}>{preview.second ? 'Place order' : 'Confirm order'}</button>
      <button className="secondary" disabled={busy} onClick={() => onReply('no')}>Not now</button>
    </div>
  </div>
}

function Hero({ period }) {
  return <section className="food-hero">
    <div className="hero-content">
      <h1>What are you<br/><em>craving?</em></h1>
      <p>Find {period} that fits your taste, budget and delivery time.</p>
    </div>
  </section>
}

function ShortcutCards({ period, usual, cart, send, budget }) {
  const limit = Math.min(budget, 300)
  const shortcuts = [
    { icon: 'cup', title: period === 'snacks' ? 'Snack time' : period === 'late-night food' ? 'Late-night bites' : 'Find ' + period, detail: 'Picked for this time of day', prompt: 'Find me ' + period + ' options nearby' },
    { icon: 'bolt', title: 'Ready in 30 min', detail: 'Find a quick bite', prompt: 'Find something I can get within 30 minutes' },
    ...(usual && !cart?.items.length
      ? [{ icon: 'history', title: 'Order my usual', detail: usual.cart.restaurant.name, prompt: 'Order my usual' }]
      : [{ icon: 'wallet', title: 'Under ' + money(limit), detail: 'Stay within my budget', prompt: 'Suggest something under ' + money(limit) }]),
  ]
  return <div className="shortcuts">{shortcuts.map(shortcut => <button key={shortcut.title} type="button" onClick={() => send(shortcut.prompt)}>
    <span className="shortcut-icon"><Icon name={shortcut.icon} size={18} /></span>
    <strong>{shortcut.title}</strong><small>{shortcut.detail}</small>
  </button>)}</div>
}

export default function Workspace({ token, cities, signOut, request, Profile }) {
  const [profile, setProfile] = useState(undefined)
  const [view, setView] = useState('chat')
  const [cart, setCart] = useState(null)
  const [orders, setOrders] = useState([])
  const [ordersLive, setOrdersLive] = useState(false)
  const [usual, setUsual] = useState(null)
  const [messages, setMessages] = useState([])
  const [confirmation, setConfirmation] = useState(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [conversation, setConversation] = useState(() => crypto.randomUUID())
  const activeRequest = useRef(null)
  const log = useRef(null)
  const input = useRef(null)
  const period = mealPeriod()
  const hasProfile = Boolean(profile)

  useEffect(() => {
    const controller = new AbortController()
    request('/profile', token, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setProfile(data) })
      .catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [token, loadAttempt, request])

  useEffect(() => {
    if (!hasProfile) return
    const controller = new AbortController()
    request('/cart', token, { signal: controller.signal }).then(data => { if (!controller.signal.aborted) setCart(data) })
      .catch(error => { if (!controller.signal.aborted) setError(error.message) })
    let retry
    async function subscribe() {
      try {
        const response = await fetch('/api/orders/events', {
          signal: controller.signal, headers: { Authorization: 'Bearer ' + token },
        })
        await readEvents(response, (event, data) => {
          if (event === 'orders') {
            setOrders(data)
            setOrdersLive(true)
          }
        })
      } catch {
        // Reconnect below, including after an expired auth session refreshes.
      } finally {
        if (!controller.signal.aborted) {
          setOrdersLive(false)
          retry = setTimeout(subscribe, 2500)
        }
      }
    }
    void subscribe()
    return () => { clearTimeout(retry); controller.abort() }
  }, [token, hasProfile, request])

  useEffect(() => {
    if (!profile) return
    const controller = new AbortController()
    request('/usual', token, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setUsual(data.usual)
    }).catch(() => {})
    return () => controller.abort()
  }, [token, profile, orders.length, request])

  useEffect(() => () => activeRequest.current?.abort(), [])
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [messages, view])

  async function send(value) {
    const message = value.trim()
    if (!message || activeRequest.current) return
    const controller = new AbortController()
    activeRequest.current = controller
    const id = crypto.randomUUID()
    setView('chat')
    setDraft('')
    setBusy(true)
    setError('')
    setConfirmation(null)
    setMessages(items => [...items, { id: id + '-user', role: 'You', text: message }, { id, role: 'Genie', text: '', tools: [], streaming: true }])
    const amend = change => setMessages(items => items.map(item => item.id === id ? change(item) : item))
    let finished = false
    try {
      const response = await fetch('/api/chat', {
        method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ conversation, message }),
      })
      await readEvents(response, (event, data) => {
        if (event === 'text') amend(item => ({ ...item, text: item.text + data.text }))
        if (event === 'tool_start') amend(item => ({ ...item, tools: [...item.tools, data] }))
        if (event === 'tool_result') {
          amend(item => ({ ...item, tools: [...item.tools.slice(0, -1), { ...item.tools.at(-1), ...data }] }))
          if (data.name === 'place_order' && data.result.order) {
            amend(item => ({ ...item, order: data.result.order }))
            setOrders(items => [data.result.order, ...items.filter(item => item.id !== data.result.order.id)])
          }
        }
        if (event === 'cart') setCart(data)
        if (event === 'confirmation') setConfirmation({ ...data, messageId: id })
        if (event === 'error') throw new Error(data.error)
        if (event === 'done') finished = true
      })
      if (!finished) throw new Error('The reply was interrupted. Check your cart and orders before retrying.')
    } catch (error) {
      setConfirmation(null)
      if (!controller.signal.aborted) setError(error.message)
    } finally {
      amend(item => ({ ...item, streaming: false }))
      activeRequest.current = null
      setBusy(false)
      input.current?.focus()
    }
  }

  async function saveProfile(values) {
    const saved = await request('/profile', token, { method: 'PUT', body: JSON.stringify(values) })
    setProfile(saved)
    setConfirmation(null)
    setView('chat')
    try {
      setCart(await request('/cart', token))
    } catch (error) {
      setCart(null)
      setError(error.message)
    }
  }

  function newChat() {
    setConversation(crypto.randomUUID())
    setMessages([])
    setConfirmation(null)
    setDraft('')
    setError('')
    input.current?.focus()
  }

  return <>
    <header className="topbar">
      <div className="topbar-inner">
        <Brand />
        {profile && <nav aria-label="Main navigation">
          <button aria-current={view === 'chat' ? 'page' : undefined} onClick={() => setView('chat')}><Icon name="chat" size={16} /> Genie</button>
          <button aria-current={view === 'orders' ? 'page' : undefined} onClick={() => setView('orders')}><Icon name="bag" size={16} /> Orders</button>
        </nav>}
        <div className="account">
          {profile && <button className="location" onClick={() => setView('profile')} disabled={busy} aria-label={'Edit delivery profile for ' + profile.city}>
            <Icon name="pin" size={17} /><span>{profile.city}</span>
          </button>}
          <button className="sign-out" onClick={async () => {
            const { error } = await signOut()
            if (error) setError(error.message)
          }}>Sign out</button>
        </div>
      </div>
    </header>
    <main className="app-shell">
      {error && <p className="notice" role="alert">{error}</p>}
      {profile === undefined && (error
        ? <button className="secondary" onClick={() => { setError(''); setLoadAttempt(attempt => attempt + 1) }}>Retry</button>
        : <p>Loading profile…</p>)}
      {(view === 'profile' || profile === null) && <Profile current={profile} cities={cities} token={token} onSave={saveProfile} onClose={() => setView('chat')} />}
      {profile && view === 'orders' && <section className="orders-view">
        <div className="page-title"><h1>Your orders</h1><span className="live"><i data-live={ordersLive} />{ordersLive ? 'Live updates' : 'Connecting'}</span></div>
        {orders.length ? <div className="orders-grid">{orders.map(order => <Timeline order={order} key={order.id} />)}</div>
        : <div className="surface orders-empty"><span className="empty-bag"><Icon name="bag" size={28} /></span><h2>No orders yet</h2><button className="primary" onClick={() => setView('chat')}>Order with Genie <Icon name="arrow" size={16} /></button></div>}
      </section>}
      {profile && view === 'chat' && <>
        <Hero period={period} />
        <div className="workspace-grid">
          <section className="surface chat-panel">
            <header className="section-head chat-head">
              <span className="tile genie"><Icon name="spark" /></span><div><h2>Genie chat</h2><p>Gemini ordering assistant</p></div>
              {messages.length > 0 && <button className="secondary new-chat" disabled={busy} onClick={newChat}>New chat</button>}
            </header>
            <div className="chat-log" ref={log} role="log" aria-label="Conversation" aria-live={busy ? 'off' : 'polite'}>
              {!messages.length && <div className="welcome">
                <div className="welcome-line"><span className="avatar"><Icon name="spark" size={16} /></span><div><strong>What sounds good?</strong><p>Tell me what you’re in the mood for, or start with one of these.</p></div></div>
                <ShortcutCards {...{ period, usual, cart, send }} budget={profile.budget} />
              </div>}
              {messages.map(item => item.role === 'You'
                ? <article className="from-user" key={item.id}><p>{item.text}</p></article>
                : <article className="from-genie" key={item.id}>
                  <span className="avatar"><Icon name="spark" size={16} /></span>
                  <div className="message-body">
                    <strong className="message-name">Genie</strong>
                    <Activity tools={item.tools} />
                    {item.text ? <p className="reply">{item.text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => part.startsWith('**') && part.endsWith('**') ? <strong key={index}>{part.slice(2, -2)}</strong> : part)}</p> : item.streaming && <p className="thinking">Getting that ready…</p>}
                    {confirmation?.messageId === item.id && <Confirm key={confirmation.expires_at} preview={confirmation} onReply={send} busy={busy} />}
                    {item.order && <Timeline order={orders.find(order => order.id === item.order.id) ?? item.order} compact />}
                  </div>
                </article>)}
            </div>
            <form className="composer" onSubmit={event => { event.preventDefault(); void send(draft) }}>
              <input ref={input} aria-label="Message for Genie" placeholder="Try: spicy vegetarian food under ₹300" maxLength={2000} value={draft} onChange={event => setDraft(event.target.value)} />
              <button className="primary send" disabled={busy || !draft.trim()} aria-label="Send message"><Icon name="arrow" size={19} /></button>
            </form>
          </section>
          <CartPanel {...{ cart, profile, busy }} review={() => send('Review cart')} />
        </div>
      </>}
    </main>
  </>
}
