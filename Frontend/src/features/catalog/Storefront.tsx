import { useEffect, useState } from 'react'
import Checkout, { loadCart, saveCart, stockLimit } from './Checkout'
import ProductDetails, { formatProductPrice } from './ProductDetails'
import type { Product } from './ProductDetails'
import GiftBox from './GiftBox'
import GiftFinder from './GiftFinder'
import GiftScene from './GiftScene'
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
  const [giftTool, setGiftTool] = useState<(typeof giftTools)[number]['id']>('box')
  const [cart, setCart] = useState(loadCart)
  const [checkoutPending, setCheckoutPending] = useState(false)
  const [giftMessage, setGiftMessage] = useState(() => {
    try { return sessionStorage.getItem('store.gift-message') ?? '' }
    catch { return '' }
  })
  const giftsPage = /^\/gifts\/?$/.test(window.location.pathname)
  const [sharedGiftList, setSharedGiftList] = useState(() =>
    window.location.hash.startsWith('#list=') ? window.location.hash : '')
  const activeGiftTool = sharedGiftList && giftTool === 'wishlist' ? 'box' : giftTool
  const productId = /^\/products\/([1-9]\d*)\/?$/.exec(window.location.pathname)?.[1]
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
    if (note) setGiftMessage(note)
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
  const visibleProducts = currentCategory ? products.filter(product => product.category.id === currentCategory.id) : products

  return (
    <div className="storefront">
      <header className="storefront-header storefront-header--shop">
        <a className="storefront-brand" href="/">E-store</a>
        <nav className="storefront-nav" aria-label="Store navigation">
          <a href="/#products">Shop</a>
          <a href="/gifts" aria-current={giftsPage ? 'page' : undefined}>Gift studio</a>
          <a href="/track-order">Track order</a>
        </nav>
        <a className="storefront-cart-link" href="#cart" aria-label={`Cart, ${cartCount} items`}>
          Cart <span aria-hidden="true">{cartCount}</span>
        </a>
      </header>
      <main className="storefront-main">
        {giftsPage ? <>
          <header className="gift-intro">
            <h1 className="gift-title">{sharedGiftList ? 'A wishlist was shared with you' : 'Gift Studio'}</h1>
            <p>{sharedGiftList ? 'Open a product to see its details.' : 'Choose how you’d like to give or share a gift.'}</p>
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
            <GiftScene products={products} />
          </>}
        </> : productId ? (
          <ProductDetails id={productId} refresh={attempt} cartQuantity={cart[Number(productId)] ?? 0}
            disabled={checkoutPending || (!cart[Number(productId)] && Object.keys(cart).length >= 50)}
            onAdd={addToCart} />
        ) : <>
          <div className="storefront-intro">
            <div className="storefront-intro-copy">
              <h1>Shop the catalog</h1>
              <p>Browse products, see what’s in stock, and check prices in OMR.</p>
              <a className="storefront-action" href="#products">Browse products</a>
            </div>
            <img className="storefront-hero-image" src="/store-hero.jpg" alt="" fetchPriority="high" />
          </div>
          <div className="storefront-catalog-header" id="products">
            <h2 className="storefront-section-title">Products</h2>
            {categories.length > 1 && (
              <label className="storefront-category-filter">
                Category
                <select value={currentCategory?.id ?? ''} onChange={event => setCategoryId(event.target.value)}>
                  <option value="">All categories</option>
                  {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
              </label>
            )}
          </div>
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
          {catalog.status === 'ready' && (catalog.products.length === 0
            ? <p className="storefront-notice">No products are available right now.</p>
            : <ul className="storefront-grid" aria-label="Products">
                {visibleProducts.map(product => <ProductCard key={product.id} product={product}
                  disabled={checkoutPending || (!cart[product.id] && Object.keys(cart).length >= 50)}
                  quantity={cart[product.id] ?? 0} onAdd={() => addToCart(product.id, 1, product.stockQuantity)} />)}
              </ul>)}
        </>}
        {catalog.status === 'ready' && (
          <Checkout cart={cart} products={catalog.products} onQuantity={changeQuantity}
            giftMessage={giftMessage} onGiftMessage={setGiftMessage}
            onPlaced={() => { setCart({}); setGiftMessage(''); setAttempt(value => value + 1) }}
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
          ? <img src={image.url} alt={image.altText?.trim() || product.name}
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
        <button type="button" disabled={disabled || !product.inStock || quantity >= stockLimit(product.stockQuantity)} onClick={onAdd}>
          {quantity ? 'Add another' : 'Add to cart'}
        </button>
      </div>
    </li>
  )
}
