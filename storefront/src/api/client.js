const API_BASE = '/api/v1'

export function getSessionId() {
  let sid = sessionStorage.getItem('freshmart_session_id')
  if (!sid) {
    sid = `sess_${Math.floor(1000 + Math.random() * 9000)}_${Date.now().toString(36)}`
    sessionStorage.setItem('freshmart_session_id', sid)
  }
  return sid
}

function authHeaders(token) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}

export async function fetchProducts({ category, search, dealsOnly, sort } = {}) {
  const params = new URLSearchParams()
  if (category && category !== 'All Categories') params.set('category', category)
  if (search && search.trim()) params.set('search', search.trim())
  if (dealsOnly) params.set('deals_only', 'true')
  if (sort) params.set('sort', sort)
  const qs = params.toString()
  const res = await fetch(`${API_BASE}/products${qs ? `?${qs}` : ''}`)
  if (!res.ok) throw new Error('Failed to load products')
  return res.json()
}

export async function fetchCategories() {
  const res = await fetch(`${API_BASE}/categories`)
  if (!res.ok) throw new Error('Failed to load categories')
  return res.json()
}

export async function trackClickstream({ sku = 'STOREFRONT', eventType, dwellTimeSeconds = 0, query = null, metadata = {} }) {
  try {
    const token = localStorage.getItem('freshmart_token') || ''
    await fetch(`${API_BASE}/events/clickstream`, {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({
        session_id: getSessionId(),
        sku,
        event_type: eventType,
        dwell_time_seconds: Math.max(0, Math.round(dwellTimeSeconds)),
        query,
        metadata,
      }),
    })
  } catch {
    // Non-blocking telemetry
  }
}

export async function submitOrder(payload, token) {
  const res = await fetch(`${API_BASE}/orders`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ ...payload, session_id: getSessionId() }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.detail || 'Checkout failed')
  return data
}

export async function fetchOrders(token) {
  const params = token ? '' : `?session_id=${encodeURIComponent(getSessionId())}`
  const res = await fetch(`${API_BASE}/orders${params}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!res.ok) throw new Error('Failed to load orders')
  return res.json()
}

export async function fetchUserCart(token) {
  const res = await fetch(`${API_BASE}/cart`, { headers: authHeaders(token) })
  if (!res.ok) throw new Error('Failed to load saved cart')
  return res.json()
}

export async function saveUserCart(items, token) {
  if (!token) return
  try {
    await fetch(`${API_BASE}/cart`, {
      method: 'PUT',
      headers: authHeaders(token),
      body: JSON.stringify({
        items: items.map((i) => ({ sku: i.sku, quantity: i.quantity })),
      }),
    })
  } catch {
    // Non-blocking cart sync
  }
}

export async function fetchMyActivity(token) {
  const res = await fetch(`${API_BASE}/auth/me/activity`, { headers: authHeaders(token) })
  if (!res.ok) throw new Error('Failed to load activity')
  return res.json()
}

export async function registerUser({ name, email, password }) {
  const res = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.detail || 'Registration failed')
  return data
}

export async function loginUser({ email, password }) {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.detail || 'Invalid credentials')
  return data
}

export async function requestPasswordReset(email) {
  const res = await fetch(`${API_BASE}/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.detail || 'Could not start password reset')
  return data
}

export async function confirmPasswordReset({ email, reset_code, new_password }) {
  const res = await fetch(`${API_BASE}/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, reset_code, new_password }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.detail || 'Could not reset password')
  return data
}

export async function subscribeNewsletter(email) {
  const res = await fetch(`${API_BASE}/newsletter`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.detail || 'Subscription failed')
  return data
}

export async function lookupPosItem(code) {
  const res = await fetch(`${API_BASE}/pos/lookup/${encodeURIComponent(code)}`)
  const data = await res.json()
  if (!res.ok) throw new Error(data.detail || 'Barcode/SKU not found')
  return data
}

export async function posLoyaltyCheckin(payload, posToken) {
  const res = await fetch(`${API_BASE}/pos/loyalty-checkin`, {
    method: 'POST',
    headers: authHeaders(posToken),
    body: JSON.stringify(payload),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.detail || 'Loyalty check-in failed')
  return data
}

export async function submitPosBill(payload, posToken) {
  const res = await fetch(`${API_BASE}/pos/bills`, {
    method: 'POST',
    headers: authHeaders(posToken),
    body: JSON.stringify(payload),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.detail || 'Billing failed')
  return data
}

export async function fetchPosBills(posToken, limit = 15) {
  const res = await fetch(`${API_BASE}/pos/bills?limit=${limit}`, {
    headers: authHeaders(posToken),
  })
  if (!res.ok) throw new Error('Failed to load POS bills')
  return res.json()
}
