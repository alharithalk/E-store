import { useState } from 'react'
import { formatProductPrice, type Product } from './ProductDetails'

const interests = ['Anything', 'Accessories', 'Clothing', 'Home & Living', 'Kitchen', 'Stationery', 'Tech']
const occasionCategories = {
  Birthday: ['Accessories', 'Clothing', 'Tech'],
  Housewarming: ['Home & Living', 'Kitchen'],
  'New job': ['Stationery', 'Tech', 'Kitchen'],
}

export default function GiftFinder({ products }: { products: Product[] }) {
  const [interest, setInterest] = useState('Anything')
  const [occasion, setOccasion] = useState<keyof typeof occasionCategories>('Birthday')
  const [budget, setBudget] = useState('15')
  const [answers, setAnswers] = useState<{ interest: string; occasion: keyof typeof occasionCategories; budget: number }>()
  const score = (product: Product) => Number(product.category.name === answers?.interest) * 2
    + Number(answers && occasionCategories[answers.occasion].includes(product.category.name))
  const matches = answers ? products.filter(product => product.inStock && product.price <= answers.budget)
    .sort((a, b) => score(b) - score(a) || a.price - b.price || a.id - b.id).slice(0, 3) : []

  return (
    <section className="gift-card" aria-labelledby="gift-finder">
      <h2 id="gift-finder">Find a gift</h2>
      <form onSubmit={event => {
        event.preventDefault()
        setAnswers({ interest, occasion, budget: Number(budget) })
      }}>
        <label>Recipient’s interests<select value={interest} onChange={event => setInterest(event.target.value)}>
          {interests.map(item => <option key={item}>{item}</option>)}
        </select></label>
        <label>Occasion<select value={occasion} onChange={event =>
          setOccasion(event.target.value as keyof typeof occasionCategories)}>
          {Object.keys(occasionCategories).map(item => <option key={item}>{item}</option>)}
        </select></label>
        <label>Budget (OMR)<input type="number" min="0.001" step="0.001" required value={budget}
          onChange={event => setBudget(event.target.value)} /></label>
        <button>Find gifts</button>
      </form>
      {answers && (matches.length ? <ul className="gift-results">
        {matches.map(item => <li key={item.id}><a href={'/products/' + item.id}>{item.name}</a>
          <span>{formatProductPrice(item)}</span></li>)}
      </ul> : <p role="status">No in-stock gifts fit this budget.</p>)}
    </section>
  )
}
