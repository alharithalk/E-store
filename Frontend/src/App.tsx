import AdminPanel from './features/admin/AdminPanel'
import Storefront from './features/catalog/Storefront'

export default function App() {
  if (window.location.pathname === '/admin' || window.location.pathname === '/admin/') {
    return <AdminPanel />
  }
  return <Storefront />
}
