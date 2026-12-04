/* global __APP_VERSION__ */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import App from './App.vue'
import { useAuthStore } from '@/stores/auth'

vi.mock('@/lib/api', () => ({ api: { get: vi.fn() }, ApiRequestError: class extends Error {} }))

const Stub = { template: '<div data-test="page">page</div>' }

function matchMedia(dark: boolean) {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: dark })))
}

async function mountApp(path = '/', { authed = true } = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', component: Stub, meta: { public: true } },
      { path: '/', component: Stub },
      { path: '/patients', component: Stub },
      { path: '/encounters', component: Stub },
      { path: '/system', component: Stub },
    ],
  })
  const auth = useAuthStore()
  if (authed) auth.setToken('tok')
  await router.push(path)
  await router.isReady()
  const wrapper = mount(App, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router, auth }
}

const themeButton = (w: ReturnType<typeof mount>) =>
  w.findAll('button').find((b) => b.attributes('title')?.includes('mode'))!
const signOut = (w: ReturnType<typeof mount>) =>
  w.findAll('button').find((b) => b.attributes('title') === 'Sign out')

describe('App', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    document.documentElement.classList.remove('dark')
    matchMedia(false)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    document.documentElement.classList.remove('dark')
  })

  describe('navigation chrome', () => {
    it('shows the header with nav links on protected routes', async () => {
      const { wrapper } = await mountApp('/')
      expect(wrapper.find('header').exists()).toBe(true)
      const hrefs = wrapper.findAll('nav a').map((a) => a.attributes('href'))
      expect(hrefs).toEqual(['/', '/patients', '/encounters', '/system'])
    })

    it('hides the header on public routes', async () => {
      const { wrapper } = await mountApp('/login', { authed: false })
      expect(wrapper.find('header').exists()).toBe(false)
      expect(wrapper.find('[data-test="page"]').exists()).toBe(true)
    })

    it('renders the routed page inside a container on protected routes only', async () => {
      const protectedApp = await mountApp('/patients')
      expect(protectedApp.wrapper.get('main').classes()).toContain('container')
      const publicApp = await mountApp('/login', { authed: false })
      expect(publicApp.wrapper.get('main').classes()).not.toContain('container')
    })

    it('shows the app version and a link to the source', async () => {
      const { wrapper } = await mountApp()
      expect(wrapper.text()).toContain(`v${__APP_VERSION__}`)
      const link = wrapper.get('a[href="https://github.com/platzhersh/open-cis"]')
      expect(link.attributes('target')).toBe('_blank')
      expect(link.attributes('rel')).toContain('noopener')
    })
  })

  describe('user info', () => {
    it('shows the user name and role once loaded', async () => {
      const { wrapper, auth } = await mountApp()
      auth.user = { id: 'u', email: 'a@b', name: 'Ada Lovelace', role: 'ADMIN' }
      await flushPromises()
      expect(wrapper.text()).toContain('Ada Lovelace')
      expect(wrapper.text()).toContain('ADMIN')
    })

    it('shows no user info before the profile is loaded', async () => {
      const { wrapper } = await mountApp()
      expect(wrapper.text()).not.toContain('ADMIN')
    })
  })

  describe('sign out', () => {
    it('is offered when authenticated', async () => {
      const { wrapper } = await mountApp()
      expect(signOut(wrapper)).toBeDefined()
    })

    it('clears the session and goes to /login', async () => {
      const { wrapper, router, auth } = await mountApp()
      await signOut(wrapper)!.trigger('click')
      await flushPromises()
      expect(auth.isAuthenticated).toBe(false)
      expect(localStorage.getItem('oidc_token')).toBeNull()
      expect(router.currentRoute.value.fullPath).toBe('/login')
    })

    it('is not offered when not authenticated', async () => {
      const { wrapper } = await mountApp('/', { authed: false })
      expect(signOut(wrapper)).toBeUndefined()
    })
  })

  describe('theme', () => {
    it('defaults to light when nothing is saved and the OS prefers light', async () => {
      const { wrapper } = await mountApp()
      expect(document.documentElement.classList.contains('dark')).toBe(false)
      expect(themeButton(wrapper).attributes('title')).toBe('Switch to dark mode')
    })

    it('follows a dark OS preference when nothing is saved', async () => {
      matchMedia(true)
      const { wrapper } = await mountApp()
      expect(document.documentElement.classList.contains('dark')).toBe(true)
      expect(themeButton(wrapper).attributes('title')).toBe('Switch to light mode')
    })

    it('prefers the saved theme over the OS preference', async () => {
      matchMedia(true)
      localStorage.setItem('theme', 'light')
      await mountApp()
      expect(document.documentElement.classList.contains('dark')).toBe(false)
    })

    it('applies a saved dark theme', async () => {
      localStorage.setItem('theme', 'dark')
      await mountApp()
      expect(document.documentElement.classList.contains('dark')).toBe(true)
    })

    it('toggles the dark class, the button label and the saved preference', async () => {
      const { wrapper } = await mountApp()
      await themeButton(wrapper).trigger('click')
      expect(document.documentElement.classList.contains('dark')).toBe(true)
      expect(localStorage.getItem('theme')).toBe('dark')
      expect(themeButton(wrapper).attributes('title')).toBe('Switch to light mode')

      await themeButton(wrapper).trigger('click')
      expect(document.documentElement.classList.contains('dark')).toBe(false)
      expect(localStorage.getItem('theme')).toBe('light')
      expect(themeButton(wrapper).attributes('title')).toBe('Switch to dark mode')
    })
  })
})
