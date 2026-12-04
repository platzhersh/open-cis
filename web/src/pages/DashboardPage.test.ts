import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import DashboardPage from './DashboardPage.vue'
import { usePatientContextStore } from '@/stores/patientContext'

function mountPage() {
  const router = createRouter({ history: createMemoryHistory(), routes: [
      { path: '/', component: DashboardPage },
      { path: '/patients', component: DashboardPage },
      { path: '/patients/:id', component: DashboardPage },
      { path: '/encounters', component: DashboardPage },
    ] })
  return mount(DashboardPage, { global: { plugins: [router] } })
}

describe('DashboardPage', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('shows the heading and welcome text', () => {
    const w = mountPage()
    expect(w.get('h1').text()).toBe('Dashboard')
    expect(w.text()).toContain('Welcome to Open CIS')
  })

  it('links to patients and encounters, each with an icon', () => {
    const w = mountPage()
    const links = w.findAll('a')
    expect(links.map((a) => a.attributes('href'))).toEqual(['/patients', '/encounters'])
    links.forEach((a) => expect(a.find('svg').exists()).toBe(true))
  })

  it('no longer shows the dead-end Observations tile', () => {
    expect(mountPage().text()).not.toContain('Observations')
  })

  it('opens the patient search from the Find patient tile', async () => {
    const w = mountPage()
    await w.get('[data-test="find-patient"]').trigger('click')
    expect(usePatientContextStore().searchOpen).toBe(true)
  })

  it('lists open patients for quick resume, only when there are some', async () => {
    expect(mountPage().find('[data-test="open-patients"]').exists()).toBe(false)
    usePatientContextStore().open({ id: 'p1', mrn: 'M1', given_name: 'Ada', family_name: 'Lovelace', birth_date: null })
    const w = mountPage()
    const section = w.get('[data-test="open-patients"]')
    expect(section.text()).toContain('Ada Lovelace')
    expect(section.get('a').attributes('href')).toBe('/patients/p1')
  })
})
