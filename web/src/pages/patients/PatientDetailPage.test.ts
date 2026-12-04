import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import PatientDetailPage from './PatientDetailPage.vue'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth'
import { useCaveStore } from '@/stores/cave'
import type { Encounter, Patient } from '@/types'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  ApiRequestError: class extends Error {},
}))

// Covered by their own tests; stubbed to keep this page test focused on the page itself
const VitalsStub = defineComponent({
  name: 'VitalSignsPanel',
  props: { patientId: String, patientName: String },
  setup: (p) => () => h('div', { 'data-test': 'vitals' }, `${p.patientId}|${p.patientName}`),
})
const BannerStub = defineComponent({
  name: 'CaveBanner',
  props: { patientId: String },
  emits: ['manage'],
  setup: () => () => h('div', { 'data-test': 'banner' }),
})
const PanelStub = defineComponent({
  name: 'CaveManagementPanel',
  props: { open: Boolean, patientId: String, patientName: String },
  emits: ['update:open', 'updated'],
  setup: () => () => h('div', { 'data-test': 'cave-panel' }),
})

const patientFixture = (over: Partial<Patient> = {}): Patient => ({
  id: 'p-1',
  mrn: 'MRN-001',
  ehr_id: 'ehr-uuid-1',
  given_name: 'Ada',
  family_name: 'Lovelace',
  birth_date: '1985-12-10',
  created_at: '2026-01-01T10:00:00Z',
  updated_at: '2026-01-02T10:00:00Z',
  ...over,
})

const encounterFixture = (id: string, over: Partial<Encounter> = {}): Encounter => ({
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

interface Server {
  patient?: Patient | Error
  encounters?: Encounter[] | Error
}

function mockServer({ patient = patientFixture(), encounters = [] }: Server = {}) {
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url === '/api/patients/p-1') {
      if (patient instanceof Error) throw patient
      return patient
    }
    if (url === '/api/encounters') {
      if (encounters instanceof Error) throw encounters
      return encounters
    }
    throw new Error(`unexpected GET ${url}`)
  })
}

let wrapper: VueWrapper | undefined
let router: ReturnType<typeof createRouter>
let confirmSpy: ReturnType<typeof vi.fn>

async function mountPage(role?: 'ADMIN' | 'CLINICIAN', path = '/patients/p-1') {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/patients', component: { template: '<div />' } },
      { path: '/patients/:id', component: PatientDetailPage },
      { path: '/encounters', component: { template: '<div />' } },
      { path: '/encounters/:id', component: { template: '<div />' } },
    ],
  })
  await router.push(path)
  await router.isReady()
  if (role) {
    useAuthStore().user = { id: 'u', email: 'u@x', name: 'U', role }
  }
  wrapper = mount(PatientDetailPage, {
    global: {
      plugins: [router],
      stubs: { VitalSignsPanel: VitalsStub, CaveBanner: BannerStub, CaveManagementPanel: PanelStub },
    },
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}

const screen = () => new DOMWrapper(document.body)
const pageText = () => document.body.textContent ?? ''
const button = (label: string) => wrapper!.findAll('button').find((b) => b.text().includes(label))!
const field = (id: string) => wrapper!.get(`#${id}`)
const valueOf = (id: string) => (field(id).element as unknown as { value: string }).value
// The page has its own "Delete Patient" button, so take the last match: the one in the dialog
const dialogButton = (label: string) => screen().findAll('button').filter((b) => b.text() === label).at(-1)!

describe('PatientDetailPage', () => {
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
    it('fetches the patient and their encounters using the route id', async () => {
      mockServer()
      await mountPage()
      expect(api.get).toHaveBeenCalledWith('/api/patients/p-1')
      expect(api.get).toHaveBeenCalledWith('/api/encounters', { patient_id: 'p-1' })
    })

    it('shows a loading message while the patient is loading', async () => {
      vi.mocked(api.get).mockReturnValue(new Promise(() => {}))
      await mountPage()
      expect(wrapper!.text()).toContain('Loading patient...')
    })

    it('shows the error when the patient cannot be loaded', async () => {
      mockServer({ patient: new Error('Patient not found') })
      await mountPage()
      expect(wrapper!.text()).toContain('Patient not found')
      expect(wrapper!.find('h1').exists()).toBe(false)
    })

    it('links back to the patient list', async () => {
      mockServer()
      await mountPage()
      expect(wrapper!.get('a').attributes('href')).toBe('/patients')
      expect(wrapper!.get('a').text()).toContain('Back to Patients')
    })
  })

  describe('read-only view', () => {
    it('shows the name, MRN and demographics', async () => {
      mockServer()
      await mountPage()
      expect(wrapper!.get('h1').text()).toBe('Ada Lovelace')
      expect(wrapper!.text()).toContain('MRN: MRN-001')
      expect(wrapper!.text()).toContain('1985-12-10')
    })

    it('shows "Not recorded" without a birth date', async () => {
      mockServer({ patient: patientFixture({ birth_date: null }) })
      await mountPage()
      expect(wrapper!.text()).toContain('Not recorded')
    })

    it('shows system identifiers and timestamps', async () => {
      mockServer()
      await mountPage()
      const text = wrapper!.text()
      expect(text).toContain('p-1')
      expect(text).toContain('ehr-uuid-1')
      expect(text).toContain(new Date('2026-01-01T10:00:00Z').toLocaleString())
      expect(text).toContain(new Date('2026-01-02T10:00:00Z').toLocaleString())
    })

    it('passes the patient id and full name to the child panels', async () => {
      mockServer()
      await mountPage(undefined, '/patients/p-1?tab=vitals')
      expect(wrapper!.get('[data-test="vitals"]').text()).toBe('p-1|Ada Lovelace')
      expect(wrapper!.findComponent(BannerStub).props('patientId')).toBe('p-1')
      expect(wrapper!.findComponent(PanelStub).props('patientName')).toBe('Ada Lovelace')
    })

    it('offers Medications as a section link', async () => {
      mockServer()
      await mountPage()
      const link = wrapper!
        .get('[data-test="patient-sections"]')
        .findAll('a')
        .find((a) => a.text().includes('Medications'))
      expect(link?.attributes('href')).toBe('/patients/p-1?tab=medications')
      expect(wrapper!.get('[data-test="patient-sections"]').text()).not.toContain('Soon')
    })
  })

  describe('sections', () => {
    it('shows the overview by default, without the vitals panel', async () => {
      mockServer()
      await mountPage()
      expect(wrapper!.text()).toContain('Demographics')
      expect(wrapper!.find('[data-test="vitals"]').exists()).toBe(false)
    })

    it('falls back to the overview for an unknown tab', async () => {
      mockServer()
      await mountPage(undefined, '/patients/p-1?tab=bogus')
      expect(wrapper!.text()).toContain('Demographics')
    })

    it('switches section from the nav and keeps it in the URL', async () => {
      mockServer()
      await mountPage()
      await wrapper!.findAll('nav a').find((a) => a.text().includes('Vital Signs'))!.trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.query.tab).toBe('vitals')
      expect(wrapper!.find('[data-test="vitals"]').exists()).toBe(true)
      expect(wrapper!.text()).not.toContain('Demographics')
    })

    it('keeps the CAVE banner visible in every section', async () => {
      mockServer()
      await mountPage(undefined, '/patients/p-1?tab=encounters')
      expect(wrapper!.findComponent(BannerStub).exists()).toBe(true)
    })

    it('lists all encounters in the encounters section', async () => {
      mockServer({ encounters: Array.from({ length: 8 }, (_, i) => encounterFixture(`e${i}`)) })
      await mountPage(undefined, '/patients/p-1?tab=encounters')
      const links = wrapper!.findAll('a').filter((a) => a.attributes('href')?.startsWith('/encounters/'))
      expect(links).toHaveLength(8)
    })

    it('keeps section changes in browser history so Back returns to the previous section', async () => {
      mockServer()
      await mountPage()
      await wrapper!.findAll('nav a').find((a) => a.text().includes('Vital Signs'))!.trigger('click')
      await flushPromises()
      await wrapper!.findAll('nav a').find((a) => a.text().includes('Encounters'))!.trigger('click')
      await flushPromises()
      router.back()
      await flushPromises()
      expect(router.currentRoute.value.query.tab).toBe('vitals')
    })

    it('Edit from another section switches to the overview and shows the form', async () => {
      mockServer()
      await mountPage(undefined, '/patients/p-1?tab=vitals')
      await button('Edit').trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.query.tab).toBeUndefined()
      expect(wrapper!.find('#edit_given_name').exists()).toBe(true)
    })

    it('shows an encounter load error with a retry instead of the empty state', async () => {
      mockServer({ encounters: new Error('boom') })
      await mountPage(undefined, '/patients/p-1?tab=encounters')
      expect(wrapper!.get('[data-test="encounters-error"]').text()).toContain('boom')
      expect(wrapper!.text()).not.toContain('No encounters yet')
      mockServer({ encounters: [encounterFixture('e1')] })
      await wrapper!.get('[data-test="encounters-error"] button').trigger('click')
      await flushPromises()
      expect(wrapper!.find('[data-test="encounters-error"]').exists()).toBe(false)
      expect(wrapper!.findAll('a').some((a) => a.attributes('href') === '/encounters/e1')).toBe(true)
    })

    it('does not mount the new-encounter dialog (or load the patient list) until opened', async () => {
      mockServer()
      await mountPage(undefined, '/patients/p-1?tab=encounters')
      expect(vi.mocked(api.get)).not.toHaveBeenCalledWith('/api/patients')
      expect(wrapper!.findComponent({ name: 'EncounterCreateDialog' }).exists()).toBe(false)
    })

    it('only shows the danger zone on the overview', async () => {
      mockServer()
      await mountPage('ADMIN', '/patients/p-1?tab=vitals')
      expect(wrapper!.text()).not.toContain('Danger Zone')
    })
  })

  describe('recent encounters', () => {
    it('shows an empty message when there are none', async () => {
      mockServer({ encounters: [] })
      await mountPage()
      expect(wrapper!.text()).toContain('No encounters yet')
    })

    it('lists encounters with type, status and a link to each', async () => {
      mockServer({
        encounters: [encounterFixture('e1', { type: 'emergency', status: 'in-progress' })],
      })
      await mountPage()
      const link = wrapper!.findAll('a').find((a) => a.attributes('href') === '/encounters/e1')!
      expect(link.text()).toContain('Emergency')
      expect(link.text()).toContain('in-progress')
      expect(link.text()).toContain(new Date('2026-03-10T12:00:00Z').toLocaleDateString())
    })

    it('shows at most the first five encounters', async () => {
      mockServer({ encounters: Array.from({ length: 8 }, (_, i) => encounterFixture(`e${i}`)) })
      await mountPage()
      const links = wrapper!.findAll('a').filter((a) => a.attributes('href')?.startsWith('/encounters/'))
      expect(links.map((a) => a.attributes('href'))).toEqual(['/encounters/e0', '/encounters/e1', '/encounters/e2', '/encounters/e3', '/encounters/e4'])
    })

    it('links to the full encounter list', async () => {
      mockServer()
      await mountPage()
      expect(wrapper!.findAll('a').some((a) => a.attributes('href') === '/encounters')).toBe(true)
    })
  })

  describe('CAVE panel', () => {
    it('is closed by default and opens when the banner asks to manage', async () => {
      mockServer()
      await mountPage()
      expect(wrapper!.findComponent(PanelStub).props('open')).toBe(false)
      wrapper!.findComponent(BannerStub).vm.$emit('manage')
      await flushPromises()
      expect(wrapper!.findComponent(PanelStub).props('open')).toBe(true)
    })

    it('refreshes the CAVE summary when entries are updated', async () => {
      mockServer()
      await mountPage()
      const fetchSummary = vi.spyOn(useCaveStore(), 'fetchSummary').mockResolvedValue(undefined)
      wrapper!.findComponent(PanelStub).vm.$emit('updated')
      await flushPromises()
      expect(fetchSummary).toHaveBeenCalledWith('p-1')
    })
  })

  describe('editing', () => {
    async function startEdit() {
      mockServer()
      await mountPage()
      await button('Edit').trigger('click')
    }

    it('swaps the demographics for inputs prefilled from the patient', async () => {
      await startEdit()
      expect(valueOf('edit_given_name')).toBe('Ada')
      expect(valueOf('edit_family_name')).toBe('Lovelace')
      expect(valueOf('edit_birth_date')).toBe('1985-12-10')
      expect(button('Edit')).toBeUndefined()
    })

    it('disables Save until something changed', async () => {
      await startEdit()
      expect(button('Save Changes').attributes('disabled')).toBeDefined()
      await field('edit_given_name').setValue('Augusta')
      expect(button('Save Changes').attributes('disabled')).toBeUndefined()
    })

    it('disables Save for an empty name and shows the error on blur', async () => {
      await startEdit()
      await field('edit_given_name').setValue('  ')
      await field('edit_given_name').trigger('blur')
      expect(wrapper!.text()).toContain('Given name is required')
      expect(button('Save Changes').attributes('disabled')).toBeDefined()
    })

    it('rejects names over 50 characters', async () => {
      await startEdit()
      await field('edit_family_name').setValue('x'.repeat(51))
      await field('edit_family_name').trigger('blur')
      expect(wrapper!.text()).toContain('Family name must be at most 50 characters')
    })

    it('rejects a future birth date', async () => {
      await startEdit()
      await field('edit_birth_date').setValue('2999-01-01')
      await field('edit_birth_date').trigger('blur')
      expect(wrapper!.text()).toContain('Birth date cannot be in the future')
      expect(button('Save Changes').attributes('disabled')).toBeDefined()
    })

    it('lets other fields be edited when the unchanged stored birth date is before 1900', async () => {
      mockServer({ patient: patientFixture({ birth_date: '1815-12-10' }) })
      await mountPage()
      await button('Edit').trigger('click')
      await field('edit_given_name').setValue('Augusta')
      expect(button('Save Changes').attributes('disabled')).toBeUndefined()
    })

    it('still rejects a changed birth date that is before 1900', async () => {
      mockServer({ patient: patientFixture({ birth_date: '1815-12-10' }) })
      await mountPage()
      await button('Edit').trigger('click')
      await field('edit_birth_date').setValue('1800-01-01')
      await field('edit_birth_date').trigger('blur')
      expect(wrapper!.text()).toContain('Birth date must be after 1900')
      expect(button('Save Changes').attributes('disabled')).toBeDefined()
    })

    it('rejects a birth date before 1900', async () => {
      await startEdit()
      await field('edit_birth_date').setValue('1899-12-31')
      await field('edit_birth_date').trigger('blur')
      expect(wrapper!.text()).toContain('Birth date must be after 1900')
    })

    it('saves the edited fields, updates the view and leaves edit mode', async () => {
      await startEdit()
      vi.mocked(api.patch).mockResolvedValue(patientFixture({ given_name: 'Augusta' }))
      await field('edit_given_name').setValue('Augusta')
      await button('Save Changes').trigger('click')
      await flushPromises()
      expect(api.patch).toHaveBeenCalledWith('/api/patients/p-1', {
        given_name: 'Augusta',
        family_name: 'Lovelace',
        birth_date: '1985-12-10',
      })
      expect(wrapper!.get('h1').text()).toBe('Augusta Lovelace')
      expect(wrapper!.find('#edit_given_name').exists()).toBe(false)
    })

    it('keeps the edit form, shows the error inline and allows a retry when saving fails', async () => {
      await startEdit()
      vi.mocked(api.patch).mockRejectedValueOnce(new Error('Version conflict'))
      await field('edit_given_name').setValue('Augusta')
      await button('Save Changes').trigger('click')
      await flushPromises()
      expect(wrapper!.text()).toContain('Version conflict')
      expect(wrapper!.get('h1').text()).toBe('Ada Lovelace')
      expect(valueOf('edit_given_name')).toBe('Augusta')

      vi.mocked(api.patch).mockResolvedValue(patientFixture({ given_name: 'Augusta' }))
      await button('Save Changes').trigger('click')
      await flushPromises()
      expect(wrapper!.get('h1').text()).toBe('Augusta Lovelace')
      expect(wrapper!.text()).not.toContain('Version conflict')
    })

    it('does not show the loading screen while saving', async () => {
      await startEdit()
      vi.mocked(api.patch).mockReturnValue(new Promise(() => {}))
      await field('edit_given_name').setValue('Augusta')
      await button('Save Changes').trigger('click')
      await flushPromises()
      expect(wrapper!.text()).not.toContain('Loading patient...')
      expect(wrapper!.find('#edit_given_name').exists()).toBe(true)
    })

    it('omits an emptied birth date from the payload', async () => {
      await startEdit()
      vi.mocked(api.patch).mockResolvedValue(patientFixture({ birth_date: null }))
      await field('edit_birth_date').setValue('')
      await button('Save Changes').trigger('click')
      await flushPromises()
      const payload = vi.mocked(api.patch).mock.calls[0][1] as Record<string, unknown>
      expect(payload.birth_date).toBeUndefined()
    })

    it('cancels without confirmation when nothing changed', async () => {
      await startEdit()
      await button('Cancel').trigger('click')
      expect(confirmSpy).not.toHaveBeenCalled()
      expect(wrapper!.find('#edit_given_name').exists()).toBe(false)
    })

    it('asks before discarding changes and stays in edit mode when declined', async () => {
      await startEdit()
      await field('edit_given_name').setValue('Augusta')
      confirmSpy.mockReturnValue(false)
      await button('Cancel').trigger('click')
      expect(confirmSpy).toHaveBeenCalledWith('Discard unsaved changes?')
      expect(valueOf('edit_given_name')).toBe('Augusta')
    })

    it('discards the changes when confirmed', async () => {
      await startEdit()
      await field('edit_given_name').setValue('Augusta')
      await button('Cancel').trigger('click')
      expect(wrapper!.find('#edit_given_name').exists()).toBe(false)
      expect(wrapper!.get('h1').text()).toBe('Ada Lovelace')
      expect(api.patch).not.toHaveBeenCalled()
    })

    it('starts from the saved values again when editing is restarted after a cancel', async () => {
      await startEdit()
      await field('edit_given_name').setValue('Augusta')
      await button('Cancel').trigger('click')
      await button('Edit').trigger('click')
      expect(valueOf('edit_given_name')).toBe('Ada')
    })
  })

  describe('delete (admin only)', () => {
    it('hides the danger zone for non-admins', async () => {
      mockServer()
      await mountPage('CLINICIAN')
      expect(wrapper!.text()).not.toContain('Danger Zone')
    })

    it('hides the danger zone when no user is loaded', async () => {
      mockServer()
      await mountPage()
      expect(wrapper!.text()).not.toContain('Danger Zone')
    })

    async function openDelete() {
      mockServer()
      await mountPage('ADMIN')
      await button('Delete Patient').trigger('click')
      await flushPromises()
    }

    it('shows the danger zone for admins and opens the confirmation dialog', async () => {
      await openDelete()
      expect(wrapper!.text()).toContain('Danger Zone')
      expect(pageText()).toContain('You are about to delete patient')
      expect(pageText()).toContain('Type the patient\'s MRN to confirm')
    })

    it('keeps Delete disabled until the MRN is typed exactly', async () => {
      await openDelete()
      expect(dialogButton('Delete Patient').attributes('disabled')).toBeDefined()
      await screen().get('#delete_confirm_mrn').setValue('mrn-001')
      expect(dialogButton('Delete Patient').attributes('disabled')).toBeDefined()
      await screen().get('#delete_confirm_mrn').setValue('MRN-001')
      expect(dialogButton('Delete Patient').attributes('disabled')).toBeUndefined()
    })

    it('does not delete when the MRN does not match', async () => {
      await openDelete()
      await screen().get('#delete_confirm_mrn').setValue('wrong')
      await dialogButton('Delete Patient').trigger('click')
      expect(api.delete).not.toHaveBeenCalled()
    })

    it('deletes the patient and returns to the list', async () => {
      await openDelete()
      vi.mocked(api.delete).mockResolvedValue(undefined)
      const push = vi.spyOn(router, 'push')
      await screen().get('#delete_confirm_mrn').setValue('MRN-001')
      await dialogButton('Delete Patient').trigger('click')
      await flushPromises()
      expect(api.delete).toHaveBeenCalledWith('/api/patients/p-1')
      expect(push).toHaveBeenCalledWith('/patients')
      expect(pageText()).not.toContain('You are about to delete patient')
    })

    it('clears the typed MRN when the dialog is reopened', async () => {
      await openDelete()
      await screen().get('#delete_confirm_mrn').setValue('MRN-001')
      await dialogButton('Cancel').trigger('click')
      await flushPromises()
      await button('Delete Patient').trigger('click')
      await flushPromises()
      expect((screen().get('#delete_confirm_mrn').element as unknown as { value: string }).value).toBe('')
    })

    it('closes without deleting on Cancel', async () => {
      await openDelete()
      await dialogButton('Cancel').trigger('click')
      await flushPromises()
      expect(api.delete).not.toHaveBeenCalled()
      expect(pageText()).not.toContain('You are about to delete patient')
    })

    it('shows the error inside the dialog and stays on the page when deleting fails', async () => {
      await openDelete()
      vi.mocked(api.delete).mockRejectedValue(new Error('Cannot delete'))
      const push = vi.spyOn(router, 'push')
      await screen().get('#delete_confirm_mrn').setValue('MRN-001')
      await dialogButton('Delete Patient').trigger('click')
      await flushPromises()
      expect(screen().get('[role="dialog"]').text()).toContain('Cannot delete')
      expect(push).not.toHaveBeenCalled()
    })
  })
})
