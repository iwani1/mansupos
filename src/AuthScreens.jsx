import React, { useState } from 'react';
import { ArrowRight, Download, Eye, EyeOff, LoaderCircle, LockKeyhole, LogOut, ShieldCheck } from 'lucide-react';
import { Notice, Spinner } from './components.jsx';
import './auth.css';

// Signed-out and pre-workspace screens (DESIGN.md "Sign-in"): one centred
// column on the page ground, the same brand row as the sidebar, one panel.
// All sign-in, demo and password logic stays in App.jsx; these only render.
function Brand({ config }) {
  const platform = config?.platformShop;
  const name = platform ? config.businessName || 'MansuPOS' : null;
  return <div className="auth-brand">
    <span className="brand-mark" aria-hidden="true">{platform ? (name || 'M').slice(0, 1).toUpperCase() : 'M'}</span>
    <span className="auth-brand-name">{platform ? <strong>{name}</strong> : <strong>MANSU<span>TRENDZGH</span></strong>}<small>{platform ? 'Mansu POS' : 'Retail POS'}</small></span>
  </div>;
}

export function AuthFrame({ config, children, footer }) {
  return <div className="auth-screen ds"><main className="auth-column">
    <Brand config={config} />
    {children}
    {footer && <p className="auth-footnote">{footer}</p>}
  </main></div>;
}

export function BootScreen({ error }) {
  return <AuthFrame>
    <div className="auth-panel auth-boot" aria-live="polite">
      <h1 className="sr-only">MANSUTRENDZGH Retail POS</h1>
      {error ? <Notice tone="error">{error}<button className="button secondary" onClick={() => location.reload()}>Try again</button></Notice> : <Spinner label="Opening your workspace…" />}
    </div>
  </AuthFrame>;
}

function PasswordField({ id, label, value, onChange, autoComplete, minLength, maxLength, hint }) {
  const [shown, setShown] = useState(false);
  return <div className="auth-field">
    <label htmlFor={id}>{label}</label>
    <div className="auth-password">
      <input id={id} className="input" type={shown ? 'text' : 'password'} autoComplete={autoComplete} required minLength={minLength} maxLength={maxLength} value={value} onChange={onChange} aria-describedby={hint ? `${id}-hint` : undefined} />
      <button type="button" className="auth-reveal" onClick={() => setShown(v => !v)} aria-label={shown ? 'Hide' : 'Show'} title={shown ? 'Hide characters' : 'Show characters'} aria-controls={id} aria-pressed={shown}>{shown ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}</button>
    </div>
    {hint && <p className="auth-hint" id={`${id}-hint`}>{hint}</p>}
  </div>;
}

export function SignInScreen({ config, login, setLogin, busy, error, onSubmit, onDemo, installPrompt, installed, onInstall }) {
  const demo = config.mode === 'demo';
  return <AuthFrame config={config} footer={demo ? <><ShieldCheck size={14} aria-hidden="true" />No username or password. Enters as Demo Owner.</> : <><LockKeyhole size={14} aria-hidden="true" />Named accounts. Secure, eight-hour sessions.</>}>
    <form onSubmit={onSubmit} className="auth-panel" aria-labelledby="auth-title">
      <h1 id="auth-title">{config.liveReadOnly ? 'View live products.' : 'Open your register.'}</h1>
      <p className="auth-lead">{demo ? 'Safe practice workspace. No real payments or live store changes.' : config.liveReadOnly ? 'Live store catalogue · checkout locked.' : `Sign in to your ${config.mode} workspace.`}</p>
      {config.liveReadOnly && <Notice tone="warning">This workspace reads live product and stock data but cannot create orders or record payments. Do not collect money or release goods through this POS.</Notice>}
      {!demo && !config.configured && <Notice>Owner setup required. Configure credentials and the first owner account using docs/SETUP.md.</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      {demo ? <button type="button" className="button primary auth-submit" onClick={onDemo} disabled={busy}>{busy ? <LoaderCircle className="spin" size={18} aria-hidden="true" /> : <ArrowRight size={18} aria-hidden="true" />}{busy ? 'Opening demo…' : 'Open demo workspace'}</button> : <>
        <div className="auth-field"><label htmlFor="auth-username">Username</label><input id="auth-username" className="input" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={login.username} onChange={e => setLogin({ ...login, username: e.target.value })} /></div>
        <PasswordField id="auth-password" label="Password" autoComplete="current-password" value={login.password} onChange={e => setLogin({ ...login, password: e.target.value })} />
        <button className="button primary auth-submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={18} aria-hidden="true" /> : <ArrowRight size={18} aria-hidden="true" />}{busy ? 'Signing in…' : 'Sign in'}</button>
      </>}
      {installPrompt && !installed && <button type="button" className="button secondary auth-install" onClick={onInstall}><Download size={18} aria-hidden="true" />Install app</button>}
    </form>
  </AuthFrame>;
}

export function SetPasswordScreen({ config, form, setForm, busy, onSubmit, onSignOut, children }) {
  return <AuthFrame config={config}>
    <form className="auth-panel force-password" onSubmit={onSubmit} aria-labelledby="auth-title">
      <h1 id="auth-title">Set your password</h1>
      <p className="auth-lead">This is a temporary password. Choose a new one before using the register.</p>
      <PasswordField id="auth-current" label="Temporary password" autoComplete="current-password" value={form.currentPassword} onChange={e => setForm({ ...form, currentPassword: e.target.value })} />
      <PasswordField id="auth-new" label="New password" autoComplete="new-password" minLength={12} maxLength={256} hint="At least 12 characters." value={form.newPassword} onChange={e => setForm({ ...form, newPassword: e.target.value })} />
      <button className="button primary auth-submit" disabled={busy}>{busy ? 'Saving…' : 'Set password'}</button>
      {onSignOut && <button type="button" className="button quiet auth-signout" onClick={onSignOut} disabled={busy}><LogOut size={16} aria-hidden="true" />Sign out</button>}
    </form>
    {children}
  </AuthFrame>;
}
