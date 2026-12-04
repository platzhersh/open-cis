import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import PatientListPage from './PatientListPage.vue'
import { usePatientStore } from '@/stores/patient'
import { api } from '@/lib/api'
import type { Patient } from '@/types'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

// Wrappers are attached to document.body, so tear them down after every test
enableAutoUnmount(afterEach)

const patient = (id: string, over: Partial<Patient> = {}): Patient => ({
  id,
  mrn: `MRN-${id}`,
  ehr_id: `ehr-${id}`,
  given_name: 'Ada',
  family_name: `Lovelace${id}`,
  birth_date: '1815-12-10',
  created_at: '',
  updated_at: '',
  ...over,
})

const makeRouter = () =>
  createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: PatientListPage },
      { path: '/patients/:id', component: PatientListPage },
    ],
  })

async function mountPage() {
  const router = makeRouter()
  const w = mount(PatientListPage, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return w
}

describe('PatientListPage', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(api.get).mockReset()
    document.body.innerHTML = ''
  })

  it('fetches patients on mount', async () => {
    vi.mocked(api.get).mockResolvedValue([])
    await mountPage()
    expect(api.get).toHaveBeenCalledWith('/api/patients')
  })

  it('shows the loading state while fetching', async () => {
    vi.mocked(api.get).mockReturnValue(new Promise(() => {}))
    const w = mount(PatientListPage, { global: { plugins: [makeRouter()] } })
    await flushPromises()
    expect(w.text()).toContain('Loading patients...')
  })

  it('shows the empty state', async () => {
    vi.mocked(api.get).mockResolvedValue([])
    const w = await mountPage()
    expect(w.text()).toContain('No patients found')
    expect(w.text()).toContain('Add your first patient to get started')
  })

  it('shows the store error', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('server down'))
    const w = await mountPage()
    expect(w.text()).toContain('server down')
    expect(w.text()).not.toContain('No patients found')
  })

  it('lists patients in both the mobile and desktop layouts with detail links', async () => {
    vi.mocked(api.get).mockResolvedValue([patient('1'), patient('2', { birth_date: null })])
    const w = await mountPage()
    expect(w.findAll('tbody tr')).toHaveLength(2)
    expect(w.text()).toContain('MRN-1')
    expect(w.text()).toContain('Ada Lovelace2')
    const hrefs = w.findAll('a').map((a) => a.attributes('href'))
    expect(hrefs.filter((h) => h === '/patients/1')).toHaveLength(2)
    expect(hrefs.filter((h) => h === '/patients/2')).toHaveLength(2)
  })

  it('shows a dash when the birth date is missing', async () => {
    vi.mocked(api.get).mockResolvedValue([patient('1', { birth_date: null })])
    const w = await mountPage()
    expect(w.get('tbody tr').findAll('td')[2].text()).toBe('-')
  })

  it('opens the create dialog from the Add Patient button', async () => {
    vi.mocked(api.get).mockResolvedValue([])
    const w = await mountPage()
    expect(document.body.textContent).not.toContain('Create Patient')
    await w.findAll('button').find((b) => b.text() === 'Add Patient')!.trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('Create Patient')
  })

  it('refetches the list and closes the dialog after a patient is created', async () => {
    vi.mocked(api.get).mockResolvedValue([])
    const w = await mountPage()
    await w.findAll('button').find((b) => b.text() === 'Add Patient')!.trigger('click')
    await flushPromises()
    vi.mocked(api.get).mockClear()
    vi.mocked(api.get).mockResolvedValue([patient('9')])
    w.findComponent({ name: 'PatientCreateDialog' }).vm.$emit('created', patient('9'))
    await flushPromises()
    expect(api.get).toHaveBeenCalledWith('/api/patients')
    expect(usePatientStore().patients).toHaveLength(1)
    expect(w.text()).toContain('MRN-9')
    expect(document.body.textContent).not.toContain('Create Patient')
  })
})
