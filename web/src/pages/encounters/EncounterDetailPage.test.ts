import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import EncounterDetailPage from './EncounterDetailPage.vue'
import { api } from '@/lib/api'
import type { Encounter, Patient } from '@/types'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const encounterFixture = (over: Partial<Encounter> = {}): Encounter => ({
  id: 'enc-1',
  patient_id: 'p-1',
  type: 'ambulatory',
  status: 'in-progress',
  start_time: '2026-03-10T12:00:00Z',
  end_time: null,
  reason: 'Checkup',
  provider_name: 'Dr. Who',
  location: 'Room 4',
  created_at: '2026-03-10T11:00:00Z',
  updated_at: '2026-03-10T11:30:00Z',
  ...over,
})

const patientFixture = (): Patient => ({
  id: 'p-1',
  mrn: 'MRN-001',
  ehr_id: 'ehr-1',
  given_name: 'Ada',
  family_name: 'Lovelace',
  birth_date: '1985-12-10',
  created_at: '',
  updated_at: '',
})

interface Server {
  encounter?: Encounter | Error
  patient?: Patient | Error
}

function mockServer({ encounter = encounterFixture(), patient = patientFixture() }: Server = {}) {
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url === '/api/encounters/enc-1') {
      if (encounter instanceof Error) throw encounter
      return encounter
    }
    if (url === '/api/patients/p-1') {
      if (patient instanceof Error) throw patient
      return patient
    }
    throw new Error(`unexpected GET ${url}`)
  })
}

let wrapper: VueWrapper | undefined
let router: ReturnType<typeof createRouter>
let confirmSpy: ReturnType<typeof vi.fn>

async function mountPage() {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/encounters', component: { template: '<div />' } },
      { path: '/encounters/:id', component: EncounterDetailPage },
      { path: '/patients/:id', component: { template: '<div />' } },
    ],
  })
  await router.push('/encounters/enc-1')
  await router.isReady()
  wrapper = mount(EncounterDetailPage, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

const screen = () => new DOMWrapper(document.body)
const pageText = () => document.body.textContent ?? ''
const button = (label: string) => wrapper!.findAll('button').find((b) => b.text().includes(label))!
const field = (id: string) => wrapper!.get(`#${id}`)
const valueOf = (id: string) => (field(id).element as unknown as { value: string }).value
// The page has its own "Delete Encounter" button, so take the last match: the one in the dialog
const dialogButton = (label: string) => screen().findAll('button').filter((b) => b.text() === label).at(-1)!

describe('EncounterDetailPage', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(api.get).mockReset()
    vi.mocked(api.patch).mockReset()
    vi.mocked(api.delete).mockReset()
    confirmSpy = vi.fn(() => true)
    vi.stubGlobal('confirm', confirmSpy)
    document.body.innerHTML = ''
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    vi.unstubAllGlobals()
  })

  describe('loading', () => {
    it('fetches the encounter by route id, then its patient', async () => {
      mockServer()
      await mountPage()
      const urls = vi.mocked(api.get).mock.calls.map((c) => c[0])
      expect(urls).toEqual(['/api/encounters/enc-1', '/api/patients/p-1'])
    })

    it('does not fetch the patient when the encounter cannot be loaded', async () => {
      mockServer({ encounter: new Error('Encounter not found') })
      await mountPage()
      expect(api.get).toHaveBeenCalledTimes(1)
      expect(wrapper!.text()).toContain('Encounter not found')
    })

    it('shows a loading message while loading', async () => {
      vi.mocked(api.get).mockReturnValue(new Promise(() => {}))
      await mountPage()
      expect(wrapper!.text()).toContain('Loading encounter...')
    })

    it('links back to the patient once the encounter is known', async () => {
      mockServer()
      await mountPage()
      const back = wrapper!.findAll('a').find((a) => a.text().includes('Back to'))!
      expect(back.text()).toContain('Back to Patient')
      expect(back.attributes('href')).toBe('/patients/p-1')
    })

    it('links back to the encounter list when the encounter failed to load', async () => {
      mockServer({ encounter: new Error('nope') })
      await mountPage()
      const back = wrapper!.findAll('a').find((a) => a.text().includes('Back to'))!
      expect(back.text()).toContain('Back to Encounters')
      expect(back.attributes('href')).toBe('/encounters')
    })
  })

  describe('read-only view', () => {
    it('shows the title, type and status badges', async () => {
      mockServer({ encounter: encounterFixture({ type: 'emergency', status: 'finished', end_time: '2026-03-10T13:00:00Z' }) })
      await mountPage()
      expect(wrapper!.get('h1').text()).toBe('Emergency Encounter')
      expect(wrapper!.text()).toContain('Finished')
    })

    it('shows times, reason, provider and location', async () => {
      mockServer()
      await mountPage()
      const text = wrapper!.text()
      expect(text).toContain(new Date('2026-03-10T12:00:00Z').toLocaleString())
      expect(text).toContain('Checkup')
      expect(text).toContain('Dr. Who')
      expect(text).toContain('Room 4')
    })

    it('shows "Not recorded" for missing optional fields', async () => {
      mockServer({ encounter: encounterFixture({ reason: null, provider_name: null, location: null }) })
      await mountPage()
      expect(wrapper!.text().match(/Not recorded/g)!.length).toBeGreaterThanOrEqual(4)
    })

    it('hides the duration for an open encounter', async () => {
      mockServer()
      await mountPage()
      expect(wrapper!.text()).not.toContain('Duration')
    })

    it.each([
      ['2026-03-10T13:30:00Z', '1h 30m'],
      ['2026-03-10T12:45:00Z', '45m'],
      ['2026-03-11T14:05:00Z', '26h 5m'],
    ])('shows the duration for an end time of %s as %s', async (end_time, expected) => {
      mockServer({ encounter: encounterFixture({ status: 'finished', end_time }) })
      await mountPage()
      expect(wrapper!.text()).toContain('Duration')
      expect(wrapper!.text()).toContain(expected)
    })

    it('shows the patient name as a link with the MRN once loaded', async () => {
      mockServer()
      await mountPage()
      const link = wrapper!.findAll('a').find((a) => a.text() === 'Ada Lovelace')!
      expect(link.attributes('href')).toBe('/patients/p-1')
      expect(wrapper!.text()).toContain('MRN-001')
    })

    it('falls back to the raw patient id when the patient cannot be loaded', async () => {
      mockServer({ patient: new Error('patient gone') })
      await mountPage()
      expect(wrapper!.text()).toContain('p-1')
      expect(wrapper!.findAll('a').some((a) => a.text() === 'Ada Lovelace')).toBe(false)
    })

    it('shows the encounter id and timestamps', async () => {
      mockServer()
      await mountPage()
      expect(wrapper!.text()).toContain('enc-1')
      expect(wrapper!.text()).toContain(new Date('2026-03-10T11:00:00Z').toLocaleString())
      expect(wrapper!.text()).toContain(new Date('2026-03-10T11:30:00Z').toLocaleString())
    })

    it('shows the clinical placeholders', async () => {
      mockServer()
      await mountPage()
      expect(wrapper!.text()).toContain('Procedures')
      expect(wrapper!.text()).toContain('Coming soon')
    })
  })

  describe('editing', () => {
    async function startEdit(over: Partial<Encounter> = {}) {
      mockServer({ encounter: encounterFixture(over) })
      await mountPage()
      await button('Edit').trigger('click')
    }

    it('swaps the read-only fields for inputs prefilled from the encounter', async () => {
      await startEdit()
      expect(valueOf('edit_type')).toBe('ambulatory')
      expect(valueOf('edit_status')).toBe('in-progress')
      expect(valueOf('edit_reason')).toBe('Checkup')
      expect(valueOf('edit_provider_name')).toBe('Dr. Who')
      expect(valueOf('edit_location')).toBe('Room 4')
      expect(button('Edit')).toBeUndefined()
    })

    it('disables Save until something changed', async () => {
      await startEdit()
      expect(button('Save Changes').attributes('disabled')).toBeDefined()
      await field('edit_location').setValue('Room 5')
      expect(button('Save Changes').attributes('disabled')).toBeUndefined()
    })

    it('requires an end time for a finished encounter', async () => {
      await startEdit()
      await field('edit_status').setValue('finished')
      await field('edit_status').trigger('blur')
      await button('Save Changes').trigger('click')
      await flushPromises()
      expect(wrapper!.text()).toContain('Finished encounters must have an end time')
      expect(api.patch).not.toHaveBeenCalled()
      expect(button('Save Changes').attributes('disabled')).toBeDefined()
    })

    it('rejects an end time that is not after the start time', async () => {
      await startEdit()
      await field('edit_start_time').setValue('2999-01-01T10:00')
      await field('edit_end_time').setValue('2998-01-01T10:00')
      await field('edit_end_time').trigger('blur')
      expect(wrapper!.text()).toContain('End time must be after start time')
      expect(button('Save Changes').attributes('disabled')).toBeDefined()
    })

    it('rejects an end time equal to the start time', async () => {
      await startEdit()
      await field('edit_start_time').setValue('2999-01-01T10:00')
      await field('edit_end_time').setValue('2999-01-01T10:00')
      await field('edit_end_time').trigger('blur')
      expect(wrapper!.text()).toContain('End time must be after start time')
    })

    it('re-checks the end time when the start time changes', async () => {
      await startEdit({ end_time: '2026-03-10T13:00:00Z' })
      await field('edit_start_time').setValue('2999-01-01T10:00')
      await field('edit_start_time').trigger('blur')
      expect(wrapper!.text()).toContain('End time must be after start time')
    })

    it('requires a start time', async () => {
      await startEdit()
      await field('edit_start_time').setValue('')
      await field('edit_start_time').trigger('blur')
      expect(wrapper!.text()).toContain('Start time is required')
    })

    it('saves the changes, updates the view and leaves edit mode', async () => {
      await startEdit()
      vi.mocked(api.patch).mockResolvedValue(encounterFixture({ type: 'virtual', location: 'Online' }))
      await field('edit_type').setValue('virtual')
      await field('edit_location').setValue('Online')
      await button('Save Changes').trigger('click')
      await flushPromises()
      expect(api.patch).toHaveBeenCalledTimes(1)
      const [url, payload] = vi.mocked(api.patch).mock.calls[0]
      expect(url).toBe('/api/encounters/enc-1')
      expect(payload).toMatchObject({ type: 'virtual', location: 'Online', status: 'in-progress', reason: 'Checkup' })
      expect(wrapper!.get('h1').text()).toBe('Virtual Encounter')
      expect(wrapper!.find('#edit_type').exists()).toBe(false)
    })

    it('cancels without confirmation when nothing changed', async () => {
      await startEdit()
      await button('Cancel').trigger('click')
      expect(confirmSpy).not.toHaveBeenCalled()
      expect(wrapper!.find('#edit_type').exists()).toBe(false)
    })

    it('asks before discarding changes and stays in edit mode when declined', async () => {
      await startEdit()
      await field('edit_location').setValue('Room 5')
      confirmSpy.mockReturnValue(false)
      await button('Cancel').trigger('click')
      expect(confirmSpy).toHaveBeenCalledWith('Discard unsaved changes?')
      expect(valueOf('edit_location')).toBe('Room 5')
    })

    it('discards the changes when confirmed and starts fresh next time', async () => {
      await startEdit()
      await field('edit_location').setValue('Room 5')
      await button('Cancel').trigger('click')
      expect(api.patch).not.toHaveBeenCalled()
      await button('Edit').trigger('click')
      expect(valueOf('edit_location')).toBe('Room 4')
    })

    it('keeps the edit form, shows the error inline and allows a retry when saving fails', async () => {
      await startEdit()
      vi.mocked(api.patch).mockRejectedValueOnce(new Error('Version conflict'))
      await field('edit_location').setValue('Room 5')
      await button('Save Changes').trigger('click')
      await flushPromises()
      expect(wrapper!.text()).toContain('Version conflict')
      expect(wrapper!.get('h1').text()).toBe('Ambulatory Encounter')
      expect(valueOf('edit_location')).toBe('Room 5')

      vi.mocked(api.patch).mockResolvedValue(encounterFixture({ location: 'Room 5' }))
      await button('Save Changes').trigger('click')
      await flushPromises()
      expect(wrapper!.find('#edit_location').exists()).toBe(false)
      expect(wrapper!.text()).toContain('Room 5')
      expect(wrapper!.text()).not.toContain('Version conflict')
    })

    it('does not show the loading screen while saving', async () => {
      await startEdit()
      vi.mocked(api.patch).mockReturnValue(new Promise(() => {}))
      await field('edit_location').setValue('Room 5')
      await button('Save Changes').trigger('click')
      await flushPromises()
      expect(wrapper!.text()).not.toContain('Loading encounter...')
      expect(wrapper!.find('#edit_location').exists()).toBe(true)
    })
  })

  describe('delete', () => {
    async function openDelete() {
      mockServer()
      await mountPage()
      await button('Delete Encounter').trigger('click')
      await flushPromises()
    }

    it('opens a confirmation dialog naming the encounter', async () => {
      await openDelete()
      expect(pageText()).toContain('You are about to delete encounter')
      expect(pageText()).toContain('Type the encounter ID to confirm')
    })

    it('keeps Delete disabled until the id is typed exactly', async () => {
      await openDelete()
      expect(dialogButton('Delete Encounter').attributes('disabled')).toBeDefined()
      await screen().get('#delete_confirm_id').setValue('enc-')
      expect(dialogButton('Delete Encounter').attributes('disabled')).toBeDefined()
      await screen().get('#delete_confirm_id').setValue('enc-1')
      expect(dialogButton('Delete Encounter').attributes('disabled')).toBeUndefined()
    })

    it('does not delete when the id does not match', async () => {
      await openDelete()
      await screen().get('#delete_confirm_id').setValue('wrong')
      await dialogButton('Delete Encounter').trigger('click')
      expect(api.delete).not.toHaveBeenCalled()
    })

    it('closes without deleting on Cancel and clears the typed id on reopen', async () => {
      await openDelete()
      await screen().get('#delete_confirm_id').setValue('enc-1')
      await dialogButton('Cancel').trigger('click')
      await flushPromises()
      expect(api.delete).not.toHaveBeenCalled()
      expect(pageText()).not.toContain('You are about to delete encounter')
      await button('Delete Encounter').trigger('click')
      await flushPromises()
      expect((screen().get('#delete_confirm_id').element as unknown as { value: string }).value).toBe('')
    })

    // The store clears currentEncounter on a successful delete, so the "go back to the patient"
    // branch (which reads currentEncounter.patient_id afterwards) never runs.
    // Documents current behaviour.
    it('currently always returns to the encounter list after deleting, never to the patient', async () => {
      await openDelete()
      vi.mocked(api.delete).mockResolvedValue(undefined)
      const push = vi.spyOn(router, 'push')
      await screen().get('#delete_confirm_id').setValue('enc-1')
      await dialogButton('Delete Encounter').trigger('click')
      await flushPromises()
      expect(api.delete).toHaveBeenCalledWith('/api/encounters/enc-1')
      expect(push).toHaveBeenCalledTimes(1)
      expect(push).toHaveBeenCalledWith('/encounters')
    })

    it('shows the error in the dialog and does not navigate when deleting fails', async () => {
      await openDelete()
      vi.mocked(api.delete).mockRejectedValue(new Error('Cannot delete'))
      const push = vi.spyOn(router, 'push')
      await screen().get('#delete_confirm_id').setValue('enc-1')
      await dialogButton('Delete Encounter').trigger('click')
      await flushPromises()
      expect(pageText()).toContain('Cannot delete')
      expect(push).not.toHaveBeenCalled()
    })
  })
})
