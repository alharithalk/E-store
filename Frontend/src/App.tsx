import AdminPanel from './features/admin/AdminPanel'

export default function App() {
  if (window.location.pathname === '/admin' || window.location.pathname === '/admin/') {
    return <AdminPanel />
  }
  return (
    <main>
      <h1>E-store</h1>
      <p>The product catalog is coming soon.</p>
      <a href="/admin">Store admin</a>
    </main>
  )
}
