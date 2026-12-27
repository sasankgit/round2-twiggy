import { useEffect, useRef, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { cityCenters, distanceKm } from '../shared/location.js'
import { Brand, Icon } from './ui.jsx'
import { dietLabels } from './format.js'
import Workspace from './Workspace.jsx'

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
    if (busy) return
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

  return <main className="auth-layout">
    <section className="auth-content">
      <Brand />
      <div className="auth-box">
        <h1>{signup ? 'Create your account' : 'Welcome back'}</h1>
        <p>{signup ? 'Set your delivery preferences and find your next meal.' : 'Sign in to order with Genie.'}</p>
        <form onSubmit={submit} className="auth-form">
          <label>Email<input name="email" type="email" autoComplete="email" required /></label>
          <label>Password<input name="password" type="password" minLength={6} autoComplete={signup ? 'new-password' : 'current-password'} required /></label>
          <button className="primary wide" disabled={busy}>{signup ? 'Create account' : 'Sign in'} <Icon name="arrow" size={16} /></button>
        </form>
        {status && <p className="auth-status" role="status">{status}</p>}
        <button className="auth-switch" onClick={() => { setSignup(!signup); setStatus('') }}>
          {signup ? 'Back to sign in' : 'Create an account'}
        </button>
      </div>
    </section>
    <div className="auth-photo" aria-hidden="true" />
  </main>
}

function McpConnection({ token }) {
  const [status, setStatus] = useState('')
  const url = window.location.origin + '/mcp'
  async function copyConfig() {
    const config = { mcpServers: { twiggy: { url, headers: { Authorization: 'Bearer ' + token } } } }
    try {
      await navigator.clipboard.writeText(JSON.stringify(config, null, 2))
      setStatus('Configuration copied.')
    } catch {
      setStatus('Clipboard access is unavailable. Open Twiggy over HTTPS or localhost.')
    }
  }
  return <details className="mcp-connect">
    <summary>Connect an MCP client</summary>
    <p>Streamable HTTP endpoint <code>{url}</code></p>
    <p>The configuration contains your current sign-in token. Paste it only into a client you trust.</p>
    <button className="secondary" onClick={copyConfig}>Copy MCP configuration</button>
    {status && <p role="status">{status}</p>}
  </details>
}

function detectLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Device location is unavailable on this page.'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      error => reject(new Error(error.code === 1 ? 'Location permission is off.' : 'Couldn’t get your device location.')),
      { timeout: 8000, maximumAge: 0 },
    )
  })
}

function Profile({ current, cities, token, onSave, onClose }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [city, setCity] = useState(current?.city ?? cities[0])
  const [detected, setDetected] = useState(() => current?.location ? { coords: current.location, city: current.city } : null)
  const [attempt, setAttempt] = useState(current?.location ? 0 : 1)
  const [locating, setLocating] = useState(!current?.location)
  const [locationError, setLocationError] = useState('')
  const pending = useRef(null)
  const choseCity = useRef(Boolean(current))
  const location = detected && detected.city === city ? detected.coords : undefined

  useEffect(() => {
    if (!attempt) return
    let active = true
    if (pending.current?.attempt !== attempt) {
      pending.current = { attempt, result: detectLocation() }
    }
    pending.current.result.then(coords => {
      if (!active) return
      const nearby = cities.map(city => ({ city, distance: distanceKm(coords, cityCenters[city]) }))
        .sort((a, b) => a.distance - b.distance)[0]
      if (!nearby || nearby.distance > 50) {
        setLocationError('Your device is outside the supported delivery cities.')
        return
      }
      setDetected({ coords, city: nearby.city })
      if (!choseCity.current) setCity(nearby.city)
    }).catch(error => {
      if (active) setLocationError(error.message)
    }).finally(() => {
      if (active) setLocating(false)
    })
    return () => { active = false }
  }, [attempt, cities])

  function refreshLocation() {
    pending.current = null
    setLocationError('')
    setLocating(true)
    setAttempt(value => value + 1)
  }

  function useCityEstimate() {
    setAttempt(0)
    setLocating(false)
    setDetected(null)
    setLocationError('')
  }

  async function save(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      await onSave({
        city: values.city, address: values.address.trim(), diet: values.diet, budget: Number(values.budget),
        allergens: values.allergens.split(',').map(item => item.trim()).filter(Boolean),
        ...(location ? { location } : {}),
      })
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  return <section className="surface profile-view">
    <div className="section-head"><span className="tile mint"><Icon name="shield" /></span><div><h1>Delivery profile</h1><p>Genie uses these settings to filter meals and validate your cart.</p></div></div>
    <form className="profile-form" onSubmit={save}>
      <label>City<select name="city" value={city} onChange={event => { choseCity.current = true; setCity(event.target.value) }} required>{cities.map(city => <option key={city}>{city}</option>)}</select></label>
      <label>Delivery address<input name="address" defaultValue={current?.address} maxLength={300} required /></label>
      <label>Diet<select name="diet" defaultValue={current?.diet ?? 'veg'}>
        {Object.entries(dietLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
      </select></label>
      <label>Default budget (₹)<input name="budget" type="number" min="1" max="100000" defaultValue={current?.budget ?? 500} required /></label>
      <label className="full-row">Allergens, separated by commas<input name="allergens" defaultValue={current?.allergens.join(', ')} placeholder="peanut, dairy" /></label>
      <div className="location-settings full-row">
        <div><Icon name="pin" size={17} /><strong>Location for delivery estimates</strong></div>
        <p role="status">{locating ? 'Getting your device location…' : location
          ? (locationError ? locationError + ' Using your previous location.' : 'Using your device location.')
          : [locationError || (detected ? 'Your device location is near ' + detected.city + '.' : ''), 'Using the city center for estimates.'].filter(Boolean).join(' ')}</p>
        <div className="confirm-actions">
          <button type="button" className="secondary" disabled={busy || locating} onClick={refreshLocation}>{location ? 'Refresh location' : 'Use my location'}</button>
          {(locating || location) && <button type="button" className="secondary" disabled={busy} onClick={useCityEstimate}>Use city estimate</button>}
        </div>
      </div>
      {error && <p className="notice full-row" role="alert">{error}</p>}
      <div className="confirm-actions full-row">
        <button className="primary" disabled={busy || locating}>Save profile <Icon name="arrow" size={16} /></button>
        {current && <button type="button" className="secondary" onClick={onClose} disabled={busy}>Close</button>}
      </div>
    </form>
    {current && <McpConnection token={token} />}
  </section>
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

  if (error) return <p className="notice m-6" role="alert">{error}</p>
  if (!setup || session === undefined) return <main className="loading"><Brand /><p>Loading Twiggy…</p></main>
  if (!session) return <Auth supabase={setup.supabase} />
  return <Workspace key={session.user.id} token={session.access_token} cities={setup.cities}
    signOut={() => setup.supabase.auth.signOut()} request={request} Profile={Profile} />
}
