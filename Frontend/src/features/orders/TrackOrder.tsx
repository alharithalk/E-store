import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { isTrackingToken, savedTrackingTokens } from './trackingLinks'
import './track-order.css'

type Shipment = {
  orderNumber: number
  status: string
  carrier: string | null
  trackingNumber: string | null
  createdAtUtc: string
  onlinePayment: boolean
  paymentUrl: string | null
}

type Result =
  | { kind: 'idle' | 'loading' }
  | { kind: 'message' | 'error'; text: string }
  | { kind: 'orders'; orders: Shipment[] }

async function trackingRequest(path: 'link' | 'phone', body: object, signal?: AbortSignal) {
  return fetch('/api/order-tracking/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
}

export default function TrackOrder() {
  const token = window.location.hash.slice(1)
  const [result, setResult] = useState<Result>({ kind: token ? 'loading' : 'idle' })

  useEffect(() => {
    if (!token) return
    if (!isTrackingToken(token)) {
      setResult({ kind: 'message', text: 'This tracking link is invalid.' })
      return
    }

    const controller = new AbortController()
    async function loadOrder() {
      try {
        const response = await trackingRequest('link', { token }, controller.signal)
        if (response.status === 404) {
          if (!controller.signal.aborted) setResult({ kind: 'message', text: 'This tracking link is invalid.' })
          return
        }
        if (!response.ok) throw new Error()
        const order: Shipment = await response.json()
        if (!controller.signal.aborted) setResult({ kind: 'orders', orders: [order] })
      } catch {
        if (!controller.signal.aborted) setResult({ kind: 'error', text: 'Could not load the order. Reload to try again.' })
      }
    }
    void loadOrder()
    return () => controller.abort()
  }, [token])

  async function findOrders(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const phone = String(new FormData(event.currentTarget).get('phone') ?? '').trim()
    const tokens = savedTrackingTokens()
    if (tokens.length === 0) {
      setResult({ kind: 'message', text: 'No orders are saved on this browser. Open the private link from your checkout confirmation.' })
      return
    }
    setResult({ kind: 'loading' })
    try {
      const response = await trackingRequest('phone', { phone, tokens })
      if (response.status === 400) {
        setResult({ kind: 'error', text: 'Enter the phone number you used at checkout.' })
        return
      }
      if (!response.ok) throw new Error()
      const orders: Shipment[] = await response.json()
      setResult(orders.length
        ? { kind: 'orders', orders }
        : { kind: 'message', text: 'No saved orders match this phone number.' })
    } catch {
      setResult({ kind: 'error', text: 'Could not look up orders. Try again.' })
    }
  }

  return (
    <div className="storefront">
      <header className="storefront-header">
        <a className="storefront-brand" href="/">E-store</a>
        <a href="/">Back to store</a>
      </header>
      <main className="storefront-main track-order">
        <h1>{token ? 'Track your order' : 'Track an order'}</h1>
        {!token && <form className="track-order-card track-order-form" onSubmit={findOrders}>
          <p>Enter the phone number you used at checkout to find orders saved on this browser. On another device, open your private tracking link.</p>
          <label>Phone number
            <input name="phone" type="tel" autoComplete="tel" maxLength={32} required />
          </label>
          <button type="submit" disabled={result.kind === 'loading'}>Find my orders</button>
        </form>}
        {result.kind === 'loading' && <p role="status">Looking up orders…</p>}
        {result.kind === 'message' && <p role="status">{result.text}</p>}
        {result.kind === 'error' && <p role="alert">{result.text}</p>}
        {result.kind === 'orders' && (
          <ul className="track-order-list" aria-label="Orders">
            {result.orders.map(order => <li className="track-order-card" key={order.orderNumber}>
              <div className="track-order-heading">
                <h2>Order #{order.orderNumber}</h2>
                <span className="storefront-stock" data-available={order.status === 'Delivered'}>
                  {order.status === 'AwaitingPayment' ? 'Awaiting payment' : order.status}
                </span>
              </div>
              <time dateTime={order.createdAtUtc}>{new Intl.DateTimeFormat('en-OM', {
                dateStyle: 'medium', timeZone: 'Asia/Muscat',
              }).format(new Date(order.createdAtUtc))}</time>
              <dl>
                <div><dt>Carrier</dt><dd>{order.carrier || 'Pending'}</dd></div>
                <div><dt>Tracking number</dt><dd>{order.trackingNumber || 'Pending'}</dd></div>
              </dl>
              {order.onlinePayment && order.status !== 'Cancelled' && order.status !== 'AwaitingPayment' &&
                <p>Payment confirmed</p>}
              {order.paymentUrl && <p><a href={order.paymentUrl}>Continue to Thawani sandbox</a></p>}
              {order.status === 'AwaitingPayment' && token &&
                <button type="button" onClick={() => window.location.reload()}>Check payment status</button>}
            </li>)}
          </ul>
        )}
        {token && <a href="/track-order">Find other orders</a>}
      </main>
    </div>
  )
}
