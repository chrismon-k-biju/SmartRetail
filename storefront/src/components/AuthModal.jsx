import React, { useEffect, useState } from 'react'
import { LogOut, Package, X } from 'lucide-react'
import { fetchOrders } from '../api/client'
import { useAuth } from '../context/AuthContext'

export default function AuthModal({ open, onClose }) {
  const { user, token, login, register, logout } = useAuth()
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [orders, setOrders] = useState([])

  useEffect(() => {
    if (!open) return
    fetchOrders(token)
      .then((d) => setOrders(d.orders || []))
      .catch(() => setOrders([]))
  }, [open, token, user])

  if (!open) return null

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (mode === 'login') {
        await login({ email, password })
      } else {
        await register({ name, email, password })
      }
      setPassword('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="overlay-backdrop center" onClick={onClose}>
      <div className="modal-card narrow" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ fontSize: 19, fontWeight: 800 }}>
            {user ? 'My FreshMart Account' : mode === 'login' ? 'Sign In' : 'Create Account'}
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
                borderRadius: 12,
                padding: 14,
                marginBottom: 16,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <div style={{ fontWeight: 800, fontSize: 15 }}>{user.name}</div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-500)' }}>{user.email}</div>
              </div>
              <button
                type="button"
                className="btn-outline"
                style={{ padding: '7px 12px', fontSize: 12 }}
                onClick={logout}
              >
                <LogOut size={14} /> Sign Out
              </button>
            </div>

            <h4 style={{ fontSize: 14, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Package size={15} color="var(--green-700)" /> Recent Orders ({orders.length})
            </h4>

            {orders.length === 0 ? (
              <p style={{ fontSize: 13, color: 'var(--ink-500)' }}>No orders placed yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 260, overflowY: 'auto' }}>
                {orders.map((ord) => (
                  <div
                    key={ord.order_id}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: 10,
                      padding: 10,
                      fontSize: 12.5,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                      <span>{ord.order_id}</span>
                      <span style={{ color: 'var(--green-700)' }}>${ord.grand_total.toFixed(2)}</span>
                    </div>
                    <div style={{ color: 'var(--ink-500)', marginTop: 2 }}>
                      {ord.items.length} item(s) &bull; {ord.status}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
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
              <label className="form-label">Password</label>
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
                  setError('')
                }}
                style={{
                  border: 'none',
                  background: 'none',
                  color: 'var(--green-700)',
                  fontWeight: 700,
                }}
              >
                {mode === 'login' ? 'Register' : 'Sign In'}
              </button>
            </p>
          </form>
        )}
      </div>
    </div>
  )
}
