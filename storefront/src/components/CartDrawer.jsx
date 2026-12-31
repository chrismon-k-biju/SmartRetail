import React, { useState } from 'react'
import { CheckCircle2, Minus, Plus, ShoppingBag, Trash2, Truck, X } from 'lucide-react'
import { submitOrder } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'

export default function CartDrawer({ onOrderSuccess }) {
  const { items, totals, drawerOpen, setDrawerOpen, updateQuantity, removeFromCart, clearCart } =
    useCart()
  const { user, token } = useAuth()

  const [step, setStep] = useState('cart') // 'cart' | 'checkout' | 'done'
  const [name, setName] = useState(user?.name || '')
  const [email, setEmail] = useState(user?.email || '')
  const [address, setAddress] = useState('123 Green Street, Freshville, CA 90210')
  const [paymentMethod, setPaymentMethod] = useState('card')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [confirmedOrder, setConfirmedOrder] = useState(null)

  if (!drawerOpen) return null

  const closeDrawer = () => {
    setDrawerOpen(false)
    if (step === 'done') {
      setStep('cart')
      setConfirmedOrder(null)
    }
  }

  const startCheckout = () => {
    setName((prev) => prev || user?.name || '')
    setEmail((prev) => prev || user?.email || '')
    setError('')
    setStep('checkout')
  }

  const handlePlaceOrder = async (e) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const res = await submitOrder(
        {
          customer_name: name.trim(),
          customer_email: email.trim(),
          delivery_address: address.trim(),
          payment_method: paymentMethod,
          items: items.map((i) => ({ sku: i.sku, quantity: i.quantity })),
        },
        token
      )
      setConfirmedOrder(res.order)
      clearCart()
      setStep('done')
      onOrderSuccess(res.order)
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const freePct = Math.min(100, (totals.subtotal / 49) * 100)

  return (
    <div className="overlay-backdrop" onClick={closeDrawer}>
      <aside className="cart-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShoppingBag size={20} color="var(--green-700)" />
            <h3 style={{ fontSize: 17, fontWeight: 800 }}>
              {step === 'cart'
                ? `Your Cart (${totals.itemCount})`
                : step === 'checkout'
                  ? 'Express Checkout'
                  : 'Order Confirmed'}
            </h3>
          </div>
          <button type="button" className="icon-close-btn" onClick={closeDrawer} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          {step === 'cart' && (
            <>
              {items.length > 0 && (
                <div
                  style={{
                    background: 'var(--green-50)',
                    border: '1px solid #cce3c8',
                    borderRadius: 10,
                    padding: '10px 12px',
                    marginBottom: 14,
                    fontSize: 12.5,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                    <Truck size={15} color="var(--green-700)" />
                    {totals.freeDeliveryRemaining > 0 ? (
                      <span>
                        Add <strong>${totals.freeDeliveryRemaining.toFixed(2)}</strong> more for{' '}
                        <strong>FREE Delivery</strong>
                      </span>
                    ) : (
                      <span style={{ color: 'var(--green-800)', fontWeight: 700 }}>
                        You unlocked FREE Delivery!
                      </span>
                    )}
                  </div>
                  <div style={{ height: 6, background: '#dcecd9', borderRadius: 999, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${freePct}%`,
                        height: '100%',
                        background: 'var(--green-700)',
                        transition: 'width 0.25s',
                      }}
                    />
                  </div>
                </div>
              )}

              {items.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '56px 16px', color: 'var(--ink-500)' }}>
                  <ShoppingBag size={40} style={{ margin: '0 auto 12px', opacity: 0.35 }} />
                  <p style={{ fontWeight: 700, color: 'var(--ink-900)', marginBottom: 6 }}>
                    Your FreshMart cart is empty
                  </p>
                  <p style={{ fontSize: 13 }}>Add fresh groceries to start your order.</p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {items.map(({ sku, quantity, product }) => (
                    <div
                      key={sku}
                      style={{
                        display: 'flex',
                        gap: 12,
                        padding: 12,
                        border: '1px solid var(--border)',
                        borderRadius: 12,
                        alignItems: 'center',
                      }}
                    >
                      <img
                        src={product.online_metadata.local_image}
                        alt={product.name}
                        style={{ width: 58, height: 58, objectFit: 'contain', borderRadius: 8 }}
                        onError={(e) => {
                          e.currentTarget.src = '/assets/hero-basket.jpg'
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 700 }}>{product.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--ink-500)' }}>
                          ${product.pricing.effective_price.toFixed(2)} &bull; {product.unit}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                          <button
                            type="button"
                            onClick={() => updateQuantity(sku, -1)}
                            style={{
                              width: 26,
                              height: 26,
                              borderRadius: 6,
                              border: '1px solid var(--border)',
                              background: '#fff',
                              display: 'grid',
                              placeItems: 'center',
                            }}
                          >
                            <Minus size={13} />
                          </button>
                          <span style={{ fontWeight: 700, fontSize: 13 }}>{quantity}</span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(sku, 1)}
                            style={{
                              width: 26,
                              height: 26,
                              borderRadius: 6,
                              border: '1px solid var(--border)',
                              background: '#fff',
                              display: 'grid',
                              placeItems: 'center',
                            }}
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontWeight: 800, fontSize: 14 }}>
                          ${(product.pricing.effective_price * quantity).toFixed(2)}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFromCart(sku)}
                          style={{
                            border: 'none',
                            background: 'none',
                            color: 'var(--ink-400)',
                            marginTop: 8,
                          }}
                          aria-label="Remove"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {step === 'checkout' && (
            <form id="checkout-form" onSubmit={handlePlaceOrder}>
              {error && (
                <div
                  style={{
                    background: '#fef2f2',
                    color: '#991b1b',
                    padding: '10px 12px',
                    borderRadius: 8,
                    fontSize: 12.5,
                    marginBottom: 12,
                  }}
                >
                  {error}
                </div>
              )}
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input
                  className="form-control"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Morgan"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Email Address</label>
                <input
                  type="email"
                  className="form-control"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alex@example.com"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Delivery Address</label>
                <textarea
                  className="form-control"
                  rows={3}
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Payment Method</label>
                <select
                  className="form-control"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                >
                  <option value="card">Credit / Debit Card (Simulated)</option>
                  <option value="upi">UPI / Digital Wallet</option>
                  <option value="cod">Cash on Delivery</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => setStep('cart')}
                style={{
                  border: 'none',
                  background: 'none',
                  color: 'var(--green-700)',
                  fontWeight: 600,
                  fontSize: 13,
                  marginTop: 4,
                }}
              >
                &larr; Back to Cart
              </button>
            </form>
          )}

          {step === 'done' && confirmedOrder && (
            <div style={{ textAlign: 'center', padding: '24px 8px' }}>
              <CheckCircle2 size={54} color="var(--green-700)" style={{ margin: '0 auto 12px' }} />
              <h3 style={{ fontSize: 20, fontWeight: 800, marginBottom: 6 }}>
                Thank you, {confirmedOrder.customer_name}!
              </h3>
              <p style={{ fontSize: 13.5, color: 'var(--ink-500)', marginBottom: 16 }}>
                Your order has been saved to MongoDB and inventory has been reserved in real time.
              </p>
              <div
                style={{
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 14,
                  textAlign: 'left',
                  fontSize: 13,
                }}
              >
                <div>
                  Order ID: <strong>{confirmedOrder.order_id}</strong>
                </div>
                <div>
                  Items: <strong>{confirmedOrder.items.length}</strong>
                </div>
                <div>
                  Total Paid: <strong>${confirmedOrder.grand_total.toFixed(2)}</strong>
                </div>
                <div>
                  Status: <strong style={{ color: 'var(--green-700)' }}>{confirmedOrder.status}</strong>
                </div>
              </div>
            </div>
          )}
        </div>

        {items.length > 0 && step !== 'done' && (
          <div className="drawer-footer">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 13, marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--ink-500)' }}>Subtotal</span>
                <strong>${totals.subtotal.toFixed(2)}</strong>
              </div>
              {totals.savings > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--green-700)' }}>
                  <span>Markdown Savings</span>
                  <strong>-${totals.savings.toFixed(2)}</strong>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--ink-500)' }}>Estimated Tax</span>
                <span>${totals.tax.toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--ink-500)' }}>Delivery</span>
                <span>{totals.deliveryFee === 0 ? 'FREE' : `$${totals.deliveryFee.toFixed(2)}`}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 16,
                  fontWeight: 800,
                  paddingTop: 8,
                  borderTop: '1px solid var(--border)',
                }}
              >
                <span>Total</span>
                <span>${totals.grandTotal.toFixed(2)}</span>
              </div>
            </div>

            {step === 'cart' ? (
              <button
                type="button"
                className="btn-primary"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={startCheckout}
              >
                PROCEED TO CHECKOUT
              </button>
            ) : (
              <button
                type="submit"
                form="checkout-form"
                className="btn-primary"
                style={{ width: '100%', justifyContent: 'center' }}
                disabled={submitting}
              >
                {submitting ? 'PLACING ORDER...' : `PLACE ORDER ($${totals.grandTotal.toFixed(2)})`}
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  )
}
