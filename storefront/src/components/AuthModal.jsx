import React, { useEffect, useState } from 'react'
import { Activity, KeyRound, LogOut, Package, ShoppingCart, X } from 'lucide-react'
import {
  confirmPasswordReset,
  fetchMyActivity,
  fetchOrders,
  requestPasswordReset,
} from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'

export default function AuthModal({ open, onClose }) {
  const { user, token, login, register, logout } = useAuth()
  const { items: cartItems, totals, setDrawerOpen } = useCart()

  const [mode, setMode] = useState('login') // 'login' | 'register' | 'forgot'
  const [accountTab, setAccountTab] = useState('purchases') // 'purchases' | 'cart' | 'activity'

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [resetCode, setResetCode] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [demoCodeHint, setDemoCodeHint] = useState('')
  const [forgotStep, setForgotStep] = useState('request') // 'request' | 'confirm'

  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  const [orders, setOrders] = useState([])
  const [activity, setActivity] = useState([])

  useEffect(() => {
    if (!open || !user || !token) return
    fetchOrders(token)
      .then((d) => setOrders(d.orders || []))
      .catch(() => setOrders([]))
    fetchMyActivity(token)
      .then((d) => setActivity(d.activity || []))
      .catch(() => setActivity([]))
  }, [open, token, user])

  if (!open) return null

  const resetMessages = () => {
    setError('')
    setInfo('')
  }

  const handleAuthSubmit = async (e) => {
    e.preventDefault()
    resetMessages()
    setBusy(true)
    try {
      if (mode === 'login') {
        await login({ email, password })
      } else if (mode === 'register') {
        await register({ name, email, password })
      }
      setPassword('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const handleForgotSubmit = async (e) => {
    e.preventDefault()
    resetMessages()
    setBusy(true)
    try {
      if (forgotStep === 'request') {
        const res = await requestPasswordReset(email)
        setDemoCodeHint(res.demo_reset_code || '')
        setInfo(res.message)
        setForgotStep('confirm')
      } else {
        const res = await confirmPasswordReset({
          email,
          reset_code: resetCode,
          new_password: newPassword,
        })
        setInfo(res.message)
        setMode('login')
        setForgotStep('request')
        setResetCode('')
        setNewPassword('')
        setDemoCodeHint('')
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const handleLogout = () => {
    logout()
    setOrders([])
    setActivity([])
    setMode('login')
    resetMessages()
  }

  return (
    <div className="overlay-backdrop center" onClick={onClose}>
      <div className={`modal-card ${user ? '' : 'narrow'}`} onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 16,
          }}
        >
          <h3 style={{ fontSize: 19, fontWeight: 800 }}>
            {user
              ? 'My FreshMart Account'
              : mode === 'login'
                ? 'Customer Sign In'
                : mode === 'register'
                  ? 'Create Customer Account'
                  : 'Reset Password'}
          </h3>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {user ? (
          <div>
            <div
              style={{
                background: 'var(--green-50)',
                border: '1px solid #cce3c8',
                borderRadius: 12,
                padding: 14,
                marginBottom: 16,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div style={{ fontWeight: 800, fontSize: 16 }}>{user.name}</div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-500)' }}>
                  {user.email} &bull; Saved in MongoDB
                </div>
              </div>
              <button
                type="button"
                className="btn-outline"
                style={{ padding: '7px 12px', fontSize: 12 }}
                onClick={handleLogout}
              >
                <LogOut size={14} /> Sign Out
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`filter-pill ${accountTab === 'purchases' ? 'active' : ''}`}
                onClick={() => setAccountTab('purchases')}
              >
                <Package size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                Previous Purchases ({orders.length})
              </button>
              <button
                type="button"
                className={`filter-pill ${accountTab === 'cart' ? 'active' : ''}`}
                onClick={() => setAccountTab('cart')}
              >
                <ShoppingCart size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                Saved Cart ({totals.itemCount})
              </button>
              <button
                type="button"
                className={`filter-pill ${accountTab === 'activity' ? 'active' : ''}`}
                onClick={() => setAccountTab('activity')}
              >
                <Activity size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                Recent Activity ({activity.length})
              </button>
            </div>

            {accountTab === 'purchases' && (
              <div style={{ maxHeight: 340, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
                {orders.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--ink-500)' }}>
                    You haven&apos;t placed any orders yet.
                  </p>
                ) : (
                  orders.map((ord) => (
                    <div
                      key={ord.order_id}
                      style={{
                        border: '1px solid var(--border)',
                        borderRadius: 12,
                        padding: 12,
                        fontSize: 12.5,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
                        <span>{ord.order_id}</span>
                        <span style={{ color: 'var(--green-800)' }}>${ord.grand_total.toFixed(2)}</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-500)', margin: '2px 0 8px' }}>
                        {ord.created_at ? new Date(ord.created_at).toLocaleString() : ''} &bull; {ord.status}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {ord.items.map((it, i) => (
                          <div key={i} style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>
                              {it.quantity} &times; {it.name} ({it.sku})
                            </span>
                            <strong>${it.line_total.toFixed(2)}</strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {accountTab === 'cart' && (
              <div>
                {cartItems.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--ink-500)' }}>Your saved cart is empty.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 300, overflowY: 'auto' }}>
                    {cartItems.map(({ sku, quantity, product }) => (
                      <div
                        key={sku}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: 10,
                          border: '1px solid var(--border)',
                          borderRadius: 10,
                          fontSize: 13,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <img
                            src={product.online_metadata.local_image}
                            alt={product.name}
                            style={{ width: 40, height: 40, objectFit: 'contain' }}
                          />
                          <div>
                            <div style={{ fontWeight: 700 }}>{product.name}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--ink-500)' }}>
                              Qty: {quantity} &bull; ${product.pricing.effective_price.toFixed(2)} each
                            </div>
                          </div>
                        </div>
                        <strong>${(product.pricing.effective_price * quantity).toFixed(2)}</strong>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ marginTop: 8, justifyContent: 'center' }}
                      onClick={() => {
                        onClose()
                        setDrawerOpen(true)
                      }}
                    >
                      Open Cart &amp; Checkout (${totals.grandTotal.toFixed(2)})
                    </button>
                  </div>
                )}
              </div>
            )}

            {accountTab === 'activity' && (
              <div style={{ maxHeight: 320, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                {activity.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--ink-500)' }}>
                    No logged-in activity recorded yet. Browse or add items to cart to see your live history.
                  </p>
                ) : (
                  activity.map((ev, i) => (
                    <div
                      key={i}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '8px 12px',
                        borderRadius: 8,
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        fontSize: 12.5,
                      }}
                    >
                      <span>
                        <strong>{ev.event_type}</strong> &bull; {ev.sku}
                        {ev.query ? ` ("${ev.query}")` : ''}
                      </span>
                      <span style={{ color: 'var(--ink-500)', fontSize: 11.5 }}>
                        {ev.created_at ? new Date(ev.created_at).toLocaleTimeString() : ''}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        ) : (
          <div>
            {error && (
              <div
                style={{
                  background: '#fef2f2',
                  color: '#991b1b',
                  padding: '9px 12px',
                  borderRadius: 8,
                  fontSize: 12.5,
                  marginBottom: 12,
                }}
              >
                {error}
              </div>
            )}
            {info && (
              <div
                style={{
                  background: 'var(--green-50)',
                  color: 'var(--green-900)',
                  border: '1px solid #cce3c8',
                  padding: '9px 12px',
                  borderRadius: 8,
                  fontSize: 12.5,
                  marginBottom: 12,
                }}
              >
                {info}
                {demoCodeHint && (
                  <div style={{ marginTop: 4, fontWeight: 800 }}>
                    Demo Verification Code: <code>{demoCodeHint}</code>
                  </div>
                )}
              </div>
            )}

            {mode === 'forgot' ? (
              <form onSubmit={handleForgotSubmit}>
                <div className="form-group">
                  <label className="form-label">Registered Email Address</label>
                  <input
                    type="email"
                    className="form-control"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    disabled={forgotStep === 'confirm'}
                  />
                </div>

                {forgotStep === 'confirm' && (
                  <>
                    <div className="form-group">
                      <label className="form-label">6-Digit Verification Code</label>
                      <input
                        className="form-control"
                        required
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        placeholder="Enter 6-digit code"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">New Password</label>
                      <input
                        type="password"
                        className="form-control"
                        required
                        minLength={6}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                      />
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  className="btn-primary"
                  style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}
                  disabled={busy}
                >
                  <KeyRound size={15} />
                  {busy
                    ? 'Please wait...'
                    : forgotStep === 'request'
                      ? 'SEND RESET CODE'
                      : 'UPDATE PASSWORD'}
                </button>

                <p style={{ textAlign: 'center', fontSize: 13, marginTop: 14, color: 'var(--ink-500)' }}>
                  Remembered your password?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login')
                      setForgotStep('request')
                      resetMessages()
                    }}
                    style={{ border: 'none', background: 'none', color: 'var(--green-700)', fontWeight: 700 }}
                  >
                    Back to Sign In
                  </button>
                </p>
              </form>
            ) : (
              <form onSubmit={handleAuthSubmit}>
                {mode === 'register' && (
                  <div className="form-group">
                    <label className="form-label">Full Name</label>
                    <input
                      className="form-control"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Sarah Johnson"
                    />
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label">Email Address</label>
                  <input
                    type="email"
                    className="form-control"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </div>

                <div className="form-group">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label className="form-label">Password</label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('forgot')
                          setForgotStep('request')
                          resetMessages()
                        }}
                        style={{
                          border: 'none',
                          background: 'none',
                          color: 'var(--green-700)',
                          fontSize: 12,
                          fontWeight: 600,
                          marginBottom: 4,
                        }}
                      >
                        Forgot Password?
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    className="form-control"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                  />
                </div>

                <button
                  type="submit"
                  className="btn-primary"
                  style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}
                  disabled={busy}
                >
                  {busy ? 'Please wait...' : mode === 'login' ? 'SIGN IN' : 'CREATE ACCOUNT'}
                </button>

                <p style={{ textAlign: 'center', fontSize: 13, marginTop: 14, color: 'var(--ink-500)' }}>
                  {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode(mode === 'login' ? 'register' : 'login')
                      resetMessages()
                    }}
                    style={{
                      border: 'none',
                      background: 'none',
                      color: 'var(--green-700)',
                      fontWeight: 700,
                    }}
                  >
                    {mode === 'login' ? 'Create Account' : 'Sign In'}
                  </button>
                </p>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
