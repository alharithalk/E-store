import { useEffect, useState } from 'react'
import './storefront.css'

type Product = {
  id: number
  name: string
  price: number
  currency: string
  inStock: boolean
  category: { name: string }
  images: { url: string; altText: string | null }[]
}

type CatalogState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; products: Product[] }

export default function Storefront() {
  const [catalog, setCatalog] = useState<CatalogState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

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

  return (
    <div className="storefront">
      <header className="storefront-header">
        <a className="storefront-brand" href="/">E-store</a>
        <a href="/admin">Store admin</a>
      </header>
      <main className="storefront-main">
        <div className="storefront-intro">
          <h1>Shop the catalog</h1>
          <p>Browse products, see what’s in stock, and check prices in OMR.</p>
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
              {catalog.products.map(product => <ProductCard key={product.id} product={product} />)}
            </ul>)}
      </main>
    </div>
  )
}

function ProductCard({ product }: { product: Product }) {
  const image = product.images[0]
  const [failedImage, setFailedImage] = useState<string>()
  const price = new Intl.NumberFormat('en-OM', {
    style: 'currency', currency: product.currency, currencyDisplay: 'code',
  }).format(product.price)

  return (
    <li className="storefront-card">
      <div className="storefront-photo">
        {image && failedImage !== image.url
          ? <img src={image.url} alt={image.altText?.trim() || product.name}
              onError={() => setFailedImage(image.url)} />
          : <span>Photo unavailable</span>}
      </div>
      <div className="storefront-product">
        <p className="storefront-category">{product.category.name}</p>
        <h2>{product.name}</h2>
        <div className="storefront-product-footer">
          <p className="storefront-price">{price}</p>
          <span className="storefront-stock" data-available={product.inStock}>
            {product.inStock ? 'In stock' : 'Out of stock'}
          </span>
        </div>
      </div>
    </li>
  )
}
