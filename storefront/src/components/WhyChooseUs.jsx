import React from 'react'
import { Award, BadgeDollarSign, RotateCcw, ShieldCheck, Zap } from 'lucide-react'

const FEATURES = [
  {
    icon: Award,
    title: 'Best Quality',
    desc: 'We deliver only the freshest and finest quality groceries.',
  },
  {
    icon: BadgeDollarSign,
    title: 'Affordable Prices',
    desc: 'Dynamic SmartRetail markdowns on your favorite daily items.',
  },
  {
    icon: Zap,
    title: 'Fast Delivery',
    desc: 'Lightning-fast 30-minute doorstep delivery from local stores.',
  },
  {
    icon: ShieldCheck,
    title: '100% Secure',
    desc: 'Your payments and account data are protected end-to-end.',
  },
  {
    icon: RotateCcw,
    title: 'Easy Returns',
    desc: 'Not satisfied? Enjoy hassle-free returns within 7 days.',
  },
]

export default function WhyChooseUs() {
  return (
    <section id="why-section" className="section-block" style={{ paddingTop: 12 }}>
      <div className="container">
        <div className="section-header-center">
          <h2 className="section-title">Why Choose FreshMart?</h2>
        </div>
        <div className="why-grid">
          {FEATURES.map(({ icon: Icon, title, desc }) => (
            <div key={title} className="why-card">
              <div className="why-icon">
                <Icon size={20} />
              </div>
              <div>
                <div className="why-title">{title}</div>
                <div className="why-desc">{desc}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
