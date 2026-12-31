import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { fetchUserCart, saveUserCart, trackClickstream } from '../api/client'
import { useAuth } from './AuthContext'

const CartContext = createContext(null)

export function CartProvider({ children }) {
  const { token, user } = useAuth()
  const [items, setItems] = useState(() => {
    try {
      const saved = localStorage.getItem('freshmart_cart')
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })
  const [drawerOpen, setDrawerOpen] = useState(false)
  const syncingFromServer = useRef(false)

  // Hydrate & merge user's MongoDB cart whenever they sign in
  useEffect(() => {
    if (!token || !user) return
    let active = true
    syncingFromServer.current = true
    fetchUserCart(token)
      .then((data) => {
        if (!active) return
        const serverItems = data.items || []
        setItems((localItems) => {
          const merged = new Map()
          for (const entry of serverItems) {
            merged.set(entry.sku, entry)
          }
          for (const entry of localItems) {
            if (merged.has(entry.sku)) {
              const prev = merged.get(entry.sku)
              merged.set(entry.sku, {
                ...prev,
                quantity: Math.max(prev.quantity, entry.quantity),
              })
            } else {
              merged.set(entry.sku, entry)
            }
          }
          const result = Array.from(merged.values())
          saveUserCart(result, token)
          return result
        })
      })
      .catch(() => {})
      .finally(() => {
        syncingFromServer.current = false
      })
    return () => {
      active = false
    }
  }, [token, user])

  // Persist to localStorage and MongoDB when logged in
  useEffect(() => {
    localStorage.setItem('freshmart_cart', JSON.stringify(items))
    if (token && !syncingFromServer.current) {
      saveUserCart(items, token)
    }
  }, [items, token])

  const addToCart = (product, qty = 1) => {
    const maxAvail = product.inventory?.available_stock ?? 99
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.sku === product.sku)
      if (idx >= 0) {
        const next = [...prev]
        const newQty = Math.min(maxAvail, next[idx].quantity + qty)
        next[idx] = { ...next[idx], quantity: newQty, product }
        return next
      }
      return [...prev, { sku: product.sku, quantity: Math.min(maxAvail, qty), product }]
    })
    trackClickstream({
      sku: product.sku,
      eventType: 'add_to_cart',
      metadata: { quantity: qty, price: product.pricing.effective_price, name: product.name },
    })
  }

  const updateQuantity = (sku, delta) => {
    setItems((prev) => {
      const target = prev.find((i) => i.sku === sku)
      if (!target) return prev
      const nextQty = target.quantity + delta
      if (delta < 0) {
        trackClickstream({ sku, eventType: 'remove_from_cart', metadata: { delta } })
      } else {
        trackClickstream({ sku, eventType: 'add_to_cart', metadata: { delta } })
      }
      if (nextQty <= 0) {
        return prev.filter((i) => i.sku !== sku)
      }
      const maxAvail = target.product.inventory?.available_stock ?? 99
      return prev.map((i) => (i.sku === sku ? { ...i, quantity: Math.min(maxAvail, nextQty) } : i))
    })
  }

  const removeFromCart = (sku) => {
    setItems((prev) => prev.filter((i) => i.sku !== sku))
    trackClickstream({ sku, eventType: 'remove_from_cart', metadata: { removed_all: true } })
  }

  const clearCart = () => setItems([])

  const totals = useMemo(() => {
    let itemCount = 0
    let subtotal = 0
    let savings = 0
    let tax = 0
    for (const entry of items) {
      const p = entry.product.pricing
      const eff = p.effective_price
      const lineSub = eff * entry.quantity
      itemCount += entry.quantity
      subtotal += lineSub
      savings += Math.max(0, (p.mrp - eff) * entry.quantity)
      tax += lineSub * ((p.tax_rate_pct || 0) / 100)
    }
    const deliveryFee = subtotal === 0 || subtotal >= 49 ? 0 : 4.99
    const grandTotal = subtotal + tax + deliveryFee
    return {
      itemCount,
      subtotal: +subtotal.toFixed(2),
      savings: +savings.toFixed(2),
      tax: +tax.toFixed(2),
      deliveryFee,
      grandTotal: +grandTotal.toFixed(2),
      freeDeliveryRemaining: Math.max(0, +(49 - subtotal).toFixed(2)),
    }
  }, [items])

  return (
    <CartContext.Provider
      value={{
        items,
        totals,
        drawerOpen,
        setDrawerOpen,
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  )
}

export function useCart() {
  return useContext(CartContext)
}
