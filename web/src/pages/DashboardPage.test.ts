import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import DashboardPage from './DashboardPage.vue'

function mountPage() {
  const router = createRouter({ history: createMemoryHistory(), routes: [
      { path: '/', component: DashboardPage },
      { path: '/patients', component: DashboardPage },
      { path: '/encounters', component: DashboardPage },
    ] })
  return mount(DashboardPage, { global: { plugins: [router] } })
}

describe('DashboardPage', () => {
  it('shows the heading and welcome text', () => {
    const w = mountPage()
    expect(w.get('h1').text()).toBe('Dashboard')
    expect(w.text()).toContain('Welcome to Open CIS')
  })

  it('links to patients and encounters', () => {
    const hrefs = mountPage().findAll('a').map((a) => a.attributes('href'))
    expect(hrefs).toEqual(['/patients', '/encounters'])
  })

  it('shows observations as coming soon without a link', () => {
    const w = mountPage()
    expect(w.text()).toContain('Observations')
    expect(w.text()).toContain('(Coming soon)')
  })
})
