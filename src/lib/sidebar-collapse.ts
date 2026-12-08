const KEY = 'bdb.sidebar-collapsed.v1'

/** Tailwind's `md` breakpoint (768px): the rail starts collapsed below it. */
const NARROW_QUERY = '(max-width: 767px)'

/**
 * Sidebar collapse is a per-device UI preference, so it lives in
 * localStorage rather than the URL. localStorage throws under file:// and in
 * sandboxed frames, so failures are swallowed and the rail stays expanded.
 * Returns null when the user has not chosen yet.
 */
export function getStoredSidebarCollapsed(): boolean | null {
  try {
    const value = localStorage.getItem(KEY)
    return value === null ? null : value === '1'
  } catch {
    return null
  }
}

export function setStoredSidebarCollapsed(value: boolean): void {
  try {
    localStorage.setItem(KEY, value ? '1' : '0')
  } catch {
    // Ignore: collapse state is a convenience, not a requirement.
  }
}

/**
 * The stored choice wins; without one the rail starts collapsed on a phone
 * (below md) and expanded everywhere else.
 */
export function initialSidebarCollapsed(): boolean {
  const stored = getStoredSidebarCollapsed()
  if (stored !== null) return stored
  return window.matchMedia(NARROW_QUERY).matches
}
