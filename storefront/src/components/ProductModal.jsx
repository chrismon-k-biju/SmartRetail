import React, { useEffect, useRef, useState } from 'react'
import { MapPin, Package, ShoppingCart, Star, X } from 'lucide-react'
import { trackClickstream } from '../api/client'
import { useCart } from '../context/CartContext'

export default function ProductModal({ product, onClose, onAddedToast }) {
  const { addToCart } = useCart()
  const [qty, setQty] = useState(1)
  const openedAt = useRef(Date.now())

  useEffect(() => {
    if (!product) return
    openedAt.current = Date.now()
    trackClickstream({
      sku: product.sku,
      eventType: 'page_view',
      metadata: { category: product.category, name: product.name },
    })

    return () => {
      const dwellSec = Math.max(1, Math.round((Date.now() - openedAt.current) / 1000))
      trackClickstream({
        sku: product.sku,
        eventType: 'page_view',
        dwellTimeSeconds: dwellSec,
        metadata: { action: 'product_modal_close' },
      })
    }
  }, [product])

  if (!product) return null

  const { pricing, inventory, online_metadata: meta } = product
  const hasDiscount = pricing.active_markdown_pct > 0

  const handleAdd = () => {
    addToCart(product, qty)
    onAddedToast(`Added ${qty} × "${product.name}" to cart`)
    onClose()
  }

  return (
    <div className="overlay-backdrop center" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <span className="product-brand">
            {product.category} &bull; {product.sub_category}
          </span>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 24 }}>
          <div
            style={{
              background: 'var(--surface)',
              borderRadius: 14,
              padding: 18,
              display: 'grid',
              placeItems: 'center',
              position: 'relative',
            }}
          >
            {hasDiscount && (
              <span className="discount-tag">{Math.round(pricing.active_markdown_pct)}% OFF</span>
            )}
            <img
              src={meta.local_image}
              alt={product.name}
              style={{ maxHeight: 240, objectFit: 'contain' }}
              onError={(e) => {
                e.currentTarget.src = '/assets/hero-basket.jpg'
              }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 12, color: 'var(--ink-500)', fontWeight: 600 }}>
              {product.brand} &bull; SKU: {product.sku}
            </div>
            <h2 style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.2 }}>{product.name}</h2>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 13 }}>
              <span className="rating-chip">
                <Star size={14} /> {meta.ratings_avg.toFixed(1)} ({meta.reviews_count} reviews)
              </span>
              <span style={{ color: 'var(--ink-500)' }}>{product.unit}</span>
            </div>

            <p style={{ fontSize: 13.5, color: 'var(--ink-700)', margin: '4px 0' }}>
              {product.description}
            </p>

            <div className="price-row" style={{ margin: '6px 0' }}>
              <span className="price-current" style={{ fontSize: 26 }}>
                ${pricing.effective_price.toFixed(2)}
              </span>
              {hasDiscount && (
                <span className="price-mrp" style={{ fontSize: 15 }}>
                  ${pricing.mrp.toFixed(2)}
                </span>
              )}
              {pricing.tax_rate_pct > 0 && (
                <span style={{ fontSize: 11.5, color: 'var(--ink-500)' }}>
                  +{pricing.tax_rate_pct}% tax
                </span>
              )}
            </div>

            <div
              style={{
                background: 'var(--green-50)',
                borderRadius: 10,
                padding: '10px 12px',
                fontSize: 12.5,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Package size={14} color="var(--green-700)" />
                <span>
                  Online Stock: <strong>{inventory.available_stock}</strong> units (Store shelf:{' '}
                  {inventory.shelf_stock})
                </span>
              </div>
              {inventory.shelf_location && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <MapPin size={14} color="var(--green-700)" />
                  <span>In-Store Location: {inventory.shelf_location}</span>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  style={{ border: 'none', background: 'var(--surface)', padding: '8px 12px', fontWeight: 700 }}
                >
                  -
                </button>
                <span style={{ padding: '0 14px', fontWeight: 700, fontSize: 14 }}>{qty}</span>
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.min(inventory.available_stock || 1, q + 1))}
                  style={{ border: 'none', background: 'var(--surface)', padding: '8px 12px', fontWeight: 700 }}
                >
                  +
                </button>
              </div>

              <button
                type="button"
                className="btn-primary"
                style={{ flex: 1, justifyContent: 'center' }}
                disabled={!inventory.in_stock}
                onClick={handleAdd}
              >
                <ShoppingCart size={16} />
                Add to Cart &bull; ${(pricing.effective_price * qty).toFixed(2)}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
