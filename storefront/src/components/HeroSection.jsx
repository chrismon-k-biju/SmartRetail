import React from 'react'
import { ArrowRight, Leaf, RotateCcw, ShieldCheck, Truck } from 'lucide-react'

export default function HeroSection({ onShopNow, onExploreDeals }) {
  return (
    <section className="hero-section">
      <div className="container hero-grid">
        <div>
          <div className="hero-eyebrow">FRESHNESS YOU CAN TRUST</div>
          <h1 className="hero-title">
            Fresh Groceries,
            <span>Better Living</span>
          </h1>
          <p className="hero-subtitle">
            Get the freshest fruits, vegetables, dairy, and daily essentials delivered straight from
            our SmartRetail shelves to your doorstep.
          </p>

          <div className="hero-ctas">
            <button type="button" className="btn-primary" onClick={onShopNow}>
              SHOP NOW <ArrowRight size={16} />
            </button>
            <button type="button" className="btn-outline" onClick={onExploreDeals}>
              EXPLORE DEALS
            </button>
          </div>

          <div className="hero-trust-row">
            <div className="hero-trust-item">
              <div className="hero-trust-icon">
                <Leaf size={16} />
              </div>
              <div>
                <div className="hero-trust-title">Farm Fresh</div>
                <div className="hero-trust-sub">Quality Produce</div>
              </div>
            </div>
            <div className="hero-trust-item">
              <div className="hero-trust-icon">
                <Truck size={16} />
              </div>
              <div>
                <div className="hero-trust-title">Free Delivery</div>
                <div className="hero-trust-sub">Orders over $49</div>
              </div>
            </div>
            <div className="hero-trust-item">
              <div className="hero-trust-icon">
                <ShieldCheck size={16} />
              </div>
              <div>
                <div className="hero-trust-title">Secure Payment</div>
                <div className="hero-trust-sub">100% Protected</div>
              </div>
            </div>
            <div className="hero-trust-item">
              <div className="hero-trust-icon">
                <RotateCcw size={16} />
              </div>
              <div>
                <div className="hero-trust-title">Easy Returns</div>
                <div className="hero-trust-sub">7 Days Return</div>
              </div>
            </div>
          </div>
        </div>

        <div className="hero-visual">
          <div className="hero-discount-badge">
            <small>UP TO</small>
            <strong>30%</strong>
            <small>OFF</small>
          </div>
          <div className="hero-image-card">
            <img src="/assets/hero-basket.jpg" alt="FreshMart overflowing grocery basket" />
          </div>
        </div>
      </div>
    </section>
  )
}
