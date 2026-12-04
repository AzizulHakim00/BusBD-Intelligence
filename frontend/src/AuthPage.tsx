import { FormEvent, useEffect, useState } from 'react'
import { api } from './api'
import type { User } from './types'
import './auth-page.css'

type Props = {
  mode: 'login' | 'register'
  navigate: (path: string) => void
  onSuccess: (result: { token: string; user: User }) => void
}

export default function AuthPage({ mode, navigate, onSuccess }: Props) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [demo, setDemo] = useState(false)
  const [optionsState, setOptionsState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [optionsAttempt, setOptionsAttempt] = useState(0)
  const [motion, setMotion] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    let active = true
    setOptionsState('loading')
    api.authOptions().then(result => { if (active) { setDemo(result.demoEnabled); setOptionsState('ready') } }).catch(() => { if (active) setOptionsState('error') })
    return () => { active = false }
  }, [optionsAttempt])
  useEffect(() => { setError(''); setPassword(''); document.title = `${mode === 'login' ? 'Sign in' : 'Create account'} — BusBD Intelligence`; return () => { document.title = 'BusBD Intelligence — Smarter journeys across Bangladesh' } }, [mode])
  const authenticate = async (event?: FormEvent, role?: 'passenger' | 'admin') => {
    event?.preventDefault()
    if (busy) return
    setBusy(role || mode); setError('')
    try {
      const result = role ? await api.demoLogin(role) : mode === 'login'
        ? await api.login(email.trim(), password)
        : await api.register({ fullName: fullName.trim(), email: email.trim(), password, phone: phone.trim(), preferredLanguage: 'EN' })
      onSuccess(result)
    } catch (cause) { setError((cause as Error).message || 'Unable to connect. Please try again.') }
    finally { setBusy('') }
  }
  return <div className={`auth-page ${motion ? '' : 'auth-motion-paused'}`}>
    <section className="auth-story" aria-label="Animated bus journey">
      <a className="auth-brand" href="/" onClick={e => { e.preventDefault(); navigate('/') }}><span className="auth-brand-icon">B</span>BusBD<span>Intelligence</span></a>
      <div className="auth-story-copy"><span className="auth-kicker"><i /> YOUR NEXT CHAPTER STARTS HERE</span><h1>Good journeys.<br /><em>Great possibilities.</em></h1><p>From the city lights to the road ahead.<br />Your next journey, all in one place.</p></div>
      <div className="auth-landscape auth-illustration-scene" aria-hidden="true">
        <img src="/assets/auth/busbd-smart-transit-v2.webp" alt="" fetchPriority="high" />
        <div className="auth-illustration-shade" /><div className="auth-road-glow" />
      </div>
      <div className="auth-story-footer"><span><i /> Made for journeys across Bangladesh</span><button onClick={() => setMotion(value => !value)} aria-pressed={!motion}>{motion ? 'Pause animation' : 'Play animation'}</button></div>
    </section>
    <section className="auth-form-side">
      <a className="auth-back" href="/" onClick={e => { e.preventDefault(); navigate('/') }}>← Back to journeys</a>
      <div className="auth-form-wrap">
        <span className="auth-form-kicker">WELCOME TO BUSBD</span>
        <h2>{mode === 'login' ? 'Your journey continues.' : 'A new journey starts here.'}</h2>
        <p className="auth-subtitle">{mode === 'login' ? 'Sign in to plan, book and manage your trips.' : 'Create your passenger account in a few simple steps.'}</p>
        <form onSubmit={event => authenticate(event)} className="auth-page-form" aria-busy={!!busy}>
          <fieldset disabled={!!busy}>
            {mode === 'register' && <label>Full name<input name="name" autoComplete="name" required maxLength={120} value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Your full name"/></label>}
            <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={160} value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com"/></label>
            {mode === 'register' && <label>Phone number <span className="auth-optional">(optional)</span><input name="tel" type="tel" autoComplete="tel" maxLength={40} value={phone} onChange={e => setPhone(e.target.value)} placeholder="+880"/></label>}
            <label>Password<div className="auth-password"><input aria-label="Password" name="password" type={visible ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={8} maxLength={72} value={password} onChange={e => setPassword(e.target.value)} placeholder={mode === 'login' ? 'Enter your password' : 'At least 8 characters'}/><button type="button" aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} onClick={() => setVisible(value => !value)}>{visible ? 'Hide' : 'Show'}</button></div></label>
            {error && <div className="auth-page-error" role="alert">{error}</div>}
            <button className="auth-submit" type="submit">{busy ? 'Connecting…' : mode === 'login' ? 'Sign in' : 'Create account'}<span aria-hidden="true">→</span></button>
          </fieldset>
        </form>
        {mode === 'login' && optionsState !== 'ready' && <div className="auth-connection-status" role="status"><p>{optionsState === 'loading' ? 'Connecting to BusBD… Checking demo access.' : 'Demo access could not load. The server may be starting.'}</p>{optionsState === 'error' && <button type="button" onClick={() => setOptionsAttempt(value => value + 1)}>Retry demo access</button>}</div>}
        {mode === 'login' && demo && <div className="auth-demo"><div className="auth-divider"><span>Take a look around</span></div><div className="auth-demo-buttons"><button disabled={!!busy} onClick={() => authenticate(undefined, 'passenger')}><span aria-hidden="true">♙</span><span><b>Demo Passenger</b><small>Explore the traveller experience</small></span></button><button disabled={!!busy} onClick={() => authenticate(undefined, 'admin')}><span aria-hidden="true">▦</span><span><b>Demo Admin</b><small>Explore the operations workspace</small></span></button></div><p>Shared demo accounts. Please use sample information.</p></div>}
        <p className="auth-switch">{mode === 'login' ? 'New to BusBD?' : 'Already have an account?'} <a href={mode === 'login' ? '/register' : '/login'} onClick={e => { e.preventDefault(); navigate(mode === 'login' ? '/register' : '/login') }}>{mode === 'login' ? 'Create an account' : 'Sign in'}</a></p>
      </div><footer className="auth-legal">BusBD Intelligence <span>Thoughtfully connected journeys.</span></footer>
    </section>
  </div>
}
