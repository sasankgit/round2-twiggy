import { dietLabels, money } from './format.js'

const paths = {
  spark: <><path d="M9.5 2.5 11.6 8l5.4 2-5.4 2-2.1 5.5-2-5.5L2 10l5.5-2 2-5.5Z"/><path d="M18.5 13.5 20 17l3.5 1.5L20 20l-1.5 3.5L17 20l-3.5-1.5L17 17l1.5-3.5Z"/></>,
  pin: <><path d="M20 10c0 5-8 10-8 10s-8-5-8-10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
  bag: <><path d="M5 8h14l2 13H3L5 8Z"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
  chat: <path d="M20 11.5a8 8 0 0 1-8 8H4l1.6-4a8 8 0 1 1 14.4-4Z"/>,
  arrow: <><path d="M4 12h15m-6-6 6 6-6 6"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  shield: <><path d="M12 22s7-3 7-9V5l-7-3-7 3v8c0 6 7 9 7 9Z"/><path d="m9 12 2 2 4-4"/></>,
  wallet: <><path d="M20 8H5a2 2 0 0 1 0-4h13v4m2 0v12H5a2 2 0 0 1-2-2V6m17 6h-6v4h6"/></>,
  check: <path d="m5 12 4 4L19 6"/>,
  history: <><path d="M4.5 9a8 8 0 1 1-.2 6m.2-3V7m0 5h5m2.5-4v5l3 2"/></>,
  cup: <><path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5Zm13 1h2a2 2 0 0 1 0 4h-2M3 22h16M7 3v2m4-3v3m4-2v2"/></>,
  sliders: <><path d="M4 6h16M4 12h16M4 18h16"/><path d="M8 4v4m7 2v4m-5 2v4"/></>,
  bolt: <path d="m13 2-8 12h6l-1 8 9-12h-6l1-8Z"/>,
}

export function Icon({ name, size = 19 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

const statusText = {
  PLACED: 'Order placed', ACCEPTED: 'Accepted', PREPARING: 'Preparing', OUT_FOR_DELIVERY: 'On the way', DELIVERED: 'Delivered', CANCELLED: 'Cancelled',
}
const phases = Object.keys(statusText).filter(status => status !== 'CANCELLED')

export function Brand() {
  return <div className="brand"><span className="brand-mark"><Icon name="spark" size={20} /></span><span>Twiggy<span className="brand-accent">Genie</span></span></div>
}

export function Timeline({ order, compact = false }) {
  const cancelled = order.status === 'CANCELLED'
  const current = phases.indexOf(order.status)
  return (
    <article className={'timeline' + (compact ? ' timeline-compact' : '')}>
      <div className="timeline-heading">
        <span className="tile"><Icon name="bag" /></span>
        <div><strong>{order.cart.restaurant.name}</strong><p>{order.cart.items.map(item => item.quantity + ' × ' + item.name).join(', ')}</p></div>
        <span className={'status-chip' + (cancelled ? ' status-cancelled' : '')}>{statusText[order.status]}</span>
      </div>
      {!cancelled && <ol className="steps" aria-label="Delivery progress">
        {phases.map((phase, index) => <li key={phase} data-complete={index <= current} aria-current={index === current ? 'step' : undefined}>
          <span className="step-dot">{index <= current && <Icon name="check" size={11} />}</span><span>{statusText[phase]}</span>
        </li>)}
      </ol>}
      {!compact && <div className="order-meta"><span title={order.id}>Order #{order.id.slice(0, 8).toUpperCase()}</span><strong>{money(order.cart.total)}</strong></div>}
    </article>
  )
}

export function CartPanel({ cart, profile, busy, review }) {
  const count = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0
  return <aside className="sidebar">
    <section className="surface cart">
      <div className="section-head"><span className="tile"><Icon name="bag" /></span><h2>Your cart</h2><span className="count">{count}</span></div>
      {count ? <>
        <div className="cart-restaurant"><strong>{cart.restaurant.name}</strong><span><Icon name="clock" size={14} /> {cart.eta_minutes} min</span></div>
        <ul className="cart-lines">{cart.items.map(item => <li key={item.id}>
          <span className="qty">{item.quantity}×</span><span>{item.name}</span><strong>{money(item.line_total)}</strong>
        </li>)}</ul>
        <div className="cart-total"><span>Total</span><strong>{money(cart.total)}</strong></div>
        <button className="primary wide" disabled={busy} onClick={review}>Review order <Icon name="arrow" size={16} /></button>
      </> : <div className="cart-empty">
        <span className="empty-bag"><Icon name="bag" size={31} /></span>
        <strong>Your cart is empty</strong><p>Ask Genie to find something you’ll love.</p>
      </div>}
    </section>
    <section className="surface preferences">
      <div className="section-head"><span className="tile mint"><Icon name="shield" /></span><h2>Delivery preferences</h2></div>
      <div className="pref-list">
        <div><Icon name="pin" size={16} /><span>{profile.address || profile.city}</span></div>
        <div><Icon name="shield" size={16} /><span>{dietLabels[profile.diet]}{profile.allergens.length ? ' · Avoid ' + profile.allergens.join(', ') : ''}</span></div>
        <div><Icon name="wallet" size={16} /><span>{money(cart?.budget ?? profile.budget)} budget</span></div>
      </div>
    </section>
  </aside>
}
