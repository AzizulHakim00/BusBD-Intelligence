import { FormEvent, useEffect, useMemo, useState } from 'react'
import './feature-hub.css'

type HubTab = 'compare' | 'verify'
type SortMode = 'recommended' | 'cheapest' | 'fastest' | 'seats' | 'reliable'

type TripLite = {
  id: string
  busId: string
  operator: string
  bus: string
  registrationNumber?: string
  coachType: string
  origin: string
  destination: string
  departureTime: string
  arrivalTime: string
  fare: number
  availableSeats: number
  delayRisk: number
  status: string
}

type PassengerUser = {
  id: string
  name: string
  email: string
  role: string
  phone?: string
  emergencyContact?: string
  preferredLanguage?: string
  emailVerified?: boolean
}

type BookingLite = {
  reference: string
  tripId: string
  passengerName: string
  passengerEmail: string
  origin: string
  destination: string
  departureTime: string
  arrivalTime: string
  seats: string[]
  totalAmount: number
  status: string
  paymentStatus: string
  refundStatus?: string
  refundAmount?: number
  ticketToken?: string
}

type DriverAssignment = {
  tripId: string
  busId: string
  status: string
  origin: string
  destination: string
  departureTime: string
  arrivalTime: string
  operator: string
  bus: string
  registrationNumber: string
  passengerCount: number
  bookedSeats: number
}

type VerifyResult = {
  valid?: boolean
  travelAllowed?: boolean
  reference?: string
  passengerName?: string
  bookingStatus?: string
  boardingPoint?: string
  droppingPoint?: string
  reason?: string
}

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const cities = ['Dhaka', 'Chattogram', 'Sylhet', 'Rajshahi', "Cox's Bazar"]

const money = (value: number | string) => `৳${Number(value || 0).toLocaleString('en-BD')}`
const durationMinutes = (start: string, end: string) => Math.max(0, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000))
const durationLabel = (start: string, end: string) => {
  const minutes = durationMinutes(start, end)
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}
const timeLabel = (value: string) => new Date(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
const dateLabel = (value: string) => new Date(value).toLocaleString('en-BD', { dateStyle: 'medium', timeStyle: 'short' })

async function request<T>(path: string, init: RequestInit = {}, authToken?: string | null): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body) headers.set('Content-Type', 'application/json')
  if (authToken) headers.set('Authorization', `Bearer ${authToken}`)
  const response = await fetch(path, { ...init, headers, cache: 'no-store' })
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: response.statusText }))
    throw new Error(body.error || body.message || response.statusText || `Request failed (${response.status})`)
  }
  return response.status === 204 ? undefined as T : response.json()
}

const nativeValue = (element: HTMLInputElement | HTMLSelectElement, value: string) => {
  const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value')
  descriptor?.set?.call(element, value)
  element.dispatchEvent(new Event('change', { bubbles: true }))
  element.dispatchEvent(new Event('input', { bubbles: true }))
}

function applyRouteToSearch(origin: string, destination: string) {
  const form = document.querySelector<HTMLFormElement>('.search-panel')
  const selects = form?.querySelectorAll<HTMLSelectElement>('select')
  if (!form || !selects || selects.length < 2) return false
  nativeValue(selects[0], origin)
  nativeValue(selects[1], destination)
  form.scrollIntoView({ behavior: 'smooth', block: 'center' })
  window.setTimeout(() => form.requestSubmit(), 250)
  return true
}

export default function FeatureHub() {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<HubTab>('compare')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)

  useEffect(() => {
    const install = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    const keyboard = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false)
    window.addEventListener('beforeinstallprompt', install)
    window.addEventListener('keydown', keyboard)
    return () => {
      window.removeEventListener('beforeinstallprompt', install)
      window.removeEventListener('keydown', keyboard)
    }
  }, [])

  useEffect(() => {
    document.body.classList.toggle('feature-hub-open', open)
    return () => document.body.classList.remove('feature-hub-open')
  }, [open])

  const notify = (text: string, tone: 'normal' | 'error' = 'normal') => {
    setMessage(tone === 'normal' ? text : '')
    setError(tone === 'error' ? text : '')
    window.setTimeout(() => {
      setMessage(current => current === text ? '' : current)
      setError(current => current === text ? '' : current)
    }, 4800)
  }

  const installApp = async () => {
    if (!installPrompt) return notify('Install is available from your browser menu on this device.', 'error')
    await installPrompt.prompt()
    const result = await installPrompt.userChoice
    if (result.outcome === 'accepted') notify('BusBD was added to your device.')
    setInstallPrompt(null)
  }

  return <>
    <div className="feature-dock" aria-label="BusBD feature shortcuts">
      <button className="feature-dock-main" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-controls="busbd-feature-hub">
        <span>◎</span><b>Feature hub</b><i />
      </button>
      <button onClick={() => { setTab('compare'); setOpen(true) }} title="Compare live trips">⇄</button>
      <button onClick={() => { setOpen(false); window.dispatchEvent(new CustomEvent('busbd:navigate', { detail: '/account' })) }} title="Passenger account">♙</button>
      <button onClick={() => { setTab('verify'); setOpen(true) }} title="Verify ticket">▣</button>
    </div>

    {open && <div className="feature-hub-backdrop" onMouseDown={event => event.currentTarget === event.target && setOpen(false)}>
      <section className="feature-hub" id="busbd-feature-hub" role="dialog" aria-modal="true" aria-label="BusBD feature hub">
        <header className="feature-hub-head">
          <div><span className="feature-hub-kicker"><i /> Connected services</span><h2>One place for every journey.</h2><p>Compare, manage, verify and operate with BusBD.</p></div>
          <div className="feature-hub-head-actions"><button onClick={installApp}>＋ Install app</button><button className="feature-hub-close" onClick={() => setOpen(false)}>×</button></div>
        </header>

        <nav className="feature-hub-tabs" aria-label="Feature hub sections">
          <button className={tab === 'compare' ? 'active' : ''} onClick={() => setTab('compare')}>Smart compare</button>
          <button onClick={() => { setOpen(false); window.dispatchEvent(new CustomEvent('busbd:navigate', { detail: '/account' })) }}>Passenger account</button>
          <button className={tab === 'verify' ? 'active' : ''} onClick={() => setTab('verify')}>Ticket verifier</button>
          <button onClick={() => {setOpen(false);window.dispatchEvent(new CustomEvent('busbd:navigate',{detail:'/driver'}))}}>Driver workspace</button>
        </nav>

        <div className="feature-hub-content">
          {message && <div className="hub-message">✓ {message}</div>}
          {error && <div className="hub-message error">! {error}</div>}
          {tab === 'compare' && <ComparePanel notify={notify} close={() => setOpen(false)} />}
          {tab === 'verify' && <TicketVerifier notify={notify} />}
        </div>
      </section>
    </div>}
  </>
}

function ComparePanel({ notify, close }: { notify: (text: string, tone?: 'normal' | 'error') => void; close: () => void }) {
  const [origin, setOrigin] = useState('Dhaka')
  const [destination, setDestination] = useState('Chattogram')
  const [sort, setSort] = useState<SortMode>('recommended')
  const [trips, setTrips] = useState<TripLite[]>([])
  const [loading, setLoading] = useState(false)

  const search = async (event?: FormEvent) => {
    event?.preventDefault()
    if (origin === destination) return notify('Choose two different cities.', 'error')
    setLoading(true)
    try {
      const data = await request<TripLite[]>(`/api/public/trips?origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}`)
      setTrips(data)
      if (!data.length) notify('No live departures were found for this route.', 'error')
    } catch (cause) {
      notify((cause as Error).message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { search() }, [])

  const sorted = useMemo(() => [...trips].sort((a, b) => {
    if (sort === 'cheapest') return Number(a.fare) - Number(b.fare)
    if (sort === 'fastest') return durationMinutes(a.departureTime, a.arrivalTime) - durationMinutes(b.departureTime, b.arrivalTime)
    if (sort === 'seats') return b.availableSeats - a.availableSeats
    if (sort === 'reliable') return a.delayRisk - b.delayRisk
    const aScore = Number(a.fare) / 100 + durationMinutes(a.departureTime, a.arrivalTime) / 30 + a.delayRisk * 100 - a.availableSeats / 5
    const bScore = Number(b.fare) / 100 + durationMinutes(b.departureTime, b.arrivalTime) / 30 + b.delayRisk * 100 - b.availableSeats / 5
    return aScore - bScore
  }), [trips, sort])

  const choose = (trip: TripLite) => {
    const applied = applyRouteToSearch(trip.origin, trip.destination)
    if (applied) {
      notify(`${trip.origin} to ${trip.destination} opened in live search.`)
      close()
    } else {
      notify('Return to Search and apply the route again.', 'error')
    }
  }

  return <div className="hub-panel">
    <div className="hub-panel-title"><div><span>Live inventory</span><h3>Compare real departures</h3><p>Rank scheduled buses by fare, duration, seats and delay risk.</p></div><span className="hub-live-badge"><i /> Schedules</span></div>
    <form className="compare-form" onSubmit={search}>
      <label>From<select value={origin} onChange={event => setOrigin(event.target.value)}>{cities.map(city => <option key={city}>{city}</option>)}</select></label>
      <button type="button" className="compare-swap" onClick={() => { setOrigin(destination); setDestination(origin) }}>⇄</button>
      <label>To<select value={destination} onChange={event => setDestination(event.target.value)}>{cities.map(city => <option key={city}>{city}</option>)}</select></label>
      <label>Rank by<select value={sort} onChange={event => setSort(event.target.value as SortMode)}><option value="recommended">Recommended</option><option value="cheapest">Lowest fare</option><option value="fastest">Shortest time</option><option value="seats">Most seats</option><option value="reliable">Lowest delay risk</option></select></label>
      <button className="hub-primary" disabled={loading}>{loading ? 'Comparing…' : 'Compare trips →'}</button>
    </form>
    <div className="compare-results">
      {sorted.map((trip, index) => <article className="compare-trip" key={trip.id}>
        <span className="compare-rank">#{index + 1}</span>
        <div className="compare-operator"><b>{trip.operator}</b><span>{trip.bus} · {trip.coachType}</span></div>
        <div className="compare-times"><strong>{timeLabel(trip.departureTime)}</strong><span>{durationLabel(trip.departureTime, trip.arrivalTime)}</span><strong>{timeLabel(trip.arrivalTime)}</strong></div>
        <div className="compare-signals"><span>{trip.availableSeats} seats</span><span className={trip.delayRisk <= .2 ? 'safe' : 'watch'}>{Math.round(trip.delayRisk * 100)}% risk</span></div>
        <div className="compare-price"><strong>{money(trip.fare)}</strong><button onClick={() => choose(trip)}>Choose →</button></div>
      </article>)}
      {!loading && !sorted.length && <div className="hub-empty">Search a route to compare live departures.</div>}
    </div>
  </div>
}

function TicketVerifier({ notify }: { notify: (text: string, tone?: 'normal' | 'error') => void }) {
  const [ticketToken, setTicketToken] = useState('')
  const [result, setResult] = useState<VerifyResult | null>(null)
  const [loading, setLoading] = useState(false)

  const verify = async (event: FormEvent) => {
    event.preventDefault()
    setLoading(true)
    setResult(null)
    try {
      const data = await request<VerifyResult>('/api/tickets/verify', { method: 'POST', body: JSON.stringify({ token: ticketToken.trim() }) })
      setResult(data)
      notify(data.valid ? 'Ticket signature verified.' : data.reason || 'Ticket is not valid.', data.valid ? 'normal' : 'error')
    } catch (cause) {
      notify((cause as Error).message, 'error')
    } finally {
      setLoading(false)
    }
  }

  return <div className="hub-panel verifier-panel">
    <div className="hub-panel-title"><div><span>Cryptographic validation</span><h3>Verify a digital ticket</h3><p>Paste the ticket token encoded in a BusBD QR code to validate its signature and current booking status.</p></div></div>
    <form className="hub-form" onSubmit={verify}><label>Ticket token<textarea required rows={6} value={ticketToken} onChange={event => setTicketToken(event.target.value)} placeholder="Paste the signed ticket token" /></label><button className="hub-primary" disabled={loading}>{loading ? 'Verifying…' : 'Verify ticket →'}</button></form>
    {result && <div className={`verification-result ${result.valid ? 'valid' : 'invalid'}`}><div className="verification-mark">{result.valid ? '✓' : '!'}</div><div><span>{result.valid ? 'Authentic BusBD ticket' : 'Ticket rejected'}</span><h3>{result.reference || result.reason || 'Unknown ticket'}</h3>{result.passengerName && <p>{result.passengerName} · {result.bookingStatus}</p>}<div className="verification-flags"><b>{result.travelAllowed ? 'Travel allowed' : 'Travel not allowed'}</b>{result.boardingPoint && <span>{result.boardingPoint} → {result.droppingPoint}</span>}</div></div></div>}
  </div>
}
