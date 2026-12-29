import React from 'react'
import { Leaf, Mail, MapPin, Phone } from 'lucide-react'

export default function Footer({ categories, onSelectCategory, onOpenAuth }) {
  return (
    <footer id="footer-section" className="footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <div className="brand-icon" style={{ width: 36, height: 36 }}>
                <Leaf size={18} />
              </div>
              <div>
                <div style={{ fontSize: 19, fontWeight: 800, color: '#fff', lineHeight: 1.1 }}>
                  FreshMart
                </div>
                <div style={{ fontSize: 11, color: '#a5cca1' }}>Fresh. Quality. Everyday.</div>
              </div>
            </div>
            <p style={{ fontSize: 13, lineHeight: 1.6, color: '#c5dcc2' }}>
              Your one-stop omnichannel shop for fresh groceries and household essentials, powered
              by SmartRetail real-time inventory &amp; dynamic pricing.
            </p>
          </div>

          <div>
            <h4>Quick Links</h4>
            <ul>
              <li><a href="#top">Home</a></li>
              <li><a href="#why-section">About Us</a></li>
              <li><a href="#catalog-section">Shop</a></li>
              <li><a href="#categories-section">Categories</a></li>
            </ul>
          </div>

          <div>
            <h4>Customer Service</h4>
            <ul>
              <li><button type="button" onClick={onOpenAuth}>My Account</button></li>
              <li><button type="button" onClick={onOpenAuth}>Order Tracking</button></li>
              <li><a href="#why-section">Returns &amp; Refunds</a></li>
              <li><a href="#why-section">Shipping Policy</a></li>
            </ul>
          </div>

          <div>
            <h4>Categories</h4>
            <ul>
              {categories.slice(0, 6).map((c) => (
                <li key={c.name}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCategory(c.name)
                      document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' })
                    }}
                  >
                    {c.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4>Contact Us</h4>
            <ul style={{ marginBottom: 14 }}>
              <li style={{ display: 'flex', gap: 8, fontSize: 13 }}>
                <MapPin size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                123 Green Street, Freshville, CA 90210
              </li>
              <li style={{ display: 'flex', gap: 8, fontSize: 13 }}>
                <Phone size={15} style={{ flexShrink: 0 }} />
                (123) 456-7890
              </li>
              <li style={{ display: 'flex', gap: 8, fontSize: 13 }}>
                <Mail size={15} style={{ flexShrink: 0 }} />
                support@freshmart.com
              </li>
            </ul>
            <h4>We Accept</h4>
            <div className="payment-badges">
              <span className="payment-pill">VISA</span>
              <span className="payment-pill">Mastercard</span>
              <span className="payment-pill">PayPal</span>
              <span className="payment-pill">Apple Pay</span>
              <span className="payment-pill">G Pay</span>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <span>&copy; {new Date().getFullYear()} FreshMart &times; SmartRetail. All rights reserved.</span>
          <span>Connected live to MongoDB (smartretail_db) &amp; Kafka Clickstream</span>
        </div>
      </div>
    </footer>
  )
}
