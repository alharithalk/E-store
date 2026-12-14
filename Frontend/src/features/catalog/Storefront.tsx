import { useEffect, useState } from 'react'
import Checkout, { loadCart, saveCart, stockLimit } from './Checkout'
import AddToCartButton from './AddToCartButton'
import ProductDetails, { formatProductPrice } from './ProductDetails'
import type { Product } from './ProductDetails'
import GiftBox from './GiftBox'
import GiftFinder from './GiftFinder'
import GiftWishlist from './GiftWishlist'
import './storefront.css'

type CatalogState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; products: Product[] }

const giftTools = [
  { id: 'box', label: 'Build a gift box', description: 'Combine several products and add a personal message.' },
  { id: 'finder', label: 'Find a gift', description: 'Get ideas based on their interests, the occasion, and your budget.' },
  { id: 'wishlist', label: 'Create a wishlist', description: 'Choose what you’d like to receive and share a link.' },
] as const

export default function Storefront() {
  const [catalog, setCatalog] = useState<CatalogState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [categoryId, setCategoryId] = useState('')
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get('q') ?? '')
  const [inStockOnly, setInStockOnly] = useState(false)
  const [maxPrice, setMaxPrice] = useState('')
  const [sort, setSort] = useState('')
  const [giftTool, setGiftTool] = useState<(typeof giftTools)[number]['id']>('box')
  const [cart, setCart] = useState(loadCart)
  const [checkoutPending, setCheckoutPending] = useState(false)
  const [giftMessage, setGiftMessage] = useState(() => {
    try { return sessionStorage.getItem('store.gift-message') ?? '' }
    catch { return '' }
  })
  const [isGift, setIsGift] = useState(() => {
    try { return sessionStorage.getItem('store.is-gift') === 'true' || Boolean(sessionStorage.getItem('store.gift-message')) }
    catch { return false }
  })
  const giftsPage = /^\/gifts\/?$/.test(window.location.pathname)
  const [sharedGiftList, setSharedGiftList] = useState(() =>
    window.location.hash.startsWith('#list=') ? window.location.hash : '')
  const activeGiftTool = sharedGiftList && giftTool === 'wishlist' ? 'box' : giftTool
  const productId = /^\/products\/([1-9]\d*)\/?$/.exec(window.location.pathname)?.[1]
  const checkoutPage = /^\/checkout\/?$/.test(window.location.pathname)
  const catalogPage = !giftsPage && !productId && !checkoutPage
  const cartCount = Object.values(cart).reduce((count, quantity) => count + quantity, 0)
  const products = catalog.status === 'ready' ? catalog.products : []

  function changeQuantity(id: number, quantity: number) {
    const available = products.find(product => product.id === id)?.stockQuantity ?? 0
    setCart(current => {
      if (quantity > (current[id] ?? 0) && quantity > stockLimit(available)) return current
      const updated = { ...current }
      if (quantity <= 0) delete updated[id]
      else updated[id] = quantity
      return updated
    })
  }

  function addToCart(id: number, quantity: number, available: number) {
    setCart(current => {
      const total = (current[id] ?? 0) + quantity
      if (total > stockLimit(available) || (!current[id] && Object.keys(current).length >= 50)) return current
      return { ...current, [id]: total }
    })
  }

  useEffect(() => saveCart(cart), [cart])
  useEffect(() => {
    if (!giftsPage) return
    function updateWishlist() {
      const hash = window.location.hash
      if (!hash || hash.startsWith('#list=')) setSharedGiftList(hash)
    }
    window.addEventListener('hashchange', updateWishlist)
    return () => window.removeEventListener('hashchange', updateWishlist)
  }, [giftsPage])
  useEffect(() => {
    try {
      if (giftMessage) sessionStorage.setItem('store.gift-message', giftMessage)
      else sessionStorage.removeItem('store.gift-message')
    } catch {
      // The gift message can still be submitted during this visit.
    }
  }, [giftMessage])
  useEffect(() => {
    try {
      if (isGift) sessionStorage.setItem('store.is-gift', 'true')
      else sessionStorage.removeItem('store.is-gift')
    } catch {
      // The gift selection still works during this visit.
    }
  }, [isGift])

  function addGiftBox(ids: number[], note: string) {
    if (checkoutPending) return 'Wait for checkout to finish before changing the cart.'
    if (Object.keys(cart).length + ids.filter(id => !cart[id]).length > 50) return 'There are too many different products in your cart.'
    for (const id of ids) {
      const product = products.find(item => item.id === id)
      if (!product?.inStock || (cart[id] ?? 0) >= stockLimit(product.stockQuantity)) {
        return 'There is not enough stock for the whole box. Review your selections and cart.'
      }
    }
    setCart(current => ({ ...current, ...Object.fromEntries(ids.map(id => [id, (current[id] ?? 0) + 1])) }))
    setIsGift(true)
    setGiftMessage(note)
    return 'Gift box added to your cart.'
  }

  useEffect(() => {
    const controller = new AbortController()

    async function loadProducts() {
      try {
        const response = await fetch('/api/products', { signal: controller.signal })
        if (!response.ok) throw new Error('Catalog request failed')
        const products: Product[] = await response.json()
        if (!controller.signal.aborted) setCatalog({ status: 'ready', products })
      } catch {
        if (!controller.signal.aborted) setCatalog({ status: 'error' })
      }
    }

    void loadProducts()
    return () => controller.abort()
  }, [attempt])

  const categories = Array.from(new Map(products.map(product => [product.category.id, product.category])).values())
    .sort((a, b) => a.name.localeCompare(b.name))
  const currentCategory = categories.find(category => String(category.id) === categoryId)
  const terms = search.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean)
  const visibleProducts = products.filter(product => {
    const searchable = `${product.name} ${product.category.name}`.toLocaleLowerCase()
    return terms.every(term => searchable.includes(term)) &&
      (!currentCategory || product.category.id === currentCategory.id) &&
      (!inStockOnly || product.inStock) && (!maxPrice || product.price <= Number(maxPrice))
  })
  if (sort) visibleProducts.sort((a, b) => (sort === 'price-asc' ? a.price - b.price : b.price - a.price))

  function clearFilters() {
    setSearch('')
    setCategoryId('')
    setInStockOnly(false)
    setMaxPrice('')
    setSort('')
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname + window.location.hash)
  }

  return (
    <div className="storefront">
      <header className="storefront-header storefront-header--shop">
        <a className="storefront-brand" href="/">E-store</a>
        <form className="storefront-search" action="/" role="search" onSubmit={event => {
          if (!catalogPage) return
          event.preventDefault()
          const url = new URL(window.location.href)
          if (search.trim()) url.searchParams.set('q', search.trim())
          else url.searchParams.delete('q')
          window.history.replaceState(null, '', url)
        }}>
          <input aria-label="Search products" name="q" type="search" placeholder="Search products or categories"
            maxLength={120} value={search} onChange={event => setSearch(event.target.value)} />
          <button type="submit">Search</button>
        </form>
        <nav className="storefront-nav" aria-label="Store navigation">
          <a href="/#products">Shop</a>
          <a href="/gifts" aria-current={giftsPage ? 'page' : undefined}>Gift studio</a>
          <a href="/track-order">Track order</a>
        </nav>
        <a className="storefront-cart-link" href="/checkout" aria-current={checkoutPage ? 'page' : undefined}
          aria-label={`Cart, ${cartCount} ${cartCount === 1 ? 'item' : 'items'}`}>
          Cart <span aria-hidden="true">{cartCount}</span>
        </a>
      </header>
      <main className="storefront-main">
        {giftsPage ? <>
          <header className="gift-intro">
            <h1 className="gift-title">{sharedGiftList ? 'A wishlist was shared with you' : 'Gift Studio'}</h1>
          </header>
          {catalog.status === 'loading' && <p role="status">Loading gifts…</p>}
          {catalog.status === 'error' && <div className="storefront-notice" role="alert">
            <p>Gifts couldn’t load.</p>
            <button type="button" onClick={() => {
              setCatalog({ status: 'loading' })
              setAttempt(value => value + 1)
            }}>Try again</button>
          </div>}
          {catalog.status === 'ready' && <>
            {sharedGiftList && <GiftWishlist key={sharedGiftList} products={products} />}
            <div className="gift-workspace">
              <div className="gift-tool-picker" role="group" aria-label="Gift tools">
                {giftTools.filter(tool => !sharedGiftList || tool.id !== 'wishlist').map(tool =>
                  <button type="button" key={tool.id} aria-pressed={activeGiftTool === tool.id}
                    aria-controls={`gift-tool-${tool.id}`} onClick={() => setGiftTool(tool.id)}>
                    <strong>{tool.label}</strong>
                    <span>{tool.description}</span>
                  </button>)}
              </div>
              <div className="gift-tool-panels">
                <div id="gift-tool-box" hidden={activeGiftTool !== 'box'}>
                  <GiftBox products={products} onAdd={addGiftBox} />
                </div>
                <div id="gift-tool-finder" hidden={giftTool !== 'finder'}><GiftFinder products={products} /></div>
                {!sharedGiftList && <div id="gift-tool-wishlist" hidden={giftTool !== 'wishlist'}>
                  <GiftWishlist products={products} />
                </div>}
              </div>
            </div>
          </>}
        </> : productId ? (
          <ProductDetails id={productId} refresh={attempt} cartQuantity={cart[Number(productId)] ?? 0}
            disabled={checkoutPending || (!cart[Number(productId)] && Object.keys(cart).length >= 50)}
            onAdd={addToCart} />
        ) : catalogPage && <>
          <div className="storefront-catalog-header" id="products">
            <h1 className="storefront-section-title">Shop</h1>
          </div>
          {products.length > 0 && <div className="catalog-layout">
            <aside className="catalog-sidebar" aria-label="Catalog filters">
              <h2>Categories</h2>
              <div className="catalog-categories" role="group" aria-label="Categories">
                <button type="button" aria-pressed={!currentCategory} onClick={() => setCategoryId('')}>All products</button>
                {categories.map(category => <button type="button" key={category.id}
                  aria-pressed={currentCategory?.id === category.id} onClick={() => setCategoryId(String(category.id))}>
                  {category.name}
                </button>)}
              </div>
              <details open className="catalog-filter-panel">
                <summary>Filters</summary>
                <div className="catalog-filters">
                  <label><input type="checkbox" checked={inStockOnly} onChange={event => setInStockOnly(event.target.checked)} /> In stock only</label>
                  <label>Max price (OMR)<input type="number" min={0} step="0.001" value={maxPrice}
                    onChange={event => setMaxPrice(event.target.value)} /></label>
                  <button type="button" onClick={clearFilters} disabled={!search && !currentCategory && !inStockOnly && !maxPrice && !sort}>Reset search and filters</button>
                </div>
              </details>
            </aside>
            <section className="catalog-results" aria-label="Product results">
              <div className="catalog-results-bar">
                <p className="catalog-result-count" aria-live="polite">
                  {visibleProducts.length} {visibleProducts.length === 1 ? 'product' : 'products'}
                </p>
                <label>Sort by<select value={sort} onChange={event => setSort(event.target.value)}>
                  <option value="">Name</option>
                  <option value="price-asc">Price: low to high</option>
                  <option value="price-desc">Price: high to low</option>
                </select></label>
              </div>
              {visibleProducts.length === 0 ? <p className="storefront-notice">No products match your search and filters.</p>
                : <ul className="storefront-grid" aria-label="Products">
                    {visibleProducts.map(product => <ProductCard key={product.id} product={product}
                      disabled={checkoutPending || (!cart[product.id] && Object.keys(cart).length >= 50)}
                      quantity={cart[product.id] ?? 0} onAdd={() => addToCart(product.id, 1, product.stockQuantity)} />)}
                  </ul>}
            </section>
          </div>}
          {catalog.status === 'loading' && <p role="status">Loading products…</p>}
          {catalog.status === 'error' && (
            <div className="storefront-notice" role="alert">
              <p>Products couldn’t load.</p>
              <button type="button" onClick={() => {
                setCatalog({ status: 'loading' })
                setAttempt(value => value + 1)
              }}>Try again</button>
            </div>
          )}
          {catalog.status === 'ready' && products.length === 0 &&
            <p className="storefront-notice">No products are available right now.</p>}
        </>}
        {checkoutPage && catalog.status === 'loading' && <p role="status">Loading your cart…</p>}
        {checkoutPage && catalog.status === 'error' && <div className="storefront-notice" role="alert">
          <p>Couldn’t load your cart.</p><button type="button" onClick={() => {
            setCatalog({ status: 'loading' })
            setAttempt(value => value + 1)
          }}>Try again</button>
        </div>}
        {checkoutPage && catalog.status === 'ready' && (
          <Checkout cart={cart} products={catalog.products} onQuantity={changeQuantity}
            isGift={isGift} onGiftChange={value => { setIsGift(value); if (!value) setGiftMessage('') }}
            giftMessage={giftMessage} onGiftMessage={setGiftMessage}
            onPlaced={() => { setCart({}); setIsGift(false); setGiftMessage(''); setAttempt(value => value + 1) }}
            onPending={setCheckoutPending} onRefresh={() => setAttempt(value => value + 1)} />
        )}
      </main>
    </div>
  )
}

function ProductCard({ product, quantity, onAdd, disabled }: { product: Product; quantity: number; disabled: boolean; onAdd: () => void }) {
  const image = product.images[0]
  const [failedImage, setFailedImage] = useState<string>()
  const price = formatProductPrice(product)
  const productUrl = '/products/' + product.id

  return (
    <li className="storefront-card">
      <a className="storefront-photo-link" href={productUrl} tabIndex={-1} aria-hidden="true">
      <div className="storefront-photo">
        {image && failedImage !== image.url
          ? <img src={image.url} alt={image.altText?.trim() || product.name} loading="lazy"
              onError={() => setFailedImage(image.url)} />
          : <span>Photo unavailable</span>}
      </div>
      </a>
      <div className="storefront-product">
        <p className="storefront-category">{product.category.name}</p>
        <h3><a className="storefront-product-link" href={productUrl}>{product.name}</a></h3>
        <div className="storefront-product-footer">
          <p className="storefront-price">{price}</p>
          <span className="storefront-stock" data-available={product.inStock}>
            {product.inStock ? product.stockQuantity + ' in stock' : 'Out of stock'}
          </span>
        </div>
        <AddToCartButton quantity={quantity} onClick={onAdd}
          disabled={disabled || !product.inStock || quantity >= stockLimit(product.stockQuantity)} />
      </div>
    </li>
  )
}
