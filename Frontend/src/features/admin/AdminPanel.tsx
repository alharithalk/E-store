import { Fragment, useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { createPortal, flushSync } from 'react-dom'
import './admin.css'

type Category = { id: number; name: string }
type ProductInput = {
  name: string; description: string | null; price: number
  categoryId: number; isActive: boolean
}
type Product = ProductInput & { id: number; sku: string; stockQuantity: number; images: { id: number; url: string; altText: string | null }[] }
type ShipmentCompany = { id: number; name: string; price: number }
type Order = {
  id: number; customerName: string; customerPhone: string; shippingAddress: string; status: string
  carrier: string | null; trackingNumber: string | null; total: number; currencyCode: string
  shipmentCompanyId: number | null; governorate: string | null; wilaya: string | null
  onlinePayment: boolean; createdAtUtc: string
}
type OrderDetails = {
  giftMessage: string | null
  recipientName: string | null; recipientPhone: string | null
  customerPhone: string; customerEmail: string; subtotal: number; shippingFee: number; total: number; currencyCode: string
  items: { id: number; productName: string; productSku: string; quantity: number; unitPrice: number }[]
}
type DashboardData = {
  days: { date: string; orders: number; value: number }[]
  statuses: { status: string; count: number }[]
  currency: string
}
type Tab = 'Dashboard' | 'Products' | 'Shipments'
type AdminData = { categories: Category[]; products: Product[]; orders: Order[]; dashboard: DashboardData; companies: ShipmentCompany[] }

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers)
  if (options?.method) headers.set('X-Store-Admin', '1')
  if (typeof options?.body === 'string') headers.set('Content-Type', 'application/json')
  const response = await fetch('/api/admin' + path, { ...options, headers })
  if (!response.ok) {
    const details = await response.json().catch(() => null)
    throw new Error(details?.detail ?? (response.status === 401 ? 'Sign in with the admin password.' : 'The request failed.'))
  }
  return response.headers.get('content-type')?.includes('application/json')
    ? await response.json() as T
    : undefined as T
}

const money = (value: number, currency = 'OMR') =>
  new Intl.NumberFormat('en-OM', { style: 'currency', currency }).format(value)

function paymentLabel(order: Order) {
  if (order.status === 'Cancelled') return 'Payment cancelled'
  if (!order.onlinePayment) return 'Cash on delivery · collection unrecorded'
  return order.status === 'AwaitingPayment' ? 'Online · awaiting payment' : 'Online · paid via Thawani'
}

export default function AdminPanel() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  const [tab, setTab] = useState<Tab>('Dashboard')
  const [shipmentFilter, setShipmentFilter] = useState('all')
  const [orderSearch, setOrderSearch] = useState('')
  const [openOrder, setOpenOrder] = useState<number>()
  const [data, setData] = useState<AdminData>()
  const [editing, setEditing] = useState<Product | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const query = orderSearch.trim().replace(/^#/, '').toLocaleLowerCase()
  const phoneQuery = /^[+\d\s()-]+$/.test(query) ? query.replace(/\D/g, '') : ''
  const visibleOrders = data?.orders.filter(order => {
    const matchesStatus = shipmentFilter === 'all' || order.status === shipmentFilter ||
      (shipmentFilter === 'Delivered' && order.status === 'Fulfilled')
    return matchesStatus && (!query || String(order.id).includes(query) ||
      order.customerName.toLocaleLowerCase().includes(query) ||
      order.trackingNumber?.toLocaleLowerCase().includes(query) ||
      (phoneQuery && order.customerPhone?.replace(/\D/g, '').includes(phoneQuery)))
  }) ?? []

  async function refresh() {
    const [categories, products, orders, dashboard, companies] = await Promise.all([
      request<Category[]>('/categories'), request<Product[]>('/products'),
      request<Order[]>('/orders'), request<DashboardData>('/dashboard'),
      request<ShipmentCompany[]>('/shipment-companies'),
    ])
    setData({ categories, products, orders, dashboard, companies })
    return products
  }

  useEffect(() => {
    request('/session').then(() => setSignedIn(true), () => setSignedIn(false))
  }, [])

  useEffect(() => {
    if (signedIn) void refresh().catch((problem: Error) => setError(problem.message))
  }, [signedIn])

  async function perform(action: () => Promise<void>) {
    setError('')
    setBusy(true)
    try { await action() }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Something went wrong.') }
    finally { setBusy(false) }
  }

  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const password = new FormData(event.currentTarget).get('password')
    void perform(async () => {
      await request('/login', { method: 'POST', body: JSON.stringify({ password }) })
      setSignedIn(true)
    })
  }

  function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const product: ProductInput = {
      name: String(form.get('name')),
      description: String(form.get('description')), price: Number(form.get('price')),
      categoryId: Number(form.get('categoryId')),
      isActive: form.has('isActive'),
    }
    void perform(async () => {
      const saved = await request<{ id: number; sku: string }>(editing ? '/products/' + editing.id : '/products', {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(editing ? product : { ...product, stockQuantity: Number(form.get('stockQuantity')) }),
      })
      const products = await refresh()
      setEditing(products.find(item => item.id === saved.id) ?? null)
    })
  }

  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const body = new FormData(form)
    const file = body.get('file')
    if (file instanceof File && file.size > 5 * 1024 * 1024) {
      setError('Choose an image up to 5 MB.')
      return
    }
    void perform(async () => {
      await request('/products/' + editing?.id + '/images', { method: 'POST', body })
      form.reset()
      await refresh()
    })
  }

  const selectedProduct = data?.products.find(product => product.id === editing?.id)
  const images = selectedProduct?.images ?? []

  function saveStock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedProduct) return
    const form = event.currentTarget
    const stockQuantity = Number(new FormData(form).get('stockQuantity'))
    void perform(async () => {
      try {
        await request('/products/' + selectedProduct.id + '/stock', {
          method: 'PUT',
          body: JSON.stringify({ stockQuantity, expectedStockQuantity: selectedProduct.stockQuantity }),
        })
      } catch (problem) {
        await refresh().catch(() => undefined)
        form.reset()
        throw problem
      }
      await refresh()
    })
  }

  return (
    <main className="admin">
      <header className="admin-header">
        <h1>Store admin</h1>
        <div className="admin-header-actions">
          <a href="/">View store</a>
          {signedIn && <button disabled={busy} onClick={() => void perform(async () => {
          await request('/logout', { method: 'POST' })
          setSignedIn(false)
          setData(undefined)
          setEditing(null)
          })}>Sign out</button>}
        </div>
      </header>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {signedIn === null && <p>Checking session…</p>}
      {signedIn === false && <form className="admin-card admin-login" onSubmit={signIn}>
        <h2>Sign in</h2>
        <label>Admin password<input name="password" type="password" required autoComplete="current-password" /></label>
        <button disabled={busy}>Sign in</button>
      </form>}
      {signedIn && <>
        <nav aria-label="Store admin sections">
          {(['Dashboard', 'Products', 'Shipments'] as const).map(section =>
            <button key={section} aria-pressed={tab === section} onClick={() => setTab(section)}>{section}</button>)}
        </nav>
        {!data && <p>Loading store data…</p>}
        {data && tab === 'Dashboard' && <Dashboard data={data.dashboard} />}
        {data && tab === 'Products' && <div className="admin-grid">
          <section className="admin-card">
            <div className="admin-section-header"><h2>Products</h2><button onClick={() => setEditing(null)}>Add product</button></div>
            {data.products.map(product =>
              <button className="admin-product" aria-pressed={editing?.id === product.id} key={product.id} onClick={() => setEditing(product)}>
                <span>{product.name}</span><small>{money(product.price)} · {product.stockQuantity} in stock · {product.isActive ? 'Visible' : 'Hidden'}</small>
              </button>)}
          </section>
          <section className="admin-card">
            <h2>{editing ? 'Edit product' : 'New product'}</h2>
            <form key={editing?.id ?? 'new'} onSubmit={saveProduct}>
              <label>Name<input name="name" maxLength={200} required defaultValue={editing?.name} /></label>
              {editing && <label>SKU<input value={editing.sku} readOnly /></label>}
              <label>Description<textarea name="description" maxLength={2000} defaultValue={editing?.description ?? ''} /></label>
              <label>Category<select name="categoryId" defaultValue={editing?.categoryId}>
                {data.categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select></label>
              <div className="admin-pair">
                <label>Price (OMR)<input name="price" type="number" min="0" step="0.001" required defaultValue={editing?.price} /></label>
                {!editing && <label>Stock<input name="stockQuantity" type="number" min="0" step="1" required defaultValue={0} /></label>}
              </div>
              <label className="admin-check"><input name="isActive" type="checkbox" defaultChecked={editing?.isActive ?? true} />Visible in catalog</label>
              <button disabled={busy || !data.categories.length}>Save product</button>
            </form>
            {selectedProduct && <>
              <h3>Inventory</h3>
              <form key={selectedProduct.id + ':' + selectedProduct.stockQuantity} onSubmit={saveStock}>
                <label>Stock quantity
                  <input name="stockQuantity" type="number" min="0" step="1" required defaultValue={selectedProduct.stockQuantity} />
                </label>
                <button disabled={busy}>Save stock</button>
              </form>
            </>}
            {editing && <>
              <h3>Product photos</h3>
              <div className="admin-photos">{images.map((image, index) =>
                <div key={image.id}>
                  <img src={image.url} alt={image.altText ?? ''} />
                  {index > 0 && <button disabled={busy} onClick={() => void perform(async () => {
                    await request('/products/' + editing.id + '/images/' + image.id + '/move-up', { method: 'POST' })
                    await refresh()
                  })}>Move up</button>}
                </div>)}</div>
              <form onSubmit={upload}>
                <label>Photo<input name="file" type="file" accept="image/png,image/jpeg,image/webp" required /></label>
                <label>Alt text<input name="altText" maxLength={200} /></label>
                <button disabled={busy}>Upload photo</button>
              </form>
            </>}
          </section>
        </div>}
        {data && tab === 'Shipments' && <div className="admin-shipment-sections">
          <section className="admin-card">
            <h2>Shipment companies</h2>
            <ul className="admin-shipment-companies">
              {data.companies.map(company => <li key={company.id}>
                <strong>{company.name}</strong><span>{money(company.price)}</span>
              </li>)}
            </ul>
            <form onSubmit={event => {
              event.preventDefault()
              const form = event.currentTarget
              const fields = new FormData(form)
              void perform(async () => {
                await request('/shipment-companies', {
                  method: 'POST',
                  body: JSON.stringify({ name: fields.get('name'), price: Number(fields.get('price')) }),
                })
                form.reset()
                await refresh()
              })
            }}>
              <div className="admin-pair">
                <label>Company name<input name="name" maxLength={100} required /></label>
                <label>Delivery price (OMR)<input name="price" type="number" min="0" step="0.001" required /></label>
              </div>
              <button disabled={busy}>Add shipment company</button>
            </form>
          </section>
          <section className="admin-card">
          <h2>Shipments</h2>
          <div className="admin-orders-filters">
          <label>Search orders
            <input type="search" value={orderSearch} placeholder="Order, name, phone, or tracking number"
              onChange={event => setOrderSearch(event.target.value)} />
          </label>
          <label>Filter by delivery status
            <select value={shipmentFilter} onChange={event => setShipmentFilter(event.target.value)}>
              <option value="all">All orders</option>
              <option value="Placed">Waiting for delivery</option>
              <option value="Shipped">Shipped</option>
              <option value="Delivered">Delivered</option>
              <option value="AwaitingPayment">Awaiting payment</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </label>
          </div>
          {!data.orders.length && <p>No orders yet.</p>}
          {data.orders.length > 0 && !visibleOrders.length && <p>No orders match your search and filter.</p>}
          {visibleOrders.length > 0 && <div className="admin-orders-table"><table aria-label="Orders and shipments">
            <thead><tr><th scope="col">Order</th><th scope="col">Customer</th><th scope="col">Payment</th>
              <th scope="col">Delivery</th><th scope="col">Total</th></tr></thead>
            <tbody>{visibleOrders.map(order => <Fragment key={order.id}>
              <tr>
                <th scope="row"><button type="button" aria-expanded={openOrder === order.id}
                  onClick={() => setOpenOrder(current => current === order.id ? undefined : order.id)}>#{order.id}</button></th>
                <td>{order.customerName}</td>
                <td>{paymentLabel(order)}</td>
                <td><span className="admin-order-status">{order.status === 'Placed' ? 'Waiting for delivery'
                  : order.status === 'Fulfilled' ? 'Delivered'
                  : order.status === 'AwaitingPayment' ? 'Awaiting payment' : order.status}</span></td>
                <td>{money(order.total, order.currencyCode)}</td>
              </tr>
              {openOrder === order.id && <tr><td colSpan={5}>
                <ShipmentCard key={order.status} order={order} companies={data.companies} busy={busy}
                  save={body => void perform(async () => {
                    await request('/orders/' + order.id + '/shipment', { method: 'PUT', body })
                    await refresh()
                  })} />
              </td></tr>}
            </Fragment>)}</tbody>
          </table></div>}
          </section>
        </div>}
      </>}
    </main>
  )
}

function ShipmentCard({ order, companies, busy, save }: {
  order: Order; companies: ShipmentCompany[]; busy: boolean; save: (body: string) => void
}) {
  return <article className="admin-order">
    <h3>Order #{order.id}<span className="admin-order-status">{order.status}</span></h3>
    <p><strong>{paymentLabel(order)}</strong></p>
    <p>{[order.customerName, order.governorate, order.wilaya, order.shippingAddress, money(order.total, order.currencyCode)]
      .filter(Boolean).join(' · ')}</p>
    <PackingDetails order={order} />
    {order.carrier && order.shipmentCompanyId === null && <p>Previous carrier: {order.carrier}</p>}
    {order.status !== 'AwaitingPayment' && order.status !== 'Cancelled' && <form onSubmit={event => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      save(JSON.stringify({ status: fields.get('status'), shipmentCompanyId: Number(fields.get('shipmentCompanyId')) }))
    }}>
      <div className="admin-pair">
        <label>Carrier
          <select name="shipmentCompanyId" defaultValue={order.shipmentCompanyId ?? ''} required>
            <option value="">Select a company</option>
            {companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}
          </select>
        </label>
        <label>Tracking number<input value={order.trackingNumber ?? 'Assigned when saved'} readOnly /></label>
      </div>
      <label>Status<select name="status" defaultValue={order.status === 'Placed' ? 'Shipped' : order.status === 'Fulfilled' ? 'Delivered' : order.status}>
        {order.status !== 'Delivered' && order.status !== 'Fulfilled' && <option>Shipped</option>}
        {order.status !== 'Placed' && <option>Delivered</option>}
      </select></label>
      <button disabled={busy}>Save shipment</button>
    </form>}
  </article>
}

function PackingDetails({ order: shipment }: { order: Order }) {
  const orderId = shipment.id
  const [order, setOrder] = useState<OrderDetails>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [printing, setPrinting] = useState(false)

  function printInvoice() {
    flushSync(() => setPrinting(true))
    try {
      window.print()
    } finally {
      setPrinting(false)
    }
  }

  async function load() {
    setLoading(true)
    setError('')
    try {
      setOrder(await request<OrderDetails>('/orders/' + orderId))
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not load order details.')
    } finally {
      setLoading(false)
    }
  }

  return <details className="admin-packing" onToggle={event => {
    if (event.currentTarget.open && !order && !loading) void load()
  }}>
    <summary>View packing details</summary>
    {loading && <p role="status">Loading order details…</p>}
    {error && <div className="admin-error" role="alert">
      <p>{error}</p>
      <button type="button" onClick={() => void load()}>Try again</button>
    </div>}
    {order && <>
      {order.giftMessage && <p><strong>Gift message</strong><br />{order.giftMessage}</p>}
      {order.items.length > 0 ? <div className="admin-packing-table">
        <table aria-label={'Items to pack for order ' + orderId}>
          <thead><tr>
            <th scope="col">Product</th><th scope="col">SKU</th><th scope="col">Quantity</th><th scope="col">Unit price</th>
          </tr></thead>
          <tbody>{order.items.map(item => <tr key={item.id}>
            <th scope="row">{item.productName}</th>
            <td>{item.productSku}</td>
            <td><strong>{item.quantity}</strong></td>
            <td>{money(item.unitPrice, order.currencyCode)}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p>No packing items were recorded for this order.</p>}
      <dl className="admin-packing-summary">
        <div><dt>{order.recipientName ? 'Sender phone' : 'Customer phone'}</dt><dd>{order.customerPhone}</dd></div>
        {order.recipientName && <>
          <div><dt>Gift recipient</dt><dd>{order.recipientName}</dd></div>
          <div><dt>Recipient phone</dt><dd>{order.recipientPhone}</dd></div>
        </>}
        <div><dt>Customer email</dt><dd>{order.customerEmail}</dd></div>
        <div><dt>Subtotal</dt><dd>{money(order.subtotal, order.currencyCode)}</dd></div>
        <div><dt>Delivery fee</dt><dd>{money(order.shippingFee, order.currencyCode)}</dd></div>
        <div><dt>Order total</dt><dd>{money(order.total, order.currencyCode)}</dd></div>
      </dl>
      <button type="button" onClick={printInvoice}>Print invoice</button>
      {printing && createPortal(<Invoice order={shipment} details={order} />, document.body)}
    </>}
  </details>
}

function Invoice({ order, details }: { order: Order; details: OrderDetails }) {
  const formatAmount = (value: number) => money(value, details.currencyCode)
  return <section className="admin-print-invoice" aria-label={`Invoice for order ${order.id}`}>
    <h1>E-store invoice #{order.id}</h1>
    <p>Order date <time dateTime={order.createdAtUtc}>
      {new Intl.DateTimeFormat('en-OM', { dateStyle: 'medium', timeZone: 'Asia/Muscat' }).format(new Date(order.createdAtUtc))}
    </time></p>
    <p>{paymentLabel(order)}</p>
    <h2>Bill to</h2>
    <p>{order.customerName}<br />
      {details.customerEmail}<br />{details.customerPhone}
    </p>
    <h2>Ship to</h2>
    <p>{details.recipientName ?? order.customerName}<br />
      {[order.shippingAddress, order.wilaya, order.governorate].filter(Boolean).join(', ')}
    </p>
    <table>
      <thead><tr><th scope="col">Item</th><th scope="col">SKU</th><th scope="col">Quantity</th>
        <th scope="col">Unit price</th><th scope="col">Amount</th></tr></thead>
      <tbody>{details.items.map(item => <tr key={item.id}>
        <th scope="row">{item.productName}</th><td>{item.productSku}</td><td>{item.quantity}</td>
        <td>{formatAmount(item.unitPrice)}</td><td>{formatAmount(item.unitPrice * item.quantity)}</td>
      </tr>)}</tbody>
    </table>
    <dl className="admin-packing-summary">
      <div><dt>Subtotal</dt><dd>{formatAmount(details.subtotal)}</dd></div>
      <div><dt>Delivery fee</dt><dd>{formatAmount(details.shippingFee)}</dd></div>
      <div><dt><strong>Total</strong></dt><dd><strong>{formatAmount(details.total)}</strong></dd></div>
    </dl>
  </section>
}

function Dashboard({ data }: { data: DashboardData }) {
  return <section>
    <h2>Last 14 days (UTC)</h2>
    <dl className="admin-metrics">
      <div className="admin-card"><dt>Orders</dt><dd>{data.days.reduce((sum, day) => sum + day.orders, 0)}</dd></div>
      <div className="admin-card"><dt>Order value</dt><dd>{money(data.days.reduce((sum, day) => sum + day.value, 0), data.currency)}</dd></div>
    </dl>
    <div className="admin-grid">
      <Bars title="Daily orders" rows={data.days.map(day => ({ label: day.date.slice(5), value: day.orders }))} />
      <Bars title="Daily order value" rows={data.days.map(day => ({ label: day.date.slice(5), value: day.value }))}
        format={value => money(value, data.currency)} />
      <Bars title="Shipment status" rows={data.statuses.map(status => ({ label: status.status, value: status.count }))} />
    </div>
  </section>
}

function Bars({ title, rows, format = value => value }: {
  title: string; rows: { label: string; value: number }[]; format?: (value: number) => ReactNode
}) {
  const max = Math.max(1, ...rows.map(row => row.value))
  return <section className="admin-card">
    <h3>{title}</h3>
    {!rows.length && <p>No orders in this period.</p>}
    {rows.map(row => <div className="admin-bar" key={row.label}>
      <span>{row.label}</span>
      <span aria-hidden="true" className="admin-bar-track"><span style={{ width: row.value / max * 100 + '%' }} /></span>
      <span>{format(row.value)}</span>
    </div>)}
  </section>
}
