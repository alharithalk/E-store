import AdminPanel from './features/admin/AdminPanel'
import Storefront from './features/catalog/Storefront'
import TrackOrder from './features/orders/TrackOrder'

export default function App() {
  if (window.location.pathname === '/admin' || window.location.pathname === '/admin/') {
    return <AdminPanel />
  }
  if (window.location.pathname.replace(/\/$/, '') === '/track-order') return <TrackOrder />
  return <Storefront />
}
