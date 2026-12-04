import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { ApiRequestError, api } from '@/lib/api'
import { useAuthStore, type CurrentUser } from './auth'

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  return { ...actual, api: { get: vi.fn() } }
})

const user = (role: CurrentUser['role']): CurrentUser => ({
  id: '1',
  email: 'a@b.c',
  name: 'A',
  role,
})

describe('auth store', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.mocked(api.get).mockReset()
  })

  it('restores the token from localStorage', () => {
    localStorage.setItem('oidc_token', 'tok')
    setActivePinia(createPinia())
    expect(useAuthStore().isAuthenticated).toBe(true)
  })

  it('setToken persists and clearAuth removes it', () => {
    const store = useAuthStore()
    store.setToken('tok')
    expect(localStorage.getItem('oidc_token')).toBe('tok')
    expect(store.isAuthenticated).toBe(true)
    store.clearAuth()
    expect(localStorage.getItem('oidc_token')).toBeNull()
    expect(store.isAuthenticated).toBe(false)
    expect(store.user).toBeNull()
  })

  it.each([
    ['ADMIN', true, true],
    ['CLINICIAN', false, true],
    ['NURSE', false, true],
    ['READONLY', false, false],
  ] as const)('role %s: isAdmin=%s canWrite=%s', async (role, isAdmin, canWrite) => {
    vi.mocked(api.get).mockResolvedValue(user(role))
    const store = useAuthStore()
    await store.fetchMe()
    expect(store.isAdmin).toBe(isAdmin)
    expect(store.canWrite).toBe(canWrite)
  })

  it('canWrite is false before the user is loaded', () => {
    expect(useAuthStore().canWrite).toBe(false)
  })

  it('fetchMe returns true and stores the user on success', async () => {
    vi.mocked(api.get).mockResolvedValue(user('NURSE'))
    const store = useAuthStore()
    await expect(store.fetchMe()).resolves.toBe(true)
    expect(store.user?.role).toBe('NURSE')
  })

  it.each([401, 403])('fetchMe clears auth and returns false on %i', async (status) => {
    vi.mocked(api.get).mockRejectedValue(
      new ApiRequestError(status, { error: 'internal_error', message: 'nope' }),
    )
    const store = useAuthStore()
    store.setToken('tok')
    await expect(store.fetchMe()).resolves.toBe(false)
    expect(store.isAuthenticated).toBe(false)
  })

  it('fetchMe keeps the token and rethrows on server errors', async () => {
    vi.mocked(api.get).mockRejectedValue(
      new ApiRequestError(500, { error: 'internal_error', message: 'down' }),
    )
    const store = useAuthStore()
    store.setToken('tok')
    await expect(store.fetchMe()).rejects.toThrow('down')
    expect(store.isAuthenticated).toBe(true)
  })
})
