import React from 'react'
import { ShoppingCart, Star } from 'lucide-react'
import { useCart } from '../context/CartContext'

export default function ProductGrid({
  products,
  loading,
  error,
  selectedCategory,
  dealsOnly,
  searchQuery,
  sort,
  onSortChange,
  onToggleDeals,
  onClearFilters,
  onInspectProduct,
  onAddedToast,
}) {
  const { addToCart } = useCart()

  const handleAdd = (product) => {
    addToCart(product, 1)
    onAddedToast(`Added "${product.name}" to cart`)
  }

  return (
    <section id="catalog-section" className="section-block">
      <div className="container">
        <div className="section-header-row">
          <div>
            <h2 className="section-title">
              {dealsOnly
                ? 'Deal of the Day & Active Markdowns'
                : selectedCategory === 'All Categories'
                  ? 'Deal of the Day & Fresh Catalog'
                  : selectedCategory}
            </h2>
            <p className="section-subtitle">
              {loading
                ? 'Loading live inventory from MongoDB...'
                : `Showing ${products.length} product${products.length === 1 ? '' : 's'}${
                    searchQuery ? ` matching "${searchQuery}"` : ''
                  }`}
            </p>
          </div>

          <div className="catalog-controls">
            <button
              type="button"
              className={`filter-pill ${!dealsOnly ? 'active' : ''}`}
              onClick={() => onToggleDeals(false)}
            >
              All Items
            </button>
            <button
              type="button"
              className={`filter-pill ${dealsOnly ? 'active' : ''}`}
              onClick={() => onToggleDeals(true)}
            >
              Active Markdowns
            </button>

            <select
              className="sort-select"
              value={sort}
              onChange={(e) => onSortChange(e.target.value)}
              aria-label="Sort products"
            >
              <option value="featured">Sort: Featured</option>
              <option value="discount">Sort: Biggest Discount</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="rating">Top Rated</option>
            </select>
          </div>
        </div>

        {error && (
          <div
            style={{
              padding: 20,
              borderRadius: 12,
              background: '#fef2f2',
              color: '#991b1b',
              border: '1px solid #fecaca',
            }}
          >
            {error}
          </div>
        )}

        {!loading && !error && products.length === 0 && (
          <div
            style={{
              textAlign: 'center',
              padding: '48px 20px',
              background: 'var(--surface)',
              borderRadius: 16,
              border: '1px solid var(--border)',
            }}
          >
            <p style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>
              No products match your current filters.
            </p>
            <button type="button" className="btn-primary" onClick={onClearFilters}>
              Reset Filters
            </button>
          </div>
        )}

        <div className="product-grid">
          {products.map((product) => {
            const { pricing, inventory, online_metadata: meta } = product
            const hasDiscount = pricing.active_markdown_pct > 0
            const avail = inventory.available_stock
            const stockClass = !inventory.in_stock ? 'out' : avail <= inventory.reorder_level ? 'low' : ''
            const stockText = !inventory.in_stock
              ? 'Out of stock'
              : avail <= inventory.reorder_level
                ? `Only ${avail} left`
                : `${avail} in stock`

            return (
              <article key={product.sku} className="product-card">
                {hasDiscount && (
                  <span className="discount-tag">{Math.round(pricing.active_markdown_pct)}% OFF</span>
                )}
                <span className={`stock-pill ${stockClass}`}>{stockText}</span>

                <button
                  type="button"
                  className="product-img-btn"
                  onClick={() => onInspectProduct(product)}
                  title={`View ${product.name}`}
                >
                  <img
                    src={meta.local_image}
                    alt={product.name}
                    onError={(e) => {
                      e.currentTarget.src = '/assets/hero-basket.jpg'
                    }}
                  />
                </button>

                <span className="product-brand">{product.brand}</span>
                <h3 className="product-name" onClick={() => onInspectProduct(product)}>
                  {product.name}
                </h3>

                <div className="product-meta-row">
                  <span>{product.unit}</span>
                  <span className="rating-chip">
                    <Star size={12} />
                    {meta.ratings_avg.toFixed(1)} ({meta.reviews_count})
                  </span>
                </div>

                <div className="price-row">
                  <span className="price-current">${pricing.effective_price.toFixed(2)}</span>
                  {hasDiscount && <span className="price-mrp">${pricing.mrp.toFixed(2)}</span>}
                </div>

                <button
                  type="button"
                  className="add-cart-btn"
                  disabled={!inventory.in_stock}
                  onClick={() => handleAdd(product)}
                >
                  <ShoppingCart size={15} />
                  {inventory.in_stock ? 'ADD TO CART' : 'OUT OF STOCK'}
                </button>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
