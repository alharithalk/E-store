import { useState } from 'react'
import { formatProductPrice, type Product } from './ProductDetails'

function sharedIds() {
  const value = new URLSearchParams(window.location.hash.slice(1)).get('list')
  return Array.from(new Set((value ?? '').split(',').filter(id => /^[1-9]\d*$/.test(id)).slice(0, 50).map(Number)))
}

export default function GiftWishlist({ products }: { products: Product[] }) {
  const [shared] = useState(sharedIds)
  const [ids, setIds] = useState(shared)
  const [message, setMessage] = useState('')
  const [editing, setEditing] = useState(shared.length === 0)
  const items = products.filter(product => ids.includes(product.id))
  const url = new URL('/gifts', window.location.origin)
  if (items.length) url.hash = 'list=' + items.map(item => item.id).join(',')

  return (
    <section className="gift-card" aria-labelledby="gift-wishlist">
      <h2 id="gift-wishlist">{editing ? 'Create a wishlist' : 'Shared wishlist'}</h2>
      {editing ? <>
        <fieldset className="gift-choices">
          <legend>Choose up to 50 products to share</legend>
          {products.map(product => <label key={product.id}>
            <input type="checkbox" checked={ids.includes(product.id)}
              disabled={ids.length >= 50 && !ids.includes(product.id)} onChange={event => {
                setIds(event.target.checked ? [...ids, product.id] : ids.filter(id => id !== product.id))
                setMessage('')
              }} />
            {product.name}
          </label>)}
        </fieldset>
        {items.length > 0 && <>
          <label>Share link<input value={url.href} readOnly onFocus={event => event.target.select()} /></label>
          <button type="button" onClick={async () => {
            try {
              await navigator.clipboard.writeText(url.href)
              setMessage('Link copied.')
            } catch {
              setMessage('Select and copy the share link above.')
            }
          }}>Copy wishlist link</button>
        </>}
        {message && <p role="status">{message}</p>}
      </> : <>
        {items.length ? <ul className="gift-results">{items.map(item => <li key={item.id}>
          <a href={'/products/' + item.id}>{item.name}</a>
          <span>{item.inStock ? formatProductPrice(item) : 'Out of stock'}</span>
        </li>)}</ul> : <p>These wishlist products are no longer available.</p>}
        <button type="button" onClick={() => setEditing(true)}>Make my own list</button>
      </>}
    </section>
  )
}
