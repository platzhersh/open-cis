import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import AuthCallbackPage from './AuthCallbackPage.vue'
import { useAuthStore } from '@/stores/auth'
import { exchangeCodeForToken } from '@/lib/oidc'

vi.mock('@/lib/oidc', () => ({ exchangeCodeForToken: vi.fn() }))
vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn() },
  ApiRequestError: class extends Error {},
}))

const Stub = { template: '<div />' }

async function mountAt(query: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Stub },
      { path: '/login', component: Stub },
      { path: '/auth/callback', component: AuthCallbackPage },
    ],
  })
  await router.push(`/auth/callback${query}`)
  await router.isReady()
  const replace = vi.spyOn(router, 'replace')
  const wrapper = mount(AuthCallbackPage, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router, replace }
}

describe('AuthCallbackPage', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    sessionStorage.clear()
    localStorage.clear()
    vi.mocked(exchangeCodeForToken).mockReset()
  })

  function seedSession(state = 's1', verifier = 'v1') {
    sessionStorage.setItem('oidc_state', state)
    sessionStorage.setItem('oidc_code_verifier', verifier)
  }

  it('shows an error when no authorization code was returned', async () => {
    seedSession()
    const { wrapper } = await mountAt('?state=s1')
    expect(wrapper.text()).toContain('No authorization code received')
    expect(exchangeCodeForToken).not.toHaveBeenCalled()
    expect(sessionStorage.getItem('oidc_state')).toBeNull()
    expect(sessionStorage.getItem('oidc_code_verifier')).toBeNull()
  })

  it('shows an error when the stored verifier is gone', async () => {
    sessionStorage.setItem('oidc_state', 's1')
    const { wrapper } = await mountAt('?code=abc&state=s1')
    expect(wrapper.text()).toContain('Login session expired')
    expect(exchangeCodeForToken).not.toHaveBeenCalled()
  })

  it('rejects a mismatched state as a possible CSRF attack', async () => {
    seedSession('expected')
    const { wrapper } = await mountAt('?code=abc&state=forged')
    expect(wrapper.text()).toContain('Invalid state parameter')
    expect(exchangeCodeForToken).not.toHaveBeenCalled()
    expect(sessionStorage.getItem('oidc_code_verifier')).toBeNull()
  })

  it('rejects a missing saved state', async () => {
    sessionStorage.setItem('oidc_code_verifier', 'v1')
    const { wrapper } = await mountAt('?code=abc&state=s1')
    expect(wrapper.text()).toContain('Invalid state parameter')
  })

  it('exchanges the code, stores the token, loads the user and redirects home', async () => {
    seedSession()
    vi.mocked(exchangeCodeForToken).mockResolvedValue('tok-1')
    const fetchMe = vi.spyOn(useAuthStore(), 'fetchMe').mockResolvedValue(true)
    const { replace } = await mountAt('?code=abc&state=s1')

    expect(exchangeCodeForToken).toHaveBeenCalledWith('abc', 'v1')
    expect(localStorage.getItem('oidc_token')).toBe('tok-1')
    expect(fetchMe).toHaveBeenCalled()
    expect(replace).toHaveBeenCalledWith('/')
    expect(sessionStorage.getItem('oidc_state')).toBeNull()
    expect(sessionStorage.getItem('oidc_code_verifier')).toBeNull()
  })

  it('shows an error and does not redirect when the profile cannot be loaded', async () => {
    seedSession()
    vi.mocked(exchangeCodeForToken).mockResolvedValue('tok-1')
    vi.spyOn(useAuthStore(), 'fetchMe').mockResolvedValue(false)
    const { wrapper, replace } = await mountAt('?code=abc&state=s1')
    expect(wrapper.text()).toContain('Failed to load user profile')
    expect(replace).not.toHaveBeenCalled()
  })

  it('shows the exchange error and a link back to login', async () => {
    seedSession()
    vi.mocked(exchangeCodeForToken).mockRejectedValue(new Error('Token exchange failed: 400'))
    const { wrapper } = await mountAt('?code=abc&state=s1')
    expect(wrapper.text()).toContain('Token exchange failed: 400')
    expect(wrapper.get('a').attributes('href')).toBe('/login')
    expect(sessionStorage.getItem('oidc_code_verifier')).toBeNull()
  })

  it('uses a generic message for non-Error failures', async () => {
    seedSession()
    vi.mocked(exchangeCodeForToken).mockRejectedValue('x')
    const { wrapper } = await mountAt('?code=abc&state=s1')
    expect(wrapper.text()).toContain('Authentication failed')
  })

  it('shows the progress message while the exchange is pending', async () => {
    seedSession()
    vi.mocked(exchangeCodeForToken).mockReturnValue(new Promise(() => {}))
    const { wrapper } = await mountAt('?code=abc&state=s1')
    expect(wrapper.text()).toContain('Completing sign in...')
  })
})
