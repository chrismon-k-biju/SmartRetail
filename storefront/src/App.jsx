import React, { useCallback, useEffect, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { fetchCategories, fetchProducts, trackClickstream } from './api/client'
import TopBar from './components/TopBar'
import Header from './components/Header'
import Navbar from './components/Navbar'
import HeroSection from './components/HeroSection'
import CategoryStrip from './components/CategoryStrip'
import PromoBanners from './components/PromoBanners'
import ProductGrid from './components/ProductGrid'
import WhyChooseUs from './components/WhyChooseUs'
import Testimonials from './components/Testimonials'
import Footer from './components/Footer'
import ProductModal from './components/ProductModal'
import CartDrawer from './components/CartDrawer'
import AuthModal from './components/AuthModal'
import PosTerminal from './components/PosTerminal'

export default function App() {
  const [categories, setCategories] = useState([])
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [selectedCategory, setSelectedCategory] = useState('All Categories')
  const [searchQuery, setSearchQuery] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [dealsOnly, setDealsOnly] = useState(false)
  const [sort, setSort] = useState('featured')

  const [activeMode, setActiveMode] = useState(() =>
    window.location.hash === '#pos' ? 'pos' : 'store'
  )
  const [activeProduct, setActiveProduct] = useState(null)
  const [authOpen, setAuthOpen] = useState(false)
  const [toastMsg, setToastMsg] = useState('')

  const showToast = (msg) => {
    setToastMsg(msg)
    window.clearTimeout(window.__fmToast)
    window.__fmToast = window.setTimeout(() => setToastMsg(''), 2800)
  }

  const loadCategories = useCallback(async () => {
    try {
      const data = await fetchCategories()
      setCategories(data.categories || [])
    } catch {
      // Categories error will be reflected in main catalog state
    }
  }, [])

  const loadProducts = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await fetchProducts({
        category: selectedCategory,
        search: appliedSearch,
        dealsOnly,
        sort,
      })
      setProducts(data.products || [])
    } catch (err) {
      setError('Could not connect to SmartRetail API. Make sure FastAPI is running on port 8000.')
    } finally {
      setLoading(false)
    }
  }, [selectedCategory, appliedSearch, dealsOnly, sort])

  useEffect(() => {
    loadCategories()
    trackClickstream({ eventType: 'page_view', sku: 'STOREFRONT', metadata: { page: 'home' } })
  }, [loadCategories])

  useEffect(() => {
    loadProducts()
  }, [loadProducts])

  const handleCategorySelect = (cat) => {
    setSelectedCategory(cat)
    setDealsOnly(false)
    trackClickstream({
      eventType: 'page_view',
      sku: 'STOREFRONT',
      metadata: { filter_category: cat },
    })
  }

  const handleSearchSubmit = () => {
    setAppliedSearch(searchQuery)
    if (searchQuery.trim()) {
      trackClickstream({
        eventType: 'search',
        sku: 'STOREFRONT',
        query: searchQuery.trim(),
        metadata: { category: selectedCategory },
      })
    }
    document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' })
  }

  const handleResetHome = () => {
    setSelectedCategory('All Categories')
    setSearchQuery('')
    setAppliedSearch('')
    setDealsOnly(false)
    setSort('featured')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const scrollToCatalog = () => {
    document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' })
  }

  const handleSwitchMode = (mode) => {
    setActiveMode(mode)
    window.location.hash = mode === 'pos' ? 'pos' : ''
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div id="top">
      <TopBar activeMode={activeMode} onSwitchMode={handleSwitchMode} />
      {activeMode === 'pos' ? (
        <PosTerminal
          onBillComplete={(bill) => {
            showToast(`POS Bill ${bill.bill_id} recorded ($${bill.grand_total.toFixed(2)})`)
            loadProducts()
          }}
        />
      ) : (
        <>
      <Header
        categories={categories}
        selectedCategory={selectedCategory}
        onSelectCategory={(cat) => {
          handleCategorySelect(cat)
          scrollToCatalog()
        }}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSearchSubmit={handleSearchSubmit}
        onOpenAuth={() => setAuthOpen(true)}
        onResetHome={handleResetHome}
      />
      <Navbar
        categories={categories}
        selectedCategory={selectedCategory}
        dealsOnly={dealsOnly}
        onSelectCategory={handleCategorySelect}
        onToggleDeals={(flag) => setDealsOnly(flag)}
        onResetHome={handleResetHome}
      />

      <main>
        <HeroSection
          onShopNow={scrollToCatalog}
          onExploreDeals={() => {
            setDealsOnly(true)
            scrollToCatalog()
          }}
        />
        <CategoryStrip
          categories={categories}
          selectedCategory={selectedCategory}
          onSelectCategory={(cat) => {
            handleCategorySelect(cat)
            scrollToCatalog()
          }}
        />
        <PromoBanners
          onShopDeals={() => {
            setDealsOnly(true)
            scrollToCatalog()
          }}
          onOrderNow={scrollToCatalog}
        />
        <ProductGrid
          products={products}
          loading={loading}
          error={error}
          selectedCategory={selectedCategory}
          dealsOnly={dealsOnly}
          searchQuery={appliedSearch}
          sort={sort}
          onSortChange={setSort}
          onToggleDeals={setDealsOnly}
          onClearFilters={handleResetHome}
          onInspectProduct={setActiveProduct}
          onAddedToast={showToast}
        />
        <WhyChooseUs />
        <Testimonials />
      </main>

      <Footer
        categories={categories}
        onSelectCategory={handleCategorySelect}
        onOpenAuth={() => setAuthOpen(true)}
      />
        </>
      )}

      <ProductModal
        product={activeProduct}
        onClose={() => setActiveProduct(null)}
        onAddedToast={showToast}
      />
      <CartDrawer
        onOrderSuccess={(ord) => {
          showToast(`Order ${ord.order_id} confirmed!`)
          loadProducts()
        }}
      />
      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />

      {toastMsg && (
        <div className="toast" role="status">
          <CheckCircle2 size={17} />
          {toastMsg}
        </div>
      )}
    </div>
  )
}
