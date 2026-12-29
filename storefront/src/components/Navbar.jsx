import React, { useState } from 'react'
import { ChevronDown, LayoutGrid, Zap } from 'lucide-react'

export default function Navbar({
  categories,
  selectedCategory,
  dealsOnly,
  onSelectCategory,
  onToggleDeals,
  onResetHome,
}) {
  const [menuOpen, setMenuOpen] = useState(false)

  const scrollTo = (id) => {
    const el = document.getElementById(id)
    if (el) el.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <nav className="navbar">
      <div className="container navbar-inner">
        <div className="cat-dropdown-wrap">
          <button
            type="button"
            className="cat-dropdown-btn"
            onClick={() => setMenuOpen((o) => !o)}
          >
            <LayoutGrid size={16} />
            Shop by Categories
            <ChevronDown size={15} />
          </button>

          {menuOpen && (
            <div className="cat-dropdown-menu">
              <button
                type="button"
                className={`cat-dropdown-item ${selectedCategory === 'All Categories' ? 'active' : ''}`}
                onClick={() => {
                  onSelectCategory('All Categories')
                  setMenuOpen(false)
                  scrollTo('catalog-section')
                }}
              >
                <span>All Categories</span>
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.name}
                  type="button"
                  className={`cat-dropdown-item ${selectedCategory === cat.name ? 'active' : ''}`}
                  onClick={() => {
                    onSelectCategory(cat.name)
                    setMenuOpen(false)
                    scrollTo('catalog-section')
                  }}
                >
                  <span>{cat.name}</span>
                  <span style={{ fontSize: 11, opacity: 0.7 }}>{cat.count}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <ul className="nav-links">
          <li>
            <button
              type="button"
              className={`nav-link-btn ${selectedCategory === 'All Categories' && !dealsOnly ? 'active' : ''}`}
              onClick={onResetHome}
            >
              Home
            </button>
          </li>
          <li>
            <button
              type="button"
              className="nav-link-btn"
              onClick={() => scrollTo('categories-section')}
            >
              Categories
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`nav-link-btn ${dealsOnly ? 'active' : ''}`}
              onClick={() => {
                onToggleDeals(true)
                scrollTo('catalog-section')
              }}
            >
              Deals
            </button>
          </li>
          <li>
            <button
              type="button"
              className="nav-link-btn"
              onClick={() => scrollTo('catalog-section')}
            >
              New Arrivals
            </button>
          </li>
          <li>
            <button
              type="button"
              className="nav-link-btn"
              onClick={() => scrollTo('why-section')}
            >
              About Us
            </button>
          </li>
          <li>
            <button
              type="button"
              className="nav-link-btn"
              onClick={() => scrollTo('footer-section')}
            >
              Contact Us
            </button>
          </li>
        </ul>

        <button
          type="button"
          className={`flash-deals-btn ${dealsOnly ? 'active' : ''}`}
          onClick={() => {
            onToggleDeals(!dealsOnly)
            scrollTo('catalog-section')
          }}
        >
          <Zap size={14} />
          FLASH DEALS
        </button>
      </div>
    </nav>
  )
}
