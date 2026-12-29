import React from 'react'
import { Leaf, Search, ShoppingCart, User } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'

export default function Header({
  categories,
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  onOpenAuth,
  onResetHome,
}) {
  const { user } = useAuth()
  const { totals, setDrawerOpen } = useCart()

  const handleSubmit = (e) => {
    e.preventDefault()
    onSearchSubmit()
  }

  return (
    <header className="main-header">
      <div className="container header-inner">
        <button className="brand-logo" onClick={onResetHome} type="button">
          <div className="brand-icon">
            <Leaf size={22} />
          </div>
          <div>
            <div className="brand-text-main">
              Fresh<span>Mart</span>
            </div>
            <div className="brand-tagline">Fresh. Quality. Everyday.</div>
          </div>
        </button>

        <form className="search-bar" onSubmit={handleSubmit}>
          <input
            type="text"
            className="search-input"
            placeholder="Search for products, brands, categories..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          <select
            className="search-select"
            value={selectedCategory}
            onChange={(e) => onSelectCategory(e.target.value)}
            aria-label="Filter by category"
          >
            <option value="All Categories">All Categories</option>
            {categories.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
          <button type="submit" className="search-btn" aria-label="Search">
            <Search size={18} />
          </button>
        </form>

        <div className="header-actions">
          <button type="button" className="header-action-btn" onClick={onOpenAuth}>
            <div className="action-icon-wrap">
              <User size={18} />
            </div>
            <div>
              <span className="action-label-sm">{user ? 'Welcome back' : 'Sign In / Register'}</span>
              <span className="action-label-lg">{user ? user.name : 'My Account'}</span>
            </div>
          </button>

          <button
            type="button"
            className="header-action-btn"
            onClick={() => setDrawerOpen(true)}
          >
            <div className="action-icon-wrap">
              <ShoppingCart size={18} />
              <span className="cart-badge">{totals.itemCount}</span>
            </div>
            <div>
              <span className="action-label-sm">My Cart</span>
              <span className="action-label-lg">${totals.subtotal.toFixed(2)}</span>
            </div>
          </button>
        </div>
      </div>
    </header>
  )
}
