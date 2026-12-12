import type { Product } from './ProductDetails'

const spots = [
  { photo: '/demo/catalog/ceramic-mug.jpg', position: 'gift-spot-mug' },
  { photo: '/demo/catalog/a5-notebook.jpg', position: 'gift-spot-notebook' },
]

export default function GiftScene({ products }: { products: Product[] }) {
  const links = spots.flatMap(spot => {
    const product = products.find(item => item.images.some(image => image.url === spot.photo))
    return product ? [{ ...spot, product }] : []
  })
  if (!links.length) return null

  return (
    <section className="gift-card gift-scene-card" aria-labelledby="gift-scene">
      <h2 id="gift-scene">Shop the scene</h2>
      <div className="gift-scene">
        <img src="/store-hero.jpg" alt="Ceramic mug and green notebook" />
        {links.map(({ product, position }) => (
          <a key={product.id} className={'gift-spot ' + position} href={'/products/' + product.id}>
            {product.name}
          </a>
        ))}
      </div>
    </section>
  )
}
