import React from 'react'
import { BarChart3, Clock, MapPin, Phone, ShoppingBag, Store, Truck } from 'lucide-react'

export default function TopBar({ activeMode, onSwitchMode }) {
  return (
    <div className="topbar">
      <div className="container topbar-inner">
        <div className="topbar-group">
          <span className="topbar-item">
            <MapPin size={13} />
            123 Green Street, Freshville, CA 90210
          </span>
          <span className="topbar-item">
            <Truck size={13} />
            Free Delivery on orders over $49
          </span>
        </div>
        <div className="topbar-group">
          <span className="topbar-item">
            <Phone size={13} />
            (123) 456-7890
          </span>
          <span className="topbar-item">
            <Clock size={13} />
            Mon - Sun: 8:00 AM - 10:00 PM
          </span>
          <div className="mode-switcher">
            <button
              type="button"
              className={`mode-pill ${activeMode === 'store' ? 'active' : ''}`}
              onClick={() => onSwitchMode('store')}
            >
              <ShoppingBag size={12} /> Online Store
            </button>
            <button
              type="button"
              className={`mode-pill ${activeMode === 'pos' ? 'active' : ''}`}
              onClick={() => onSwitchMode('pos')}
            >
              <Store size={12} /> POS Billing
            </button>
            <a
              href="http://localhost:8501"
              target="_blank"
              rel="noreferrer"
              className="mode-pill"
              title="Open Live SmartRetail Analytics Dashboard"
            >
              <BarChart3 size={12} /> Live Dashboard
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
