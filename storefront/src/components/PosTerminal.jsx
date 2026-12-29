import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Barcode,
  CheckCircle2,
  CreditCard,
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
  lookupPosItem,
  posLoyaltyCheckin,
  submitPosBill,
} from '../api/client'

export default function PosTerminal({ onBillComplete }) {
  const [products, setProducts] = useState([])
  const [bills, setBills] = useState([])
  const [loading, setLoading] = useState(true)

  const [branchId, setBranchId] = useState('BRANCH_01')
  const [terminalId, setTerminalId] = useState('POS_01')
  const [cashierName, setCashierName] = useState('Cashier 01')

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

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [pRes, bRes] = await Promise.all([fetchProducts({}), fetchPosBills(10)])
      setProducts(pRes.products || [])
      setBills(bRes.bills || [])
    } catch {
      setErrorMsg('Unable to reach SmartRetail API on port 8000.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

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
    try {
      const product = await lookupPosItem(scanInput.trim())
      addItemToBill(product)
      setStatusMsg(`Scanned: ${product.name} (${product.sku})`)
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
      const res = await posLoyaltyCheckin({
        loyalty_id: loyaltyId.trim(),
        branch_id: branchId,
        terminal_id: terminalId,
      })
      setCheckedInLoyalty(res.loyalty_id)
      setStatusMsg(`Loyalty member ${res.loyalty_id} checked in & streamed to telemetry.`)
    } catch (err) {
      setErrorMsg(err.message)
    }
  }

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

  const handleCompleteBill = async () => {
    if (billItems.length === 0) return
    setSubmitting(true)
    setErrorMsg('')
    try {
      const res = await submitPosBill({
        branch_id: branchId,
        terminal_id: terminalId,
        cashier_name: cashierName,
        loyalty_id: checkedInLoyalty || null,
        payment_method: paymentMethod,
        amount_tendered:
          paymentMethod === 'cash' && amountTendered ? parseFloat(amountTendered) : totals.grandTotal,
        items: billItems.map((i) => ({ sku: i.sku, quantity: i.quantity })),
      })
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
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.barcode.includes(q) ||
      p.category.toLowerCase().includes(q)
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
                Offline Store Checkout &bull; Deducts physical shelf stock in MongoDB &amp; streams
                POS telemetry to SmartRetail
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              className="sort-select"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
            >
              <option value="BRANCH_01">Branch 01 — Freshville Main</option>
              <option value="BRANCH_02">Branch 02 — Downtown Market</option>
              <option value="BRANCH_03">Branch 03 — Westside Express</option>
            </select>
            <select
              className="sort-select"
              value={terminalId}
              onChange={(e) => setTerminalId(e.target.value)}
            >
              <option value="POS_01">Counter #1</option>
              <option value="POS_02">Counter #2</option>
              <option value="POS_03">Self-Checkout #3</option>
            </select>
            <input
              className="sort-select"
              style={{ width: 125 }}
              value={cashierName}
              onChange={(e) => setCashierName(e.target.value)}
              placeholder="Cashier"
            />
            <button type="button" className="btn-outline" style={{ padding: '7px 12px' }} onClick={loadData}>
              <RefreshCw size={14} /> Refresh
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
          {/* Left Column: Barcode Scanner + Loyalty + Quick-Tap Shelf Catalog */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="pos-tools-grid">
              <form className="pos-card" onSubmit={handleBarcodeScan}>
                <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Barcode size={15} color="var(--green-700)" /> Scan Barcode or Enter SKU
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="form-control"
                    value={scanInput}
                    onChange={(e) => setScanInput(e.target.value)}
                    placeholder="e.g. 8901234567890 or SKU_001"
                  />
                  <button type="submit" className="btn-primary" style={{ padding: '9px 16px' }}>
                    SCAN
                  </button>
                </div>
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

            {/* Recent POS Bills History */}
            <div className="pos-card">
              <h3 style={{ fontSize: 14, fontWeight: 800, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Receipt size={16} color="var(--green-700)" /> Recent Supermarket Receipts ({bills.length})
              </h3>
              {bills.length === 0 ? (
                <p style={{ fontSize: 12.5, color: 'var(--ink-500)' }}>
                  No POS bills recorded yet. Scan or tap items to ring up your first customer.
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
                        <strong>{b.bill_id}</strong> &bull; {b.branch_id} ({b.terminal_id})
                        {b.loyalty_id ? ` • Loyalty: ${b.loyalty_id}` : ''}
                      </div>
                      <div style={{ fontWeight: 800, color: 'var(--green-800)' }}>
                        ${b.grand_total.toFixed(2)} ({b.items.length} items)
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Live Register / Bill Receipt */}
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
                    onClick={() => window.print()}
                    style={{ border: 'none', background: 'none', color: 'var(--green-800)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <Printer size={13} /> Print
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
