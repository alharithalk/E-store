import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { saveTrackingToken, trackingUrl } from '../orders/trackingLinks'

export type Cart = Record<number, number>
export type CartProduct = { id: number; name: string; price: number; inStock: boolean; stockQuantity: number }
type Receipt = {
  orderNumber: number; subtotal: number; shippingFee: number; total: number; currencyCode: string
  trackingToken: string; carrier: string; trackingNumber: string; status: string
  onlinePayment: boolean; paymentUrl: string | null
}
type DeliveryOptions = {
  companies: { id: number; name: string; price: number }[]
  governorates: { name: string; wilayas: string[] }[]
  onlinePaymentAvailable: boolean
}

const cartKey = 'store.cart'
const requestKey = 'store.checkout-request'
const money = new Intl.NumberFormat('en-OM', { style: 'currency', currency: 'OMR', currencyDisplay: 'code' })

export function stockLimit(stockQuantity: number) {
  return Math.max(0, Math.min(stockQuantity, 99))
}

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

export default function Checkout({ cart, products, onQuantity, onPlaced, onRefresh, onPending,
  isGift, onGiftChange, giftMessage, onGiftMessage }: {
  cart: Cart
  products: CartProduct[]
  onQuantity: (id: number, quantity: number) => void
  onPlaced: () => void
  onRefresh: () => void
  onPending: (pending: boolean) => void
  giftMessage: string
  isGift: boolean
  onGiftChange: (isGift: boolean) => void
  onGiftMessage: (message: string) => void
}) {
  const [receipt, setReceipt] = useState<Receipt>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [delivery, setDelivery] = useState<DeliveryOptions>()
  const [deliveryError, setDeliveryError] = useState(false)
  const [deliveryAttempt, setDeliveryAttempt] = useState(0)
  const [governorate, setGovernorate] = useState('')
  const [wilaya, setWilaya] = useState('')
  const [companyId, setCompanyId] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('')
  const submitting = useRef(false)
  const lines = Object.entries(cart).map(([id, quantity]) => ({
    id: Number(id), quantity, product: products.find(product => product.id === Number(id)),
  }))
  const subtotal = lines.reduce((sum, line) => sum + (line.product?.price ?? 0) * line.quantity, 0)
  const unavailable = lines.some(line => !line.product?.inStock)
  const exceedsStock = lines.some(line => line.product?.inStock && line.quantity > stockLimit(line.product.stockQuantity))
  const hasItems = lines.length > 0
  const company = delivery?.companies.find(option => String(option.id) === companyId)
  const canPayOnline = delivery?.onlinePaymentAvailable && company && subtotal + company.price > 0
  const wilayas = delivery?.governorates.find(area => area.name === governorate)?.wilayas ?? []

  useEffect(() => {
    if (!hasItems) return
    const controller = new AbortController()
    async function loadDeliveryOptions() {
      try {
        const response = await fetch('/api/delivery-options', { signal: controller.signal })
        if (!response.ok) throw new Error()
        const options: DeliveryOptions = await response.json()
        if (!controller.signal.aborted) setDelivery(options)
      } catch {
        if (!controller.signal.aborted) setDeliveryError(true)
      }
    }
    void loadDeliveryOptions()
    return () => controller.abort()
  }, [hasItems, deliveryAttempt])

  async function placeOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current || unavailable || exceedsStock || !lines.length || !company || !governorate || !wilaya || !paymentMethod) return
    if (paymentMethod === 'online' && !canPayOnline) {
      setError('Online payment is unavailable for this order. Choose payment on delivery to continue.')
      return
    }
    const form = event.currentTarget
    const details = Object.fromEntries(new FormData(form))
    submitting.current = true
    setPending(true)
    onPending(true)
    setReceipt(undefined)
    setError('')
    try {
      const requestId = localStorage.getItem(requestKey) ?? crypto.randomUUID()
      localStorage.setItem(requestKey, requestId)
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...details, requestId, governorate, wilaya, paymentMethod, isGift,
          shipmentCompanyId: company.id, expectedShippingFee: company.price,
          items: lines.map(line => ({ productId: line.id, quantity: line.quantity, unitPrice: line.product?.price })),
        }),
      })
      if (!response.ok) {
        const problem = await response.json().catch(() => null)
        if (response.status === 409) {
          if (problem?.type === '/problems/checkout-request-changed' && localStorage.getItem(requestKey) === requestId) {
            localStorage.removeItem(requestKey)
          }
          onRefresh()
          setDeliveryError(false)
          setDeliveryAttempt(current => current + 1)
        }
        throw new Error(problem?.detail ?? 'Could not place your order. Try again.')
      }
      const order: Receipt = await response.json()
      localStorage.removeItem(requestKey)
      saveTrackingToken(order.trackingToken)
      setReceipt(order)
      form.reset()
      setGovernorate('')
      setWilaya('')
      setCompanyId('')
      setPaymentMethod('')
      onPlaced()
      if (order.onlinePayment && order.paymentUrl) {
        window.location.assign(order.paymentUrl)
        return
      }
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
      <h1 id="cart-title">{lines.length ? 'Checkout' : 'Your cart'}</h1>
      {receipt && (
        <div className="storefront-receipt" role="status">
          <h3>Order #{receipt.orderNumber} {receipt.status === 'AwaitingPayment' ? 'awaiting payment'
            : receipt.status === 'Cancelled' ? 'cancelled' : 'placed'}</h3>
          {!receipt.onlinePayment && <p>{money.format(receipt.total)} due on delivery.</p>}
          {receipt.onlinePayment && receipt.status === 'AwaitingPayment' && <p>{money.format(receipt.total)} pending payment.</p>}
          {receipt.paymentUrl && <p><a className="storefront-action" href={receipt.paymentUrl}>Continue to Thawani sandbox</a></p>}
          {receipt.carrier && <p>{receipt.carrier} · {receipt.trackingNumber}</p>}
          <p><a href={trackingUrl(receipt.trackingToken)}>Open your private tracking link</a></p>
        </div>
      )}
      {!lines.length && !receipt && <p>Your cart is empty. <a href="/#products">Browse products</a></p>}
      {lines.length > 0 && (
        <div className="storefront-checkout-grid">
          <div className="storefront-summary">
            <h3>Order summary</h3>
            <ul className="storefront-lines">
              {lines.map(({ id, quantity, product }) => <li key={id}>
                <div>
                  <strong>{product?.name ?? 'Unavailable product'}</strong>
                  <p>{product?.inStock ? money.format(product.price * quantity) : 'Unavailable'}</p>
                  {product?.inStock && quantity > stockLimit(product.stockQuantity) &&
                    <p role="status">Only {product.stockQuantity} in stock. Reduce the quantity to continue.</p>}
                </div>
                <div className="storefront-quantity">
                  <button type="button" disabled={pending} aria-label={'Decrease quantity for ' + (product?.name ?? id)}
                    onClick={() => onQuantity(id, quantity - 1)}>−</button>
                  <span aria-label="Quantity">{quantity}</span>
                  <button type="button" disabled={pending || !product?.inStock || quantity >= stockLimit(product.stockQuantity)}
                    aria-label={'Increase quantity for ' + (product?.name ?? id)}
                    onClick={() => onQuantity(id, quantity + 1)}>+</button>
                  <button type="button" disabled={pending} onClick={() => onQuantity(id, 0)}>Remove</button>
                </div>
              </li>)}
            </ul>
            <dl className="storefront-totals">
              <div><dt>Subtotal</dt><dd>{money.format(subtotal)}</dd></div>
              <div><dt>Delivery</dt><dd>{company ? money.format(company.price) : 'Select a company'}</dd></div>
              <div><dt>Total</dt><dd>{company ? money.format(subtotal + company.price) : '—'}</dd></div>
            </dl>
          </div>
          <form className="storefront-form" onSubmit={placeOrder}>
            <fieldset className="checkout-payment-options" disabled={pending}>
              <legend>Who is this order for?</legend>
              <label className="checkout-payment-option">
                <input type="radio" name="orderFor" value="self" checked={!isGift} onChange={() => onGiftChange(false)} /> Myself
              </label>
              <label className="checkout-payment-option">
                <input type="radio" name="orderFor" value="gift" checked={isGift} onChange={() => onGiftChange(true)} /> It’s a gift
              </label>
            </fieldset>
            <h3 className="checkout-section-heading">{isGift ? 'Sender details' : 'Delivery details'}</h3>
            <fieldset disabled={pending}>
              <label>{isGift ? 'Sender full name' : 'Full name'}<input name="name" autoComplete="section-buyer name" maxLength={150} required /></label>
              <label>{isGift ? 'Sender email' : 'Email'}<input name="email" type="email" autoComplete="section-buyer email" maxLength={254} required /></label>
              <label>{isGift ? 'Sender phone' : 'Phone'}<input name="phone" type="tel" autoComplete="section-buyer tel" maxLength={32} required /></label>
            </fieldset>
            {isGift && <h3 className="checkout-section-heading">Recipient delivery details</h3>}
            <fieldset disabled={pending}>
              {isGift && <>
                <label>Recipient full name<input name="recipientName" autoComplete="section-recipient shipping name" maxLength={150} required /></label>
                <label>Recipient phone<input name="recipientPhone" type="tel" autoComplete="section-recipient shipping tel" maxLength={32} required /></label>
              </>}
              <div className="storefront-address-selects">
                <label>Governorate
                  <select value={governorate} required onChange={event => {
                    setGovernorate(event.target.value)
                    setWilaya('')
                  }}>
                    <option value="">Select governorate</option>
                    {delivery?.governorates.map(area => <option key={area.name}>{area.name}</option>)}
                  </select>
                </label>
                <label>Wilaya
                  <select value={wilaya} disabled={!governorate} required onChange={event => setWilaya(event.target.value)}>
                    <option value="">Select wilaya</option>
                    {wilayas.map(name => <option key={name}>{name}</option>)}
                  </select>
                </label>
              </div>
              <label>Delivery address and directions
                <textarea name="address" autoComplete="section-recipient shipping street-address" maxLength={500} required
                  placeholder="Street, building number, and any delivery instructions" />
              </label>
            </fieldset>
            <h3 className="checkout-section-heading">Shipping</h3>
            <fieldset disabled={pending}>
              <label>Shipment company
                <select value={companyId} required onChange={event => setCompanyId(event.target.value)}>
                  <option value="">Select a company</option>
                  {delivery?.companies.map(option => (
                    <option key={option.id} value={option.id}>{option.name} · {money.format(option.price)}</option>
                  ))}
                </select>
              </label>
              {isGift && <label>Gift note (optional)
                <textarea name="giftMessage" value={giftMessage} maxLength={300}
                  onChange={event => onGiftMessage(event.target.value)} />
              </label>}
            </fieldset>
            {deliveryError && <div role="alert">
              <p>Delivery options couldn’t load.</p>
              <button type="button" onClick={() => {
                setDeliveryError(false)
                setDeliveryAttempt(current => current + 1)
              }}>Try again</button>
            </div>}
            {!delivery && !deliveryError && <p role="status">Loading delivery options…</p>}
            <fieldset className="checkout-payment-options" disabled={pending}>
              <legend>Payment method</legend>
              <label className="checkout-payment-option">
                <input name="paymentMethod" type="radio" value="cod" required
                  checked={paymentMethod === 'cod'} onChange={() => setPaymentMethod('cod')} />
                Cash on delivery
              </label>
              <label className="checkout-payment-option">
                <input name="paymentMethod" type="radio" value="online" disabled={!canPayOnline}
                  checked={paymentMethod === 'online'} onChange={() => setPaymentMethod('online')} />
                Online payment · Thawani sandbox
              </label>
            </fieldset>
            {delivery && !delivery.onlinePaymentAvailable && <p>Online payment is unavailable. Choose cash on delivery to continue.</p>}
            {unavailable && <p>Remove unavailable products to continue.</p>}
            {error && <p role="alert">{error}</p>}
            <button type="submit" disabled={pending || unavailable || exceedsStock || !company || !governorate || !wilaya || deliveryError || !paymentMethod || (paymentMethod === 'online' && !canPayOnline)}>
              {pending ? 'Placing order…' : paymentMethod === 'online' ? 'Continue to Thawani' : 'Place order'}
            </button>
          </form>
        </div>
      )}
    </section>
  )
}
