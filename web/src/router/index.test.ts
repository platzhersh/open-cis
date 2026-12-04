import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import router from './index'
import { useAuthStore } from '@/stores/auth'
import { api, ApiRequestError } from '@/lib/api'

vi.mock('@/lib/api', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/api')>()),
  api: { get: vi.fn() },
}))

// The guard is what is under test, so keep the lazily loaded pages trivial
const page = { default: { template: '<div />' } }
vi.mock('@/pages/auth/LoginPage.vue', () => page)
vi.mock('@/pages/auth/AuthCallbackPage.vue', () => page)
vi.mock('@/pages/DashboardPage.vue', () => page)
vi.mock('@/pages/patients/PatientListPage.vue', () => page)
vi.mock('@/pages/patients/PatientDetailPage.vue', () => page)
vi.mock('@/pages/encounters/EncounterListPage.vue', () => page)
vi.mock('@/pages/encounters/EncounterDetailPage.vue', () => page)
vi.mock('@/pages/SystemInfoPage.vue', () => page)

const me = { id: 'u1', email: 'u@x', name: 'U', role: 'CLINICIAN' as const }

async function go(path: string) {
  await router.push(path)
  return router.currentRoute.value.fullPath
}

describe('router', () => {
  beforeEach(async () => {
    setActivePinia(createPinia())
    localStorage.clear()
    vi.mocked(api.get).mockReset()
    await router.push('/login') // public, so always allowed: gives every test a known start
  })

  describe('routes', () => {
    it.each([
      ['/login', 'login'],
      ['/auth/callback', 'auth-callback'],
      ['/', 'dashboard'],
      ['/patients', 'patients'],
      ['/patients/p-1', 'patient-detail'],
      ['/encounters', 'encounters'],
      ['/encounters/e-1', 'encounter-detail'],
      ['/system', 'system'],
    ])('resolves %s to %s', (path, name) => {
      expect(router.resolve(path).name).toBe(name)
    })

    it('passes the id param to the detail routes', () => {
      expect(router.resolve('/patients/p-1').params.id).toBe('p-1')
      expect(router.resolve('/encounters/e-1').params.id).toBe('e-1')
    })

    it('marks only the login and callback routes as public', () => {
      const publicNames = router
        .getRoutes()
        .filter((r) => r.meta.public)
        .map((r) => r.name)
      expect(publicNames.sort()).toEqual(['auth-callback', 'login'])
    })
  })

  describe('guard', () => {
    it('lets unauthenticated users open public routes without fetching the profile', async () => {
      expect(await go('/auth/callback')).toBe('/auth/callback')
      expect(api.get).not.toHaveBeenCalled()
    })

    it('redirects unauthenticated users to /login', async () => {
      expect(await go('/patients')).toBe('/login')
      expect(api.get).not.toHaveBeenCalled()
    })

    it('loads the profile for a token without a user, then allows navigation', async () => {
      useAuthStore().setToken('tok')
      vi.mocked(api.get).mockResolvedValue(me)
      expect(await go('/patients')).toBe('/patients')
      expect(api.get).toHaveBeenCalledWith('/api/auth/me')
      expect(useAuthStore().user).toEqual(me)
    })

    it('does not refetch the profile when the user is already loaded', async () => {
      const auth = useAuthStore()
      auth.setToken('tok')
      auth.user = me
      expect(await go('/system')).toBe('/system')
      expect(api.get).not.toHaveBeenCalled()
    })

    it('redirects to /login and clears the token when the profile is rejected', async () => {
      const auth = useAuthStore()
      auth.setToken('stale')
      vi.mocked(api.get).mockRejectedValue(new ApiRequestError(401, { error: 'internal_error', message: 'Unauthorized' }))
      expect(await go('/patients')).toBe('/login')
      expect(auth.isAuthenticated).toBe(false)
      expect(localStorage.getItem('oidc_token')).toBeNull()
    })

    it('allows navigation and keeps the token on a network or server error', async () => {
      const auth = useAuthStore()
      auth.setToken('tok')
      vi.mocked(api.get).mockRejectedValue(new ApiRequestError(500, { error: 'internal_error', message: 'Server error' }))
      expect(await go('/patients')).toBe('/patients')
      expect(auth.isAuthenticated).toBe(true)
    })

    it('protects nested routes too', async () => {
      expect(await go('/encounters/e-1')).toBe('/login')
    })
  })
})
