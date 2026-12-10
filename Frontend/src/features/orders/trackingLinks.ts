const trackingKey = 'store.order-tracking'
const tokenPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isTrackingToken = (value: unknown): value is string =>
  typeof value === 'string' && tokenPattern.test(value)

export function savedTrackingTokens(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(trackingKey) ?? '[]')
    return Array.isArray(stored) ? stored.filter(isTrackingToken).slice(0, 50) : []
  } catch {
    return []
  }
}

export function saveTrackingToken(token: string) {
  try {
    const tokens = [token, ...savedTrackingTokens().filter(saved => saved !== token)].slice(0, 50)
    localStorage.setItem(trackingKey, JSON.stringify(tokens))
  } catch {
    // Checkout still supplies the private link when browser storage is unavailable.
  }
}

export function trackingUrl(token: string) {
  return '/track-order#' + token
}
