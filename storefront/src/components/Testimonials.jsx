import React, { useState } from 'react'
import { ChevronLeft, ChevronRight, Star } from 'lucide-react'
import { subscribeNewsletter } from '../api/client'

const REVIEWS = [
  {
    quote:
      'FreshMart has made grocery shopping so easy and convenient. The quality is always top-notch and delivery is super fast!',
    author: 'Sarah J.',
  },
  {
    quote:
      'Love the live markdown deals on bakery and fresh produce. Everything arrives chilled and right on schedule.',
    author: 'Daniel K.',
  },
  {
    quote:
      'Best omnichannel store experience — I can check live aisle stock online and get essentials in 30 minutes.',
    author: 'Priya M.',
  },
]

export default function Testimonials() {
  const [idx, setIdx] = useState(0)
  const [email, setEmail] = useState('')
  const [subMsg, setSubMsg] = useState('')

  const handleSubscribe = async (e) => {
    e.preventDefault()
    if (!email.trim()) return
    try {
      await subscribeNewsletter(email.trim())
      setSubMsg('Subscribed! Exclusive FreshMart offers are on the way.')
      setEmail('')
    } catch {
      setSubMsg('Could not subscribe right now. Please try again.')
    }
  }

  return (
    <section className="section-block" style={{ paddingTop: 8 }}>
      <div className="container social-grid">
        <div className="social-card">
          <div>
            <div className="social-card-title">What Our Customers Say</div>
            <div style={{ display: 'flex', gap: 3, marginBottom: 10 }}>
              {[...Array(5)].map((_, i) => (
                <Star key={i} size={14} fill="var(--amber-500)" color="var(--amber-500)" />
              ))}
            </div>
            <p className="testimonial-quote">&ldquo;{REVIEWS[idx].quote}&rdquo;</p>
          </div>
          <div className="testimonial-footer">
            <strong style={{ fontSize: 13 }}>— {REVIEWS[idx].author}</strong>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="icon-close-btn"
                onClick={() => setIdx((idx - 1 + REVIEWS.length) % REVIEWS.length)}
                aria-label="Previous review"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                className="icon-close-btn"
                onClick={() => setIdx((idx + 1) % REVIEWS.length)}
                aria-label="Next review"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>

        <div className="social-card" style={{ justifyContent: 'center', gap: 14 }}>
          <div className="social-card-title" style={{ marginBottom: 0 }}>
            Trusted by 50,000+ Happy Customers
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div className="avatar-stack">
              <span className="avatar-dot" style={{ background: '#1e5e24' }}>SJ</span>
              <span className="avatar-dot" style={{ background: '#2b7a2b' }}>DK</span>
              <span className="avatar-dot" style={{ background: '#388e3c' }}>PM</span>
              <span className="avatar-dot" style={{ background: '#f59e0b', color: '#111' }}>+</span>
            </div>
            <div>
              <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.1 }}>50K+</div>
              <div style={{ fontSize: 12, color: 'var(--ink-500)' }}>Happy Customers</div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
            {[...Array(5)].map((_, i) => (
              <Star key={i} size={14} fill="var(--amber-500)" color="var(--amber-500)" />
            ))}
            <strong>4.9 / 5</strong>
            <span style={{ color: 'var(--ink-500)' }}>Average Rating</span>
          </div>
        </div>

        <div className="social-card">
          <div>
            <div className="social-card-title">Get Exclusive Offers</div>
            <p style={{ fontSize: 13, color: 'var(--ink-500)' }}>
              Subscribe to get the latest flash deals, fresh arrivals, and weekly savings updates.
            </p>
            <form className="newsletter-form" onSubmit={handleSubscribe}>
              <input
                type="email"
                required
                className="newsletter-input"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <button type="submit" className="btn-primary" style={{ padding: '10px 16px' }}>
                SUBSCRIBE
              </button>
            </form>
            {subMsg && (
              <p style={{ fontSize: 12, color: 'var(--green-700)', fontWeight: 600, marginTop: 8 }}>
                {subMsg}
              </p>
            )}
          </div>
          <p style={{ fontSize: 11, color: 'var(--ink-400)', marginTop: 10 }}>
            We respect your privacy. Unsubscribe anytime.
          </p>
        </div>
      </div>
    </section>
  )
}
