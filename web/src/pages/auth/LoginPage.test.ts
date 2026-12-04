import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import LoginPage from './LoginPage.vue'
import * as pkce from '@/lib/pkce'
import { OIDC_REDIRECT_URI } from '@/lib/oidc'

vi.mock('@/lib/pkce', () => ({
  generateCodeVerifier: vi.fn(() => 'verifier-123'),
  generateCodeChallenge: vi.fn(async () => 'challenge-456'),
}))

const location = { href: '', origin: 'http://localhost:5173' }

function signInButton(w: ReturnType<typeof mount>) {
  return w.findAll('button').find((b) => b.text().includes('Sign in with OIDC'))!
}

describe('LoginPage', () => {
  beforeEach(() => {
    location.href = ''
    vi.stubGlobal('location', location)
    sessionStorage.clear()
    vi.mocked(pkce.generateCodeVerifier).mockClear()
    vi.mocked(pkce.generateCodeChallenge).mockReset().mockResolvedValue('challenge-456')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('renders the title and sign-in button', () => {
    const w = mount(LoginPage)
    expect(w.text()).toContain('Sign in to access the Clinical Information System')
    expect(signInButton(w).attributes('disabled')).toBeUndefined()
  })

  it('stores the verifier and state, then redirects to the authorization endpoint with PKCE params', async () => {
    const w = mount(LoginPage)
    await signInButton(w).trigger('click')
    await flushPromises()

    expect(sessionStorage.getItem('oidc_code_verifier')).toBe('verifier-123')
    const state = sessionStorage.getItem('oidc_state')!
    expect(state).toMatch(/^[0-9a-f]{64}$/)

    const url = new window.URL(location.href)
    expect(url.pathname.endsWith('/auth')).toBe(true)
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code',
      client_id: 'open-cis-web',
      redirect_uri: OIDC_REDIRECT_URI,
      scope: 'openid email profile',
      code_challenge: 'challenge-456',
      code_challenge_method: 'S256',
      state,
    })
  })

  it('disables the button while redirecting', async () => {
    const w = mount(LoginPage)
    await signInButton(w).trigger('click')
    await flushPromises()
    expect(signInButton(w).attributes('disabled')).toBeDefined()
  })

  it('shows the error and re-enables the button when the challenge cannot be generated', async () => {
    vi.mocked(pkce.generateCodeChallenge).mockRejectedValue(new Error('no crypto'))
    const w = mount(LoginPage)
    await signInButton(w).trigger('click')
    await flushPromises()
    expect(w.text()).toContain('no crypto')
    expect(signInButton(w).attributes('disabled')).toBeUndefined()
    expect(location.href).toBe('')
    expect(sessionStorage.getItem('oidc_state')).toBeNull()
  })

  it('falls back to a generic message for non-Error failures', async () => {
    vi.mocked(pkce.generateCodeChallenge).mockRejectedValue('x')
    const w = mount(LoginPage)
    await signInButton(w).trigger('click')
    await flushPromises()
    expect(w.text()).toContain('Failed to start login')
  })

  it('does not show demo accounts by default', () => {
    expect(mount(LoginPage).text()).not.toContain('Demo accounts')
  })

  it('shows demo accounts in demo mode', async () => {
    vi.stubEnv('VITE_APP_MODE', 'demo')
    vi.resetModules()
    const { default: Demo } = await import('./LoginPage.vue')
    const w = mount(Demo)
    expect(w.text()).toContain('Demo accounts')
    expect(w.text()).toContain('clinician@open-cis.local')
    expect(w.text()).toContain('admin@open-cis.local')
  })
})
