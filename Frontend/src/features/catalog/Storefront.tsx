import { useEffect, useState } from 'react'
import Checkout, { loadCart, saveCart } from './Checkout'
import ProductDetails, { formatProductPrice } from './ProductDetails'
import type { Product } from './ProductDetails'
import './storefront.css'

type CatalogState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; products: Product[] }

export default function Storefront() {
  const [catalog, setCatalog] = useState<CatalogState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [categoryId, setCategoryId] = useState('')
  const [cart, setCart] = useState(loadCart)
  const [checkoutPending, setCheckoutPending] = useState(false)
  const productId = /^\/products\/([1-9]\d*)\/?$/.exec(window.location.pathname)?.[1]
  const cartCount = Object.values(cart).reduce((count, quantity) => count + quantity, 0)

  function changeQuantity(id: number, quantity: number) {
    setCart(current => {
      const updated = { ...current }
      if (quantity <= 0) delete updated[id]
      else if (Object.keys(updated).length < 50 || updated[id]) updated[id] = Math.min(quantity, 99)
      return updated
    })
  }

  useEffect(() => saveCart(cart), [cart])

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

  const products = catalog.status === 'ready' ? catalog.products : []
  const categories = Array.from(new Map(products.map(product => [product.category.id, product.category])).values())
    .sort((a, b) => a.name.localeCompare(b.name))
  const currentCategory = categories.find(category => String(category.id) === categoryId)
  const visibleProducts = currentCategory ? products.filter(product => product.category.id === currentCategory.id) : products

  return (
    <div className="storefront">
      <header className="storefront-header">
        <a className="storefront-brand" href="/">E-store</a>
        <nav className="storefront-nav" aria-label="Store navigation">
          <a className="storefront-cart-link" href="#cart">Cart <span>{cartCount}</span></a>
          <a href="/track-order">Track order</a>
          <a href="/admin">Store admin</a>
        </nav>
      </header>
      <main className="storefront-main">
        {productId ? (
          <ProductDetails id={productId} refresh={attempt} cartQuantity={cart[Number(productId)] ?? 0}
            disabled={checkoutPending || (!cart[Number(productId)] && Object.keys(cart).length >= 50)}
            onAdd={(id, quantity) => changeQuantity(id, (cart[id] ?? 0) + quantity)} />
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
                  disabled={checkoutPending} quantity={cart[product.id] ?? 0} onAdd={() => changeQuantity(product.id, (cart[product.id] ?? 0) + 1)} />)}
              </ul>)}
        </>}
        {catalog.status === 'ready' && (
          <Checkout cart={cart} products={catalog.products} onQuantity={changeQuantity}
            onPlaced={() => { setCart({}); setAttempt(value => value + 1) }}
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
            {product.inStock ? 'In stock' : 'Out of stock'}
          </span>
        </div>
        <button type="button" disabled={disabled || !product.inStock || quantity >= 99} onClick={onAdd}>
          {quantity ? 'Add another' : 'Add to cart'}
        </button>
      </div>
    </li>
  )
}
