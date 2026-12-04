import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import EncounterListPage from './EncounterListPage.vue'
import { api } from '@/lib/api'
import type { Encounter, Patient } from '@/types'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const DialogStub = defineComponent({
  name: 'EncounterCreateDialog',
  props: { open: Boolean },
  emits: ['close', 'created'],
  setup: () => () => h('div', { 'data-test': 'create-dialog' }),
})

const patient = (id: string, given: string, family: string): Patient =>
  ({ id, mrn: `MRN-${id}`, ehr_id: 'e', given_name: given, family_name: family, birth_date: null, created_at: '', updated_at: '' })

const encounter = (id: string, over: Partial<Encounter> = {}): Encounter => ({
  id,
  patient_id: 'p-1',
  type: 'ambulatory',
  status: 'planned',
  start_time: '2026-03-10T12:00:00Z',
  end_time: null,
  reason: null,
  provider_name: null,
  location: null,
  created_at: '',
  updated_at: '',
  ...over,
})

function mockServer(encounters: Encounter[] | Error, patients: Patient[] = [patient('p-1', 'Ada', 'Lovelace')]) {
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url === '/api/encounters') {
      if (encounters instanceof Error) throw encounters
      return encounters
    }
    if (url === '/api/patients') return patients
    throw new Error(`unexpected ${url}`)
  })
}

async function mountPage() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: EncounterListPage },
      { path: '/encounters/:id', component: { template: '<div />' } },
      { path: '/patients/:id', component: { template: '<div />' } },
    ],
  })
  const push = vi.spyOn(router, 'push')
  const wrapper = mount(EncounterListPage, {
    global: { plugins: [router], stubs: { EncounterCreateDialog: DialogStub } },
  })
  await flushPromises()
  return { wrapper, push }
}

describe('EncounterListPage', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(api.get).mockReset()
  })

  it('fetches encounters and patients on mount', async () => {
    mockServer([])
    await mountPage()
    const urls = vi.mocked(api.get).mock.calls.map((c) => c[0])
    expect(urls).toContain('/api/encounters')
    expect(urls).toContain('/api/patients')
  })

  it('shows the loading state', async () => {
    vi.mocked(api.get).mockReturnValue(new Promise(() => {}))
    const { wrapper } = await mountPage()
    expect(wrapper.text()).toContain('Loading encounters...')
  })

  it('shows the store error', async () => {
    mockServer(new Error('encounters failed'))
    const { wrapper } = await mountPage()
    expect(wrapper.text()).toContain('encounters failed')
  })

  it('shows the empty state', async () => {
    mockServer([])
    const { wrapper } = await mountPage()
    expect(wrapper.text()).toContain('No encounters found')
    expect(wrapper.text()).toContain('Create your first encounter to get started')
  })

  describe('rows', () => {
    it('shows the patient name, type, status and start time', async () => {
      mockServer([encounter('1', { type: 'emergency', status: 'in-progress' })])
      const { wrapper } = await mountPage()
      const cells = wrapper.get('tbody tr').findAll('td')
      expect(cells[0].text()).toBe('Ada Lovelace')
      expect(cells[1].text()).toBe('Emergency')
      expect(cells[2].text()).toBe('In Progress')
      expect(cells[3].text()).toMatch(/Mar \d+, 2026/)
    })

    it('shows "Unknown Patient" when the patient is not in the list', async () => {
      mockServer([encounter('1', { patient_id: 'missing' })])
      const { wrapper } = await mountPage()
      expect(wrapper.get('tbody tr').findAll('td')[0].text()).toBe('Unknown Patient')
    })

    it('shows provider and location, or dashes when missing', async () => {
      mockServer([
        encounter('1', { provider_name: 'Dr. Who', location: 'Ward 7' }),
        encounter('2'),
      ])
      const { wrapper } = await mountPage()
      const [a, b] = wrapper.findAll('tbody tr')
      expect(a.findAll('td')[4].text()).toBe('Dr. Who')
      expect(a.findAll('td')[5].text()).toBe('Ward 7')
      expect(b.findAll('td')[4].text()).toBe('-')
      expect(b.findAll('td')[5].text()).toBe('-')
    })

    it.each([
      ['ambulatory', 'Ambulatory'],
      ['emergency', 'Emergency'],
      ['inpatient', 'Inpatient'],
      ['virtual', 'Virtual'],
      ['home', 'Home'],
      ['field', 'Field'],
    ] as const)('labels type %s as %s', async (type, label) => {
      mockServer([encounter('1', { type })])
      const { wrapper } = await mountPage()
      expect(wrapper.get('tbody tr').findAll('td')[1].text()).toBe(label)
    })

    it.each([
      ['planned', 'Planned'],
      ['in-progress', 'In Progress'],
      ['finished', 'Finished'],
      ['cancelled', 'Cancelled'],
    ] as const)('labels status %s as %s', async (status, label) => {
      mockServer([encounter('1', { status })])
      const { wrapper } = await mountPage()
      expect(wrapper.get('tbody tr').findAll('td')[2].text()).toBe(label)
    })

    it('renders each encounter in both the mobile and desktop layouts', async () => {
      mockServer([encounter('1'), encounter('2', { provider_name: 'Dr. Who' })])
      const { wrapper } = await mountPage()
      expect(wrapper.findAll('tbody tr')).toHaveLength(2)
      expect(wrapper.findAll('.md\\:hidden > div')).toHaveLength(2)
      expect(wrapper.get('.md\\:hidden').text()).toContain('Dr. Who')
    })
  })

  describe('navigation', () => {
    it('opens the encounter when a row is clicked', async () => {
      mockServer([encounter('abc')])
      const { wrapper, push } = await mountPage()
      await wrapper.get('tbody tr').trigger('click')
      expect(push).toHaveBeenCalledWith('/encounters/abc')
    })

    it('opens the encounter from the View button without double navigation', async () => {
      mockServer([encounter('abc')])
      const { wrapper, push } = await mountPage()
      await wrapper.findAll('tbody button').find((b) => b.text() === 'View')!.trigger('click')
      expect(push).toHaveBeenCalledTimes(1)
      expect(push).toHaveBeenCalledWith('/encounters/abc')
    })

    it('opens the patient from the name link without opening the encounter', async () => {
      mockServer([encounter('abc', { patient_id: 'p-1' })])
      const { wrapper, push } = await mountPage()
      await wrapper.get('tbody tr td button').trigger('click')
      expect(push).toHaveBeenCalledTimes(1)
      expect(push).toHaveBeenCalledWith('/patients/p-1')
    })

    it('supports the same navigation from the mobile cards', async () => {
      mockServer([encounter('abc')])
      const { wrapper, push } = await mountPage()
      const card = wrapper.get('.md\\:hidden > div')
      await card.get('button').trigger('click')
      expect(push).toHaveBeenLastCalledWith('/patients/p-1')
      await card.trigger('click')
      expect(push).toHaveBeenLastCalledWith('/encounters/abc')
    })
  })

  describe('create dialog', () => {
    it('opens from New Encounter', async () => {
      mockServer([])
      const { wrapper } = await mountPage()
      expect(wrapper.findComponent(DialogStub).props('open')).toBe(false)
      await wrapper.findAll('button').find((b) => b.text().includes('New Encounter'))!.trigger('click')
      expect(wrapper.findComponent(DialogStub).props('open')).toBe(true)
    })

    it('closes on close', async () => {
      mockServer([])
      const { wrapper } = await mountPage()
      await wrapper.findAll('button').find((b) => b.text().includes('New Encounter'))!.trigger('click')
      wrapper.findComponent(DialogStub).vm.$emit('close')
      await flushPromises()
      expect(wrapper.findComponent(DialogStub).props('open')).toBe(false)
    })

    it('closes and refetches the encounters when one is created', async () => {
      mockServer([])
      const { wrapper } = await mountPage()
      await wrapper.findAll('button').find((b) => b.text().includes('New Encounter'))!.trigger('click')
      vi.mocked(api.get).mockClear()
      mockServer([encounter('new')])
      wrapper.findComponent(DialogStub).vm.$emit('created')
      await flushPromises()
      expect(wrapper.findComponent(DialogStub).props('open')).toBe(false)
      expect(api.get).toHaveBeenCalledWith('/api/encounters', undefined)
      expect(wrapper.findAll('tbody tr')).toHaveLength(1)
    })
  })
})
