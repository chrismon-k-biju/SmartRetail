import React from 'react'

export default function CategoryStrip({ categories, selectedCategory, onSelectCategory }) {
  return (
    <section id="categories-section" className="section-block" style={{ paddingBottom: 16 }}>
      <div className="container">
        <div className="category-strip-card">
          <div className="section-header-center">
            <h2 className="section-title">Shop by Category</h2>
            <p className="section-subtitle">
              Live categories synced directly from SmartRetail MongoDB inventory
            </p>
          </div>

          <div className="category-grid">
            <button
              type="button"
              className={`category-tile ${selectedCategory === 'All Categories' ? 'active' : ''}`}
              onClick={() => onSelectCategory('All Categories')}
            >
              <div className="category-thumb">
                <img src="/assets/hero-basket.jpg" alt="All Categories" />
              </div>
              <span className="category-name">All Products</span>
              <span className="category-count">Full Catalog</span>
            </button>

            {categories.map((cat) => (
              <button
                key={cat.name}
                type="button"
                className={`category-tile ${selectedCategory === cat.name ? 'active' : ''}`}
                onClick={() => onSelectCategory(cat.name)}
              >
                <div className="category-thumb">
                  <img
                    src={cat.image}
                    alt={cat.name}
                    onError={(e) => {
                      e.currentTarget.src = '/assets/hero-basket.jpg'
                    }}
                  />
                </div>
                <span className="category-name">{cat.name}</span>
                <span className="category-count">
                  {cat.count} {cat.count === 1 ? 'item' : 'items'}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
