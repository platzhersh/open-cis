import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { api } from '@/lib/api'
import type { SystemInfo } from '@/types'
import { useSystemStore } from './system'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn() },
}))

const info = (overrides: Record<string, unknown> = {}): SystemInfo =>
  ({ version: '1.0.0', ...overrides }) as unknown as SystemInfo

describe('system store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(api.get).mockReset()
  })

  it('starts empty', () => {
    const store = useSystemStore()
    expect(store.systemInfo).toBeNull()
    expect(store.loading).toBe(false)
    expect(store.error).toBeNull()
  })

  it('fetchSystemInfo stores the response from /api/system', async () => {
    vi.mocked(api.get).mockResolvedValue(info())
    const store = useSystemStore()
    await store.fetchSystemInfo()
    expect(api.get).toHaveBeenCalledWith('/api/system')
    expect(store.systemInfo).toEqual(info())
    expect(store.error).toBeNull()
    expect(store.loading).toBe(false)
  })

  it('sets loading while the request is in flight', async () => {
    let resolve!: (v: SystemInfo) => void
    vi.mocked(api.get).mockReturnValue(new Promise<SystemInfo>((r) => (resolve = r)))
    const store = useSystemStore()
    const pending = store.fetchSystemInfo()
    expect(store.loading).toBe(true)
    resolve(info())
    await pending
    expect(store.loading).toBe(false)
  })

  it('records the error message and resets loading on failure', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('boom'))
    const store = useSystemStore()
    await store.fetchSystemInfo()
    expect(store.error).toBe('boom')
    expect(store.loading).toBe(false)
    expect(store.systemInfo).toBeNull()
  })

  it('uses a fallback message for non-Error rejections', async () => {
    vi.mocked(api.get).mockRejectedValue('nope')
    const store = useSystemStore()
    await store.fetchSystemInfo()
    expect(store.error).toBe('Failed to fetch system info')
  })

  it('clears a previous error on the next fetch', async () => {
    const store = useSystemStore()
    vi.mocked(api.get).mockRejectedValueOnce(new Error('boom'))
    await store.fetchSystemInfo()
    vi.mocked(api.get).mockResolvedValueOnce(info())
    await store.fetchSystemInfo()
    expect(store.error).toBeNull()
  })

  it('keeps the last good systemInfo when a refresh fails', async () => {
    const store = useSystemStore()
    vi.mocked(api.get).mockResolvedValueOnce(info({ version: '1.0.0' }))
    await store.fetchSystemInfo()
    vi.mocked(api.get).mockRejectedValueOnce(new Error('down'))
    await store.fetchSystemInfo()
    expect(store.systemInfo).toEqual(info({ version: '1.0.0' }))
    expect(store.error).toBe('down')
  })
})
