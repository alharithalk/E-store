import { useEffect, useRef, useState } from 'react'

export default function AddToCartButton({ quantity, disabled, type = 'button', onClick }: {
  quantity: number
  disabled: boolean
  type?: 'button' | 'submit'
  onClick?: () => void
}) {
  const previousQuantity = useRef(quantity)
  const [addedQuantity, setAddedQuantity] = useState<number>()

  useEffect(() => {
    const increased = quantity > previousQuantity.current
    previousQuantity.current = quantity
    if (!increased) return
    setAddedQuantity(quantity)
    const timeout = window.setTimeout(() => setAddedQuantity(undefined), 1050)
    return () => window.clearTimeout(timeout)
  }, [quantity])

  const added = addedQuantity === quantity
  const label = quantity ? 'Add another' : 'Add to cart'
  return <>
    <button className="add-to-cart-button" type={type} disabled={disabled} onClick={onClick}
      aria-label={quantity ? `${label} (${quantity} in cart)` : label} data-added={added}>
      <span className="add-to-cart-icon" aria-hidden="true" key={added ? quantity : 'bag'}>
        <span className={added ? 'add-to-cart-check' : 'add-to-cart-bag'} />
      </span>
      <span className="add-to-cart-text" aria-hidden="true">{added ? 'Added' : label}</span>
      {quantity > 0 && <span className="add-to-cart-count" aria-hidden="true">{quantity}</span>}
    </button>
    <span className="add-to-cart-status" role="status">{added ? `Added to cart. ${quantity} in cart.` : ''}</span>
  </>
}
