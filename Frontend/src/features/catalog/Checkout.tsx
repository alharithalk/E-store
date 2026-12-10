import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { saveTrackingToken, trackingUrl } from '../orders/trackingLinks'

export type Cart = Record<number, number>
export type CartProduct = { id: number; name: string; price: number; inStock: boolean }
type Receipt = { orderNumber: number; subtotal: number; shippingFee: number; total: number; currencyCode: string; trackingToken: string }

const cartKey = 'store.cart'
const requestKey = 'store.checkout-request'
const money = new Intl.NumberFormat('en-OM', { style: 'currency', currency: 'OMR', currencyDisplay: 'code' })

export function loadCart(): Cart {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(cartKey) ?? '{}')
    if (!stored || typeof stored !== 'object') return {}
    return Object.fromEntries(Object.entries(stored).filter(([id, quantity]) =>
      /^[1-9]\d*$/.test(id) && Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= 99))
  } catch {
    return {}
  }
}

export function saveCart(cart: Cart) {
  localStorage.setItem(cartKey, JSON.stringify(cart))
}

export default function Checkout({ cart, products, onQuantity, onPlaced, onRefresh, onPending }: {
  cart: Cart
  products: CartProduct[]
  onQuantity: (id: number, quantity: number) => void
  onPlaced: () => void
  onRefresh: () => void
  onPending: (pending: boolean) => void
}) {
  const [receipt, setReceipt] = useState<Receipt>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const submitting = useRef(false)
  const lines = Object.entries(cart).map(([id, quantity]) => ({
    id: Number(id), quantity, product: products.find(product => product.id === Number(id)),
  }))
  const subtotal = lines.reduce((sum, line) => sum + (line.product?.price ?? 0) * line.quantity, 0)
  const unavailable = lines.some(line => !line.product?.inStock)

  async function placeOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current || unavailable || !lines.length) return
    const form = event.currentTarget
    const details = Object.fromEntries(new FormData(form))
    submitting.current = true
    setPending(true)
    onPending(true)
    setError('')
    try {
      const requestId = localStorage.getItem(requestKey) ?? crypto.randomUUID()
      localStorage.setItem(requestKey, requestId)
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...details, requestId,
          items: lines.map(line => ({ productId: line.id, quantity: line.quantity, unitPrice: line.product?.price })),
        }),
      })
      if (!response.ok) {
        if (response.status === 409) onRefresh()
        const problem = await response.json().catch(() => null)
        throw new Error(problem?.detail ?? 'Could not place your order. Try again.')
      }
      const order: Receipt = await response.json()
      localStorage.removeItem(requestKey)
      saveTrackingToken(order.trackingToken)
      setReceipt(order)
      form.reset()
      onPlaced()
      document.getElementById('cart')?.focus()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not place your order. Try again.')
    } finally {
      submitting.current = false
      setPending(false)
      onPending(false)
    }
  }

  return (
    <section id="cart" className="storefront-checkout" tabIndex={-1} aria-labelledby="cart-title">
      <h2 id="cart-title">Your cart</h2>
      {receipt && (
        <div className="storefront-receipt" role="status">
          <h3>Order #{receipt.orderNumber} placed</h3>
          <p>{money.format(receipt.total)} due on delivery.</p>
          <p><a href={trackingUrl(receipt.trackingToken)}>Open your private tracking link</a></p>
        </div>
      )}
      {!lines.length && !receipt && <p>Your cart is empty.</p>}
      {lines.length > 0 && (
        <div className="storefront-checkout-grid">
          <div className="storefront-summary">
            <h3>Order summary</h3>
            <ul className="storefront-lines">
              {lines.map(({ id, quantity, product }) => <li key={id}>
                <div>
                  <strong>{product?.name ?? 'Unavailable product'}</strong>
                  <p>{product?.inStock ? money.format(product.price * quantity) : 'Unavailable'}</p>
                </div>
                <div className="storefront-quantity">
                  <button type="button" disabled={pending} aria-label={'Decrease quantity for ' + (product?.name ?? id)}
                    onClick={() => onQuantity(id, quantity - 1)}>−</button>
                  <span aria-label="Quantity">{quantity}</span>
                  <button type="button" disabled={pending || !product?.inStock || quantity >= 99}
                    aria-label={'Increase quantity for ' + (product?.name ?? id)}
                    onClick={() => onQuantity(id, quantity + 1)}>+</button>
                  <button type="button" disabled={pending} onClick={() => onQuantity(id, 0)}>Remove</button>
                </div>
              </li>)}
            </ul>
            <dl className="storefront-totals">
              <div><dt>Subtotal</dt><dd>{money.format(subtotal)}</dd></div>
              <div><dt>Delivery</dt><dd>{money.format(1)}</dd></div>
              <div><dt>Total</dt><dd>{money.format(subtotal + 1)}</dd></div>
            </dl>
          </div>
          <form className="storefront-form" onSubmit={placeOrder}>
            <h3>Delivery details</h3>
            <fieldset disabled={pending}>
              <label>Full name<input name="name" autoComplete="name" maxLength={150} required /></label>
              <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
              <label>Phone<input name="phone" type="tel" autoComplete="tel" maxLength={32} required /></label>
              <label>Delivery address<textarea name="address" autoComplete="street-address" maxLength={500} required /></label>
            </fieldset>
            <p>Payment on delivery</p>
            {unavailable && <p>Remove unavailable products to continue.</p>}
            {error && <p role="alert">{error}</p>}
            <button type="submit" disabled={pending || unavailable}>{pending ? 'Placing order…' : 'Place order'}</button>
          </form>
        </div>
      )}
    </section>
  )
}
