import React from 'react'

export default function PromoBanners({ onShopDeals, onOrderNow }) {
  return (
    <section className="section-block" style={{ paddingTop: 14, paddingBottom: 16 }}>
      <div className="container promo-grid">
        <div className="promo-card-dark">
          <img
            src="/assets/banner-weekend.jpg"
            alt="Weekend Super Saver fresh produce"
            className="promo-bg-img"
          />
          <div className="promo-overlay" />
          <div className="promo-content">
            <div className="promo-kicker">LIMITED TIME OFFER</div>
            <h3 className="promo-title">
              Weekend
              <br />
              Super Saver
            </h3>
            <p className="promo-desc">
              Enjoy dynamic markdown savings on selected fresh groceries and essentials. Live prices
              powered by SmartRetail optimization.
            </p>
            <button type="button" className="btn-primary" onClick={onShopDeals}>
              SHOP NOW
            </button>
          </div>
          <div className="promo-circle-badge">
            <small>UP TO</small>
            <strong>30%</strong>
            <small>OFF</small>
          </div>
        </div>

        <div className="promo-card-light">
          <div className="promo-light-top">
            <h3 className="promo-light-title">
              Get Delivery in
              <br />
              <span>30 Minutes!</span>
            </h3>
            <p className="promo-light-sub">
              Fast, chilled delivery right from our nearest hyperlocal store to your doorstep.
            </p>
            <button type="button" className="btn-primary" onClick={onOrderNow}>
              ORDER NOW
            </button>
          </div>
          <img
            src="/assets/banner-delivery.jpg"
            alt="30 minute grocery delivery scooter"
            className="promo-delivery-art"
          />
        </div>
      </div>
    </section>
  )
}
