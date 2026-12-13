import { useState } from 'react'
import { formatProductPrice, type Product } from './ProductDetails'

const occasions = [
  { name: 'New job', categories: ['Stationery', 'Kitchen', 'Tech'] },
  { name: 'Housewarming', categories: ['Home & Living', 'Kitchen'] },
  { name: 'Birthday', categories: ['Accessories', 'Clothing', 'Tech'] },
]

export const giftMoney = new Intl.NumberFormat('en-OM', {
  style: 'currency', currency: 'OMR', currencyDisplay: 'code',
})

export default function GiftBox({ products, onAdd }: {
  products: Product[]
  onAdd: (ids: number[], note: string) => string
}) {
  const [occasion, setOccasion] = useState(0)
  const [budget, setBudget] = useState('15')
  const [ids, setIds] = useState<number[]>([])
  const [note, setNote] = useState('')
  const [message, setMessage] = useState('')
  const selectedProducts = products.filter(product => ids.includes(product.id))
  const total = selectedProducts.reduce((sum, product) => sum + Math.round(product.price * 1000), 0)
  const unavailable = selectedProducts.length !== ids.length || selectedProducts.some(product => !product.inStock)
  const ceiling = Math.round(Number(budget) * 1000)

  function suggest() {
    const selected: number[] = []
    let remaining = ceiling
    for (const category of occasions[occasion].categories) {
      const product = products.find(item => item.category.name === category && item.inStock &&
        Math.round(item.price * 1000) <= remaining)
      if (product) {
        selected.push(product.id)
        remaining -= Math.round(product.price * 1000)
      }
    }
    for (const product of products) {
      if (selected.length === 3) break
      const price = Math.round(product.price * 1000)
      if (product.inStock && !selected.includes(product.id) && price <= remaining &&
          occasions[occasion].categories.includes(product.category.name)) {
        selected.push(product.id)
        remaining -= price
      }
    }
    setIds(selected)
    setMessage(selected.length ? '' : 'No gifts fit this budget. Try a different budget or choose products below.')
  }

  return (
    <section className="gift-card" aria-labelledby="gift-box">
      <h2 id="gift-box">Build a gift box</h2>
      <div className="gift-builder-layout">
        <div>
          <div className="gift-fields">
            <label>Occasion<select value={occasion} onChange={event => setOccasion(Number(event.target.value))}>
              {occasions.map((item, index) => <option key={item.name} value={index}>{item.name}</option>)}
            </select></label>
            <label>Budget (OMR)<input type="number" min="0.001" step="0.001" value={budget}
              onChange={event => setBudget(event.target.value)} /></label>
          </div>
          <button type="button" disabled={!Number.isFinite(ceiling) || ceiling <= 0} onClick={suggest}>Suggest a box</button>
          <fieldset className="gift-choices gift-box-choices">
            <legend>Choose items for your box</legend>
            {products.filter(product => product.inStock || ids.includes(product.id)).map(product =>
              <label key={product.id}>
                <input type="checkbox" checked={ids.includes(product.id)} disabled={!product.inStock && !ids.includes(product.id)}
                  onChange={event => {
                    setIds(event.target.checked ? [...ids, product.id] : ids.filter(id => id !== product.id))
                    setMessage('')
                  }} />
                <GiftProductPhoto product={product} />
                {product.name} <span className="gift-product-price">{formatProductPrice(product)}{!product.inStock && ' · Out of stock'}</span>
              </label>
            )}
          </fieldset>
          <label>Gift message (optional)<textarea value={note} maxLength={300}
            onChange={event => setNote(event.target.value)} /></label>
        </div>
        <div className="gift-builder-summary">
          <section className="gift-box-preview" aria-labelledby="gift-box-preview">
            <h3 id="gift-box-preview">Your gift box</h3>
            {selectedProducts.length ? <ul>
              {selectedProducts.map(product => <li key={product.id}>
                <GiftProductPhoto product={product} />
                <span>{product.name}{!product.inStock && ' · Out of stock'}</span>
                <span>{formatProductPrice(product)}</span>
              </li>)}
            </ul> : <p>Choose items or select Suggest a box to see your gift here.</p>}
            <div className="gift-box-total" aria-live="polite">
              <span>Total before delivery</span>
              <strong>{giftMoney.format(total / 1000)}</strong>
            </div>
          </section>
          {unavailable && <p role="status">Some selected items are unavailable. Review your choices or suggest a new box.</p>}
          {total > ceiling && <p role="status">This box is over budget.</p>}
          <button type="button" disabled={!ids.length || unavailable || total > ceiling}
            onClick={() => setMessage(onAdd(ids, note.trim()))}>Add box to cart</button>
          {message && <p role="status">{message}</p>}
        </div>
      </div>
    </section>
  )
}

function GiftProductPhoto({ product }: { product: Product }) {
  const url = product.images[0]?.url
  const [brokenUrl, setBrokenUrl] = useState<string>()
  return url && url !== brokenUrl
    ? <img className="gift-product-photo" src={url} alt="" loading="lazy" onError={() => setBrokenUrl(url)} />
    : <span className="gift-product-photo gift-product-placeholder" aria-hidden="true">No photo</span>
}
