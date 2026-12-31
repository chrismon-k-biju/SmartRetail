import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Barcode,
  CheckCircle2,
  CreditCard,
  Lock,
  LogOut,
  Minus,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Store,
  Trash2,
  UserCheck,
} from 'lucide-react'
import {
  fetchPosBills,
  fetchProducts,
  loginUser,
  lookupPosItem,
  posLoyaltyCheckin,
  submitPosBill,
} from '../api/client'

const ALLOWED_POS_ROLES = ['cashier', 'floor_manager', 'supply_chain_director']

function printReceipt(bill) {
  if (!bill) return
  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')

  const rows = (bill.items || [])
    .map(
      (it) => `
      <tr>
        <td style="padding:5px 0;text-align:left;">
          <strong>${esc(it.name)}</strong><br/>
          <span style="font-size:11px;color:#555;">${esc(it.sku)} &bull; $${Number(it.pos_unit_price).toFixed(2)} ea</span>
        </td>
        <td style="padding:5px 4px;text-align:center;">${it.quantity}</td>
        <td style="padding:5px 0;text-align:right;">$${Number(it.line_total).toFixed(2)}</td>
      </tr>`
    )
    .join('')

  const created = bill.created_at ? new Date(bill.created_at).toLocaleString() : new Date().toLocaleString()

  const html = `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <title>FreshMart Receipt ${esc(bill.bill_id)}</title>
      <style>
        @page { margin: 10mm; }
        body {
          font-family: 'Courier New', Courier, monospace;
          color: #111;
          width: 310px;
          margin: 0 auto;
          padding: 12px 0;
          font-size: 12.5px;
          line-height: 1.4;
        }
        .center { text-align: center; }
        .hr { border-top: 1px dashed #333; margin: 10px 0; }
        table { width: 100%; border-collapse: collapse; }
        th { border-bottom: 1px solid #333; padding-bottom: 4px; font-size: 11.5px; }
        .tot-row { display: flex; justify-content: space-between; margin: 3px 0; }
        .grand { font-size: 15px; font-weight: bold; margin-top: 6px; padding-top: 6px; border-top: 1px solid #333; }
      </style>
    </head>
    <body>
      <div class="center">
        <div style="font-size:18px;font-weight:bold;">FRESHMART SUPERMARKET</div>
        <div style="font-size:11px;">123 Green Street, Freshville, CA 90210</div>
        <div style="font-size:11px;">Tel: (123) 456-7890 &bull; SmartRetail POS</div>
      </div>
      <div class="hr"></div>
      <div><strong>Bill No:</strong> ${esc(bill.bill_id)}</div>
      <div><strong>Date:</strong> ${esc(created)}</div>
      <div><strong>Branch:</strong> ${esc(bill.branch_id)} (${esc(bill.terminal_id)})</div>
      <div><strong>Cashier:</strong> ${esc(bill.cashier_name)}</div>
      ${bill.loyalty_id ? `<div><strong>Loyalty ID:</strong> ${esc(bill.loyalty_id)}</div>` : ''}
      <div class="hr"></div>
      <table>
        <thead>
          <tr>
            <th style="text-align:left;">Item</th>
            <th style="text-align:center;">Qty</th>
            <th style="text-align:right;">Total</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="hr"></div>
      <div class="tot-row"><span>Subtotal</span><span>$${Number(bill.subtotal).toFixed(2)}</span></div>
      ${Number(bill.discount_total) > 0 ? `<div class="tot-row"><span>Markdown Savings</span><span>-$${Number(bill.discount_total).toFixed(2)}</span></div>` : ''}
      <div class="tot-row"><span>Tax</span><span>$${Number(bill.tax_total).toFixed(2)}</span></div>
      <div class="tot-row grand"><span>GRAND TOTAL</span><span>$${Number(bill.grand_total).toFixed(2)}</span></div>
      <div class="hr"></div>
      <div class="tot-row"><span>Payment Mode</span><span>${esc(String(bill.payment_method || '').toUpperCase())}</span></div>
      <div class="tot-row"><span>Amount Paid</span><span>$${Number(bill.amount_tendered ?? bill.grand_total).toFixed(2)}</span></div>
      ${Number(bill.change_due) > 0 ? `<div class="tot-row"><span>Change Returned</span><span>$${Number(bill.change_due).toFixed(2)}</span></div>` : ''}
      <div class="hr"></div>
      <div class="center" style="font-size:11px;">
        Thank you for shopping at FreshMart!<br/>
        Fresh. Quality. Everyday.
      </div>
    </body>
  </html>`

  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  document.body.appendChild(iframe)

  const doc = iframe.contentWindow.document
  doc.open()
  doc.write(html)
  doc.close()

  iframe.onload = () => {
    iframe.contentWindow.focus()
    iframe.contentWindow.print()
    setTimeout(() => document.body.removeChild(iframe), 1000)
  }
}

export default function PosTerminal({ onBillComplete }) {
  const [posToken, setPosToken] = useState(() => localStorage.getItem('freshmart_pos_token') || '')
  const [posStaff, setPosStaff] = useState(() => {
    try {
      const saved = localStorage.getItem('freshmart_pos_user')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })

  // POS Login state (Staff only — no self-registration or forgot password)
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [loginBusy, setLoginBusy] = useState(false)

  const [products, setProducts] = useState([])
  const [bills, setBills] = useState([])
  const [loading, setLoading] = useState(true)

  const [branchId, setBranchId] = useState(() =>
    posStaff?.branch_id && posStaff.branch_id !== 'ALL' ? posStaff.branch_id : 'BRANCH_01'
  )
  const [terminalId, setTerminalId] = useState('POS_01')

  const [scanInput, setScanInput] = useState('')
  const [filterText, setFilterText] = useState('')
  const [loyaltyId, setLoyaltyId] = useState('')
  const [checkedInLoyalty, setCheckedInLoyalty] = useState('')

  const [billItems, setBillItems] = useState([])
  const [paymentMethod, setPaymentMethod] = useState('cash')
  const [amountTendered, setAmountTendered] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [lastReceipt, setLastReceipt] = useState(null)

  const handlePosLogin = async (e) => {
    e.preventDefault()
    setLoginError('')
    setLoginBusy(true)
    try {
      const data = await loginUser({ email: loginEmail, password: loginPassword })
      if (!ALLOWED_POS_ROLES.includes(data.user.role)) {
        setLoginError('Customer accounts cannot access the Supermarket POS Terminal. Use a Cashier, Floor Manager, or Director account.')
        return
      }
      setPosToken(data.token)
      setPosStaff(data.user)
      localStorage.setItem('freshmart_pos_token', data.token)
      localStorage.setItem('freshmart_pos_user', JSON.stringify(data.user))
      if (data.user.branch_id && data.user.branch_id !== 'ALL') {
        setBranchId(data.user.branch_id)
      }
      setLoginPassword('')
    } catch (err) {
      setLoginError(err.message)
    } finally {
      setLoginBusy(false)
    }
  }

  const handlePosLogout = () => {
    setPosToken('')
    setPosStaff(null)
    localStorage.removeItem('freshmart_pos_token')
    localStorage.removeItem('freshmart_pos_user')
    setBillItems([])
    setLastReceipt(null)
    setStatusMsg('')
    setErrorMsg('')
  }

  const loadData = useCallback(async () => {
    if (!posToken) return
    setLoading(true)
    try {
      const [pRes, bRes] = await Promise.all([fetchProducts({}), fetchPosBills(posToken, 10)])
      setProducts(pRes.products || [])
      setBills(bRes.bills || [])
    } catch (err) {
      setErrorMsg('Unable to reach SmartRetail API or POS session expired.')
    } finally {
      setLoading(false)
    }
  }, [posToken])

  useEffect(() => {
    if (posToken && posStaff) {
      loadData()
    }
  }, [posToken, posStaff, loadData])

  const totals = useMemo(() => {
    let subtotal = 0
    let savings = 0
    let tax = 0
    let qty = 0
    for (const entry of billItems) {
      const p = entry.product.pricing
      const eff = p.effective_price
      const lineSub = eff * entry.quantity
      subtotal += lineSub
      savings += Math.max(0, (p.mrp - eff) * entry.quantity)
      tax += lineSub * ((p.tax_rate_pct || 0) / 100)
      qty += entry.quantity
    }
    const grandTotal = subtotal + tax
    const tendered = amountTendered ? parseFloat(amountTendered) : grandTotal
    const change = Math.max(0, tendered - grandTotal)
    return {
      qty,
      subtotal: +subtotal.toFixed(2),
      savings: +savings.toFixed(2),
      tax: +tax.toFixed(2),
      grandTotal: +grandTotal.toFixed(2),
      change: +change.toFixed(2),
    }
  }, [billItems, amountTendered])

  const scanMatches = useMemo(() => {
    const q = scanInput.trim().toLowerCase()
    if (!q) return []
    return products
      .filter((p) => {
        const name = String(p.name ?? '').toLowerCase()
        const sku = String(p.sku ?? '').toLowerCase()
        const barcode = String(p.barcode ?? '').toLowerCase()
        const brand = String(p.brand ?? '').toLowerCase()
        const category = String(p.category ?? '').toLowerCase()
        return (
          name.includes(q) ||
          sku.includes(q) ||
          barcode.includes(q) ||
          brand.includes(q) ||
          category.includes(q)
        )
      })
      .slice(0, 6)
  }, [scanInput, products])

  // Render POS Staff Login Gate when not signed in
  if (!posToken || !posStaff) {
    return (
      <section className="pos-shell">
        <div className="container" style={{ maxWidth: 460, paddingTop: 32 }}>
          <div className="pos-card" style={{ padding: 28 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              <div className="brand-icon">
                <Lock size={20} />
              </div>
              <div>
                <h1 style={{ fontSize: 20, fontWeight: 800, lineHeight: 1.15 }}>
                  Supermarket POS Staff Login
                </h1>
                <p style={{ fontSize: 12.5, color: 'var(--ink-500)' }}>
                  Authorized Cashier, Floor Manager, or Director sign-in required
                </p>
              </div>
            </div>

            {loginError && (
              <div
                style={{
                  background: '#fef2f2',
                  color: '#991b1b',
                  border: '1px solid #fecaca',
                  padding: '10px 12px',
                  borderRadius: 8,
                  fontSize: 12.5,
                  marginBottom: 14,
                }}
              >
                {loginError}
              </div>
            )}

            <form onSubmit={handlePosLogin}>
              <div className="form-group">
                <label className="form-label">Staff Email</label>
                <input
                  type="email"
                  className="form-control"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="cashier@smartretail.com"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Password</label>
                <input
                  type="password"
                  className="form-control"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter staff password"
                />
              </div>
              <button
                type="submit"
                className="btn-primary"
                style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}
                disabled={loginBusy}
              >
                <Store size={16} />
                {loginBusy ? 'SIGNING IN...' : 'OPEN POS REGISTER'}
              </button>
            </form>

            <div
              style={{
                marginTop: 18,
                padding: 12,
                borderRadius: 10,
                background: 'var(--green-50)',
                border: '1px solid #cce3c8',
                fontSize: 12,
                color: 'var(--ink-700)',
              }}
            >
              <strong>Staff Access Only:</strong> New Cashier &amp; Floor Manager accounts are
              provisioned by the Supply Chain Director in the SmartRetail Dashboard.
              <div style={{ marginTop: 6, fontSize: 11.5 }}>
                Demo Cashier: <code>cashier@smartretail.com</code> / <code>cashier123</code>
              </div>
            </div>
          </div>
        </div>
      </section>
    )
  }

  const isDirector = posStaff.role === 'supply_chain_director'

  const addItemToBill = (product) => {
    setErrorMsg('')
    const shelfStock = product.inventory?.shelf_stock ?? 0
    if (shelfStock <= 0) {
      setErrorMsg(`${product.name} is out of physical shelf stock!`)
      return
    }
    setBillItems((prev) => {
      const idx = prev.findIndex((i) => i.sku === product.sku)
      if (idx >= 0) {
        if (prev[idx].quantity >= shelfStock) {
          setErrorMsg(`Only ${shelfStock} unit(s) of ${product.name} on shelf.`)
          return prev
        }
        const next = [...prev]
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1, product }
        return next
      }
      return [...prev, { sku: product.sku, quantity: 1, product }]
    })
  }

  const updateBillQty = (sku, delta) => {
    setBillItems((prev) =>
      prev
        .map((entry) => {
          if (entry.sku !== sku) return entry
          const maxShelf = entry.product.inventory?.shelf_stock ?? 99
          const nextQty = Math.min(maxShelf, entry.quantity + delta)
          return { ...entry, quantity: nextQty }
        })
        .filter((e) => e.quantity > 0)
    )
  }

  const handleBarcodeScan = async (e) => {
    e.preventDefault()
    if (!scanInput.trim()) return
    setErrorMsg('')
    // Instant local match by exact barcode/SKU or top name match
    const q = scanInput.trim().toLowerCase()
    const exact = products.find(
      (p) =>
        String(p.sku ?? '').toLowerCase() === q ||
        String(p.barcode ?? '').trim() === scanInput.trim()
    )
    if (exact) {
      addItemToBill(exact)
      setStatusMsg(`Added: ${exact.name} (${exact.sku})`)
      setScanInput('')
      return
    }
    if (scanMatches.length > 0) {
      const top = scanMatches[0]
      addItemToBill(top)
      setStatusMsg(`Added: ${top.name} (${top.sku})`)
      setScanInput('')
      return
    }
    try {
      const product = await lookupPosItem(scanInput.trim())
      addItemToBill(product)
      setStatusMsg(`Added: ${product.name} (${product.sku})`)
      setScanInput('')
    } catch (err) {
      setErrorMsg(err.message)
    }
  }

  const handleLoyaltyCheckin = async (e) => {
    e.preventDefault()
    if (!loyaltyId.trim()) return
    setErrorMsg('')
    try {
      const res = await posLoyaltyCheckin(
        {
          loyalty_id: loyaltyId.trim(),
          branch_id: branchId,
          terminal_id: terminalId,
        },
        posToken
      )
      setCheckedInLoyalty(res.loyalty_id)
      setStatusMsg(`Loyalty member ${res.loyalty_id} checked in & streamed to telemetry.`)
    } catch (err) {
      setErrorMsg(err.message)
    }
  }

  const handleCompleteBill = async () => {
    if (billItems.length === 0) return
    setSubmitting(true)
    setErrorMsg('')
    try {
      const res = await submitPosBill(
        {
          branch_id: branchId,
          terminal_id: terminalId,
          cashier_name: posStaff.name,
          loyalty_id: checkedInLoyalty || null,
          payment_method: paymentMethod,
          amount_tendered:
            paymentMethod === 'cash' && amountTendered ? parseFloat(amountTendered) : totals.grandTotal,
          items: billItems.map((i) => ({ sku: i.sku, quantity: i.quantity })),
        },
        posToken
      )
      setLastReceipt(res.bill)
      setBillItems([])
      setAmountTendered('')
      setCheckedInLoyalty('')
      setLoyaltyId('')
      setStatusMsg(`Bill ${res.bill.bill_id} completed! Shelf stock & live dashboard updated.`)
      onBillComplete?.(res.bill)
      loadData()
    } catch (err) {
      setErrorMsg(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const visibleProducts = products.filter((p) => {
    if (!filterText.trim()) return true
    const q = filterText.toLowerCase()
    return (
      String(p.name ?? '').toLowerCase().includes(q) ||
      String(p.sku ?? '').toLowerCase().includes(q) ||
      String(p.barcode ?? '').toLowerCase().includes(q) ||
      String(p.brand ?? '').toLowerCase().includes(q) ||
      String(p.category ?? '').toLowerCase().includes(q)
    )
  })

  return (
    <section className="pos-shell">
      <div className="container">
        <div className="pos-header-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="brand-icon">
              <Store size={20} />
            </div>
            <div>
              <h1 style={{ fontSize: 21, fontWeight: 800, lineHeight: 1.15 }}>
                FreshMart Supermarket POS Billing Terminal
              </h1>
              <p style={{ fontSize: 12.5, color: 'var(--ink-500)' }}>
                Signed in as <strong>{posStaff.name}</strong> ({posStaff.role}) &bull; Branch:{' '}
                <strong>{branchId}</strong>
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            {isDirector && (
              <select
                className="sort-select"
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
              >
                <option value="BRANCH_01">Branch 01 — Freshville Main</option>
                <option value="BRANCH_02">Branch 02 — Downtown Market</option>
                <option value="BRANCH_03">Branch 03 — Westside Express</option>
              </select>
            )}
            <select
              className="sort-select"
              value={terminalId}
              onChange={(e) => setTerminalId(e.target.value)}
            >
              <option value="POS_01">Counter #1</option>
              <option value="POS_02">Counter #2</option>
              <option value="POS_03">Self-Checkout #3</option>
            </select>
            <button type="button" className="btn-outline" style={{ padding: '7px 12px' }} onClick={loadData}>
              <RefreshCw size={14} /> Refresh
            </button>
            <button
              type="button"
              className="btn-outline"
              style={{ padding: '7px 12px', borderColor: '#dc2626', color: '#dc2626' }}
              onClick={handlePosLogout}
            >
              <LogOut size={14} /> Sign Out
            </button>
          </div>
        </div>

        {(statusMsg || errorMsg) && (
          <div
            style={{
              marginBottom: 16,
              padding: '10px 14px',
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 600,
              background: errorMsg ? '#fef2f2' : 'var(--green-50)',
              color: errorMsg ? '#991b1b' : 'var(--green-900)',
              border: `1px solid ${errorMsg ? '#fecaca' : '#cce3c8'}`,
            }}
          >
            {errorMsg || statusMsg}
          </div>
        )}

        <div className="pos-workspace">
          {/* Left Column */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="pos-tools-grid">
              <form className="pos-card" onSubmit={handleBarcodeScan} style={{ position: 'relative' }}>
                <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Barcode size={15} color="var(--green-700)" /> Scan Barcode, SKU, or Search Item Name
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="form-control"
                    value={scanInput}
                    onChange={(e) => setScanInput(e.target.value)}
                    placeholder="Type item name (e.g. Milk), SKU, or barcode..."
                  />
                  <button type="submit" className="btn-primary" style={{ padding: '9px 16px' }}>
                    ADD
                  </button>
                </div>
                {scanMatches.length > 0 && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 'calc(100% - 6px)',
                      left: 18,
                      right: 18,
                      zIndex: 30,
                      background: '#fff',
                      border: '1px solid var(--border)',
                      borderRadius: 10,
                      boxShadow: 'var(--shadow-lg)',
                      overflow: 'hidden',
                    }}
                  >
                    {scanMatches.map((m) => (
                      <button
                        key={m.sku}
                        type="button"
                        onClick={() => {
                          addItemToBill(m)
                          setStatusMsg(`Added: ${m.name} (${m.sku})`)
                          setScanInput('')
                        }}
                        style={{
                          width: '100%',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '9px 12px',
                          border: 'none',
                          borderBottom: '1px solid var(--border)',
                          background: '#fff',
                          fontSize: 12.5,
                          textAlign: 'left',
                        }}
                      >
                        <span>
                          <strong>{m.name}</strong>{' '}
                          <span style={{ color: 'var(--ink-500)' }}>({m.sku})</span>
                        </span>
                        <span style={{ color: 'var(--green-800)', fontWeight: 700 }}>
                          ${m.pricing.effective_price.toFixed(2)} &bull; Shelf: {m.inventory.shelf_stock}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </form>

              <form className="pos-card" onSubmit={handleLoyaltyCheckin}>
                <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <UserCheck size={15} color="var(--green-700)" /> Customer Loyalty Card Check-In
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="form-control"
                    value={loyaltyId}
                    onChange={(e) => setLoyaltyId(e.target.value)}
                    placeholder="e.g. LOYAL-8821 or Phone"
                  />
                  <button type="submit" className="btn-outline" style={{ padding: '9px 14px' }}>
                    CHECK IN
                  </button>
                </div>
                {checkedInLoyalty && (
                  <div style={{ fontSize: 12, color: 'var(--green-700)', fontWeight: 700, marginTop: 6 }}>
                    Active Member: {checkedInLoyalty}
                  </div>
                )}
              </form>
            </div>

            <div className="pos-card">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  marginBottom: 14,
                  flexWrap: 'wrap',
                }}
              >
                <h2 style={{ fontSize: 15, fontWeight: 800 }}>
                  Quick-Tap Shelf Items ({visibleProducts.length})
                </h2>
                <div style={{ position: 'relative', minWidth: 230 }}>
                  <Search
                    size={15}
                    style={{ position: 'absolute', left: 10, top: 10, color: 'var(--ink-400)' }}
                  />
                  <input
                    className="form-control"
                    style={{ paddingLeft: 32, paddingTop: 7, paddingBottom: 7 }}
                    placeholder="Filter shelf items..."
                    value={filterText}
                    onChange={(e) => setFilterText(e.target.value)}
                  />
                </div>
              </div>

              {loading ? (
                <p style={{ color: 'var(--ink-500)', fontSize: 13 }}>Loading shelf inventory...</p>
              ) : (
                <div className="pos-item-grid">
                  {visibleProducts.map((p) => {
                    const shelf = p.inventory.shelf_stock
                    const low = shelf <= p.inventory.reorder_level
                    return (
                      <button
                        key={p.sku}
                        type="button"
                        className="pos-sku-tile"
                        disabled={shelf <= 0}
                        onClick={() => addItemToBill(p)}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--green-700)' }}>
                            {p.sku}
                          </span>
                          <span
                            className={`stock-pill ${shelf <= 0 ? 'out' : low ? 'low' : ''}`}
                            style={{ position: 'static' }}
                          >
                            Shelf: {shelf}
                          </span>
                        </div>
                        <img
                          src={p.online_metadata.local_image}
                          alt={p.name}
                          style={{ width: 64, height: 64, objectFit: 'contain', margin: '6px auto' }}
                          onError={(e) => {
                            e.currentTarget.src = '/product-assets/hero-basket.jpg'
                          }}
                        />
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink-900)', lineHeight: 1.25 }}>
                          {p.name}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--ink-500)' }}>
                          {p.inventory.shelf_location}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
                          <strong style={{ fontSize: 15, color: 'var(--green-900)' }}>
                            ${p.pricing.effective_price.toFixed(2)}
                          </strong>
                          {p.pricing.active_markdown_pct > 0 && (
                            <span style={{ fontSize: 11, color: 'var(--green-700)', fontWeight: 700 }}>
                              -{Math.round(p.pricing.active_markdown_pct)}%
                            </span>
                          )}
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="pos-card">
              <h3 style={{ fontSize: 14, fontWeight: 800, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Receipt size={16} color="var(--green-700)" /> Recent Supermarket Receipts ({bills.length})
              </h3>
              {bills.length === 0 ? (
                <p style={{ fontSize: 12.5, color: 'var(--ink-500)' }}>
                  No POS bills recorded yet for this branch.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {bills.slice(0, 5).map((b) => (
                    <div
                      key={b.bill_id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 12px',
                        borderRadius: 8,
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        fontSize: 12.5,
                      }}
                    >
                      <div>
                        <strong>{b.bill_id}</strong> &bull; {b.cashier_name} ({b.terminal_id})
                        {b.loyalty_id ? ` • Loyalty: ${b.loyalty_id}` : ''}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontWeight: 800, color: 'var(--green-800)' }}>
                          ${b.grand_total.toFixed(2)} ({b.items.length} items)
                        </span>
                        <button
                          type="button"
                          onClick={() => printReceipt(b)}
                          style={{
                            border: '1px solid var(--border)',
                            background: '#fff',
                            borderRadius: 6,
                            padding: '4px 8px',
                            fontSize: 11.5,
                            fontWeight: 700,
                            color: 'var(--green-800)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <Printer size={12} /> Print
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Live Register */}
          <aside className="pos-register-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 style={{ fontSize: 17, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Receipt size={18} color="var(--green-700)" /> Current Bill ({totals.qty})
              </h2>
              {billItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBillItems([])}
                  style={{ border: 'none', background: 'none', color: 'var(--red-600)', fontSize: 12, fontWeight: 700 }}
                >
                  Clear Bill
                </button>
              )}
            </div>

            {billItems.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 12px', color: 'var(--ink-500)', fontSize: 13 }}>
                Tap any shelf item or scan a barcode to start billing.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 310, overflowY: 'auto', marginBottom: 14 }}>
                {billItems.map(({ sku, quantity, product }) => (
                  <div
                    key={sku}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      paddingBottom: 10,
                      borderBottom: '1px dashed var(--border)',
                    }}
                  >
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>{product.name}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-500)' }}>
                        ${product.pricing.effective_price.toFixed(2)} &times; {quantity}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => updateBillQty(sku, -1)}
                        style={{ width: 24, height: 24, borderRadius: 6, border: '1px solid var(--border)', background: '#fff', display: 'grid', placeItems: 'center' }}
                      >
                        <Minus size={12} />
                      </button>
                      <span style={{ fontWeight: 700, fontSize: 13, minWidth: 18, textAlign: 'center' }}>{quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateBillQty(sku, 1)}
                        style={{ width: 24, height: 24, borderRadius: 6, border: '1px solid var(--border)', background: '#fff', display: 'grid', placeItems: 'center' }}
                      >
                        <Plus size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateBillQty(sku, -quantity)}
                        style={{ border: 'none', background: 'none', color: 'var(--ink-400)' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <strong style={{ fontSize: 13.5, minWidth: 54, textAlign: 'right' }}>
                      ${(product.pricing.effective_price * quantity).toFixed(2)}
                    </strong>
                  </div>
                ))}
              </div>
            )}

            <div style={{ background: 'var(--surface)', borderRadius: 12, padding: 14, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--ink-500)' }}>Subtotal</span>
                <strong>${totals.subtotal.toFixed(2)}</strong>
              </div>
              {totals.savings > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--green-700)' }}>
                  <span>Markdown Discount</span>
                  <strong>-${totals.savings.toFixed(2)}</strong>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--ink-500)' }}>Tax</span>
                <span>${totals.tax.toFixed(2)}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 18,
                  fontWeight: 800,
                  paddingTop: 8,
                  borderTop: '1px solid var(--border)',
                }}
              >
                <span>Grand Total</span>
                <span style={{ color: 'var(--green-800)' }}>${totals.grandTotal.toFixed(2)}</span>
              </div>
            </div>

            <div style={{ marginTop: 14 }}>
              <label className="form-label">Payment Mode</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 12 }}>
                {['cash', 'card', 'upi'].map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`filter-pill ${paymentMethod === mode ? 'active' : ''}`}
                    style={{ borderRadius: 8, padding: '8px 0', textTransform: 'uppercase' }}
                    onClick={() => setPaymentMethod(mode)}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              {paymentMethod === 'cash' && billItems.length > 0 && (
                <div className="form-group">
                  <label className="form-label">Cash Tendered ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    className="form-control"
                    value={amountTendered}
                    onChange={(e) => setAmountTendered(e.target.value)}
                    placeholder={totals.grandTotal.toFixed(2)}
                  />
                  <div style={{ fontSize: 12, color: 'var(--green-700)', fontWeight: 700, marginTop: 4 }}>
                    Change Due: ${totals.change.toFixed(2)}
                  </div>
                </div>
              )}

              <button
                type="button"
                className="btn-primary"
                style={{ width: '100%', justifyContent: 'center', padding: '13px 16px' }}
                disabled={billItems.length === 0 || submitting}
                onClick={handleCompleteBill}
              >
                <CreditCard size={16} />
                {submitting ? 'PROCESSING BILL...' : `COMPLETE BILL • $${totals.grandTotal.toFixed(2)}`}
              </button>
            </div>

            {lastReceipt && (
              <div
                style={{
                  marginTop: 16,
                  padding: 14,
                  borderRadius: 12,
                  background: 'var(--green-50)',
                  border: '1px solid #cce3c8',
                  fontSize: 12.5,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <strong style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--green-900)' }}>
                    <CheckCircle2 size={15} /> Receipt {lastReceipt.bill_id}
                  </strong>
                  <button
                    type="button"
                    onClick={() => printReceipt(lastReceipt)}
                    style={{ border: 'none', background: 'none', color: 'var(--green-800)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <Printer size={13} /> Print Receipt
                  </button>
                </div>
                <div>Paid: <strong>${lastReceipt.grand_total.toFixed(2)}</strong> via {lastReceipt.payment_method.toUpperCase()}</div>
                {lastReceipt.change_due > 0 && <div>Change Returned: ${lastReceipt.change_due.toFixed(2)}</div>}
              </div>
            )}
          </aside>
        </div>
      </div>
    </section>
  )
}
