import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { stockLimit } from './Checkout'
import AddToCartButton from './AddToCartButton'

export type Product = {
  id: number
  name: string
  price: number
  currency: string
  inStock: boolean
  stockQuantity: number
  category: { id: number; name: string }
  images: { url: string; altText: string | null }[]
}

type Details = Product & { description: string | null }
type DetailState =
  | { status: 'loading' | 'missing' | 'error' }
  | { status: 'ready'; product: Details }

export function formatProductPrice(product: Product) {
  return new Intl.NumberFormat('en-OM', {
    style: 'currency', currency: product.currency, currencyDisplay: 'code',
  }).format(product.price)
}

export default function ProductDetails({ id, refresh, cartQuantity, disabled, onAdd }: {
  id: string
  refresh: number
  cartQuantity: number
  disabled: boolean
  onAdd: (productId: number, quantity: number, stockQuantity: number) => void
}) {
  const [state, setState] = useState<DetailState>({ status: 'loading' })
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch('/api/products/' + id, { signal: controller.signal })
        if (response.status === 404) {
          if (!controller.signal.aborted) setState({ status: 'missing' })
          return
        }
        if (!response.ok) throw new Error('Product request failed')
        const product: Details = await response.json()
        if (!controller.signal.aborted) setState({ status: 'ready', product })
      } catch {
        if (!controller.signal.aborted) setState({ status: 'error' })
      }
    }
    void load()
    return () => controller.abort()
  }, [id, refresh, retry])

  return <>
    <a className="product-back" href="/#products">← All products</a>
    {state.status === 'loading' && <p role="status">Loading product…</p>}
    {state.status === 'missing' && <h1>Product unavailable</h1>}
    {state.status === 'error' && <div className="storefront-notice" role="alert">
      <p>Product details couldn’t load.</p>
      <button type="button" onClick={() => {
        setState({ status: 'loading' })
        setRetry(current => current + 1)
      }}>Try again</button>
    </div>}
    {state.status === 'ready' && <ProductView key={state.product.id} product={state.product}
      cartQuantity={cartQuantity} disabled={disabled} onAdd={onAdd} />}
  </>
}

function ProductView({ product, cartQuantity, disabled, onAdd }: {
  product: Details
  cartQuantity: number
  disabled: boolean
  onAdd: (productId: number, quantity: number, stockQuantity: number) => void
}) {
  const [selected, setSelected] = useState(0)
  const [broken, setBroken] = useState<string[]>([])
  const [quantity, setQuantity] = useState('1')
  const imageIndex = selected < product.images.length ? selected : 0
  const image = product.images[imageIndex]
  const remaining = Math.max(0, stockLimit(product.stockQuantity) - cartQuantity)
  const requested = Number(quantity)
  const canAdd = Number.isInteger(requested) && requested >= 1 && requested <= remaining
  const alt = (photo: Product['images'][number]) => photo.altText?.trim() || product.name

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (canAdd && !disabled) {
      onAdd(product.id, requested, product.stockQuantity)
      setQuantity('1')
    }
  }

  return (
    <article className="product-detail">
      <section className="product-gallery" aria-label="Product photos">
        <div className="product-gallery-main">
          {image && !broken.includes(image.url)
            ? <img src={image.url} alt={alt(image)} onError={() => setBroken(current => [...current, image.url])} />
            : <span>Photo unavailable</span>}
        </div>
        {product.images.length > 1 && <div className="product-thumbnails">
          {product.images.map((photo, index) => (
            <button key={photo.url} type="button" aria-label={'View photo ' + (index + 1) + ': ' + alt(photo)}
              aria-pressed={imageIndex === index} onClick={() => setSelected(index)}>
              {broken.includes(photo.url)
                ? <span>{index + 1}</span>
                : <img src={photo.url} alt="" onError={() => setBroken(current => [...current, photo.url])} />}
            </button>
          ))}
        </div>}
      </section>

      <div className="product-detail-info">
        <p className="storefront-category">{product.category.name}</p>
        <h1>{product.name}</h1>
        <p className="product-detail-price">{formatProductPrice(product)}</p>
        <span className="storefront-stock" data-available={product.inStock}>
          {product.inStock ? product.stockQuantity + ' in stock' : 'Out of stock'}
        </span>
        {product.description && <p className="product-description">{product.description}</p>}
        <form className="product-buy" onSubmit={add}>
          <label>Quantity
            <input type="number" min={1} max={Math.max(1, remaining)} step={1} inputMode="numeric"
              value={quantity} onChange={event => setQuantity(event.target.value)} disabled={disabled || remaining === 0} required />
          </label>
          <AddToCartButton type="submit" quantity={cartQuantity} disabled={disabled || !canAdd} />
        </form>
        {cartQuantity > 0 && <p className="product-cart-feedback" role="status">
          {cartQuantity} in your cart. <a href="/checkout">View cart</a>
        </p>}
      </div>
    </article>
  )
}
