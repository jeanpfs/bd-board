import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  initialSidebarCollapsed,
  setStoredSidebarCollapsed,
} from './sidebar-collapse'

function memoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value)
    },
    removeItem: (key) => {
      store.delete(key)
    },
    clear: () => store.clear(),
    key: () => null,
    get length() {
      return store.size
    },
  }
}

function stubViewport(narrow: boolean) {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('window', {
    matchMedia: (query: string) => ({
      matches: query === '(max-width: 767px)' ? narrow : false,
    }),
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('initialSidebarCollapsed', () => {
  it('starts collapsed below md when the user never chose', () => {
    stubViewport(true)
    expect(initialSidebarCollapsed()).toBe(true)
  })

  it('starts expanded at md and up when the user never chose', () => {
    stubViewport(false)
    expect(initialSidebarCollapsed()).toBe(false)
  })

  it('remembers an explicit expand on a narrow screen', () => {
    stubViewport(true)
    setStoredSidebarCollapsed(false)
    expect(initialSidebarCollapsed()).toBe(false)
  })

  it('remembers an explicit collapse on a wide screen', () => {
    stubViewport(false)
    setStoredSidebarCollapsed(true)
    expect(initialSidebarCollapsed()).toBe(true)
  })

  it('falls back to the viewport when storage throws', () => {
    stubViewport(true)
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied')
      },
    })
    expect(initialSidebarCollapsed()).toBe(true)
  })
})
