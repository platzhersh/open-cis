import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { api } from '@/lib/api'
import { usePatientStore } from '@/stores/patient'
import type { Encounter, Patient } from '@/types'
import EncounterCreateDialog from './EncounterCreateDialog.vue'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const patient = (id: string, given: string, family: string, mrn: string): Patient => ({
  id,
  mrn,
  ehr_id: `ehr-${id}`,
  given_name: given,
  family_name: family,
  birth_date: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
})

const PATIENTS = [
  patient('p-1', 'Ada', 'Lovelace', 'MRN-001'),
  patient('p-2', 'Grace', 'Hopper', 'MRN-002'),
  patient('p-3', 'Alan', 'Turing', 'XYZ-003'),
]

const encounter = (overrides: Partial<Encounter> = {}): Encounter => ({
  id: 'e-1',
  patient_id: 'p-1',
  type: 'ambulatory',
  status: 'planned',
  start_time: '2026-01-01T08:00:00Z',
  end_time: null,
  reason: null,
  provider_name: null,
  location: null,
  created_at: '2026-01-01T08:00:00Z',
  updated_at: '2026-01-01T08:00:00Z',
  ...overrides,
})

let wrapper: VueWrapper | undefined

// radix-vue teleports dialog content to <body>, so query the document rather than the wrapper
const screen = () => new DOMWrapper(document.body)
const pageText = () => document.body.textContent ?? ''
const field = (id: string) => screen().get(`#${id}`)
const valueOf = (id: string) => (field(id).element as unknown as { value: string }).value
const button = (label: string) => screen().findAll('button').find((b) => b.text().includes(label))!
const submitBtn = () => button('Create Encounter')
const isDisabled = () => submitBtn().attributes('disabled') !== undefined
const radio = (value: string) => screen().get(`input[type="radio"][value="${value}"]`)

/** The dropdown row for a patient: the div holding exactly the name and MRN lines. */
const patientOption = (name: string) =>
  screen()
    .findAll('div')
    .find((d) => d.text().startsWith(name) && d.findAll('div').length === 2)!

async function mountDialog(props: { open?: boolean; patientId?: string } = {}, preload = true) {
  setActivePinia(createPinia())
  if (preload) usePatientStore().patients = [...PATIENTS]
  vi.mocked(api.get).mockResolvedValue(PATIENTS)
  wrapper = mount(EncounterCreateDialog, {
    props: { open: true, ...props },
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}

/** Pick patient p-1 via the dropdown and fill a valid start time. */
async function fillValid() {
  await field('patient').trigger('focus')
  await patientOption('Ada Lovelace').trigger('mousedown')
  await field('start_time').setValue('2026-01-01T08:00')
}

describe('EncounterCreateDialog', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset()
    vi.mocked(api.post).mockReset()
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('renders nothing when closed', async () => {
    await mountDialog({ open: false })
    expect(screen().find('form').exists()).toBe(false)
  })

  it('renders the form with defaults and a disabled submit button', async () => {
    await mountDialog()
    expect(pageText()).toContain('Create New Encounter')
    expect((radio('ambulatory').element as unknown as { checked: boolean }).checked).toBe(true)
    expect((radio('planned').element as unknown as { checked: boolean }).checked).toBe(true)
    expect(isDisabled()).toBe(true)
  })

  it('offers all six encounter types and four statuses', async () => {
    await mountDialog()
    const values = screen()
      .findAll('input[type="radio"]')
      .map((r) => r.attributes('value'))
    expect(values).toEqual([
      'ambulatory',
      'emergency',
      'inpatient',
      'virtual',
      'home',
      'field',
      'planned',
      'in-progress',
      'finished',
      'cancelled',
    ])
  })

  describe('patients', () => {
    it('loads patients on mount only when none are in the store', async () => {
      await mountDialog({}, false)
      expect(api.get).toHaveBeenCalledWith('/api/patients')
      wrapper!.unmount()
      vi.mocked(api.get).mockClear()
      await mountDialog({}, true)
      expect(api.get).not.toHaveBeenCalled()
    })

    it('shows every patient when the search field gets focus', async () => {
      await mountDialog()
      await field('patient').trigger('focus')
      expect(pageText()).toContain('Ada Lovelace')
      expect(pageText()).toContain('Grace Hopper')
      expect(pageText()).toContain('Alan Turing')
    })

    it.each([
      ['grace', ['Grace Hopper']],
      ['TURING', ['Alan Turing']],
      ['mrn-00', ['Ada Lovelace', 'Grace Hopper']],
      ['xyz', ['Alan Turing']],
    ])('filters by name or MRN, case-insensitively (%s)', async (query, expected) => {
      await mountDialog()
      await field('patient').trigger('focus')
      await field('patient').setValue(query)
      for (const name of ['Ada Lovelace', 'Grace Hopper', 'Alan Turing']) {
        if (expected.includes(name)) expect(pageText()).toContain(name)
        else expect(pageText()).not.toContain(name)
      }
    })

    it('shows "No patients found" when nothing matches', async () => {
      await mountDialog()
      await field('patient').trigger('focus')
      await field('patient').setValue('zzz')
      expect(pageText()).toContain('No patients found')
    })

    it('selecting a patient fills the field with "Name (MRN)" and closes the list', async () => {
      await mountDialog()
      await field('patient').trigger('focus')
      await patientOption('Grace Hopper').trigger('mousedown')
      expect(valueOf('patient')).toBe('Grace Hopper (MRN-002)')
      expect(pageText()).not.toContain('Alan Turing')
    })

    it('closes the dropdown 200ms after the field loses focus', async () => {
      await mountDialog()
      vi.useFakeTimers()
      await field('patient').trigger('focus')
      expect(pageText()).toContain('Alan Turing')
      await field('patient').trigger('blur')
      expect(pageText()).toContain('Alan Turing')
      await vi.advanceTimersByTimeAsync(250)
      expect(pageText()).not.toContain('Alan Turing')
    })

    it('prefills and locks the patient when patientId is provided', async () => {
      await mountDialog({ patientId: 'p-2' })
      expect(valueOf('patient')).toBe('Grace Hopper (MRN-002)')
      expect(field('patient').attributes('disabled')).toBeDefined()
      await field('patient').trigger('focus')
      expect(pageText()).not.toContain('Alan Turing')
    })

    // When patientId is given but the patient list has not been loaded yet, the watcher cannot
    // resolve the label, and loading the patients afterwards does not fill it in. The id is
    // still used for submission, but the locked field is blank. Documents current behaviour.
    it('currently leaves the locked patient field blank if patients load after mount', async () => {
      await mountDialog({ patientId: 'p-2' }, false)
      expect(api.get).toHaveBeenCalledWith('/api/patients')
      expect(usePatientStore().patients).toHaveLength(3)
      expect(valueOf('patient')).toBe('')
      expect(field('patient').attributes('disabled')).toBeDefined()
    })
  })

  describe('validation', () => {
    it('submitting an empty form shows required-field errors and does not post', async () => {
      await mountDialog()
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(pageText()).toContain('Patient is required')
      expect(pageText()).toContain('Start time is required')
      expect(api.post).not.toHaveBeenCalled()
    })

    it('enables submit once a patient and start time are set', async () => {
      await mountDialog()
      await fillValid()
      expect(isDisabled()).toBe(false)
    })

    it('requires an end time for finished encounters', async () => {
      await mountDialog()
      await fillValid()
      await radio('finished').setValue(true)
      expect(pageText()).toContain('End time is required for finished encounters')
      expect(isDisabled()).toBe(true)
      await field('end_time').setValue('2026-01-01T09:00')
      await field('end_time').trigger('blur')
      expect(pageText()).not.toContain('End time is required')
      expect(isDisabled()).toBe(false)
    })

    it('drops the finished-end-time error when switching to another status', async () => {
      await mountDialog()
      await fillValid()
      await radio('finished').setValue(true)
      expect(pageText()).toContain('End time is required for finished encounters')
      await radio('in-progress').setValue(true)
      expect(pageText()).not.toContain('End time is required')
    })

    it('shows an asterisk on End Time only for finished encounters', async () => {
      await mountDialog()
      const label = () => screen().get('label[for="end_time"]').text()
      expect(label()).not.toContain('*')
      await radio('finished').setValue(true)
      expect(label()).toContain('*')
    })

    it.each([
      ['2026-01-01T08:00', 'End time must be after start time'], // equal
      ['2026-01-01T07:00', 'End time must be after start time'], // before
    ])('rejects end time %s', async (end, message) => {
      await mountDialog()
      await fillValid()
      await field('end_time').setValue(end)
      await field('end_time').trigger('blur')
      expect(pageText()).toContain(message)
      expect(isDisabled()).toBe(true)
    })

    it('accepts an end time after the start time', async () => {
      await mountDialog()
      await fillValid()
      await field('end_time').setValue('2026-01-01T09:00')
      await field('end_time').trigger('blur')
      expect(pageText()).not.toContain('End time must be after')
      expect(isDisabled()).toBe(false)
    })

    it('counts reason characters against the 500 limit', async () => {
      await mountDialog()
      expect(pageText()).toContain('0 / 500')
      await field('reason').setValue('Chest pain')
      expect(pageText()).toContain('10 / 500')
      expect(field('reason').attributes('maxlength')).toBe('500')
    })
  })

  describe('submit', () => {
    it('posts the form, emits created then close, and resets the form', async () => {
      await mountDialog()
      await fillValid()
      await radio('inpatient').setValue(true)
      await radio('in-progress').setValue(true)
      await field('reason').setValue('Chest pain')
      await field('provider_name').setValue('Dr. Smith')
      await field('location').setValue('Room 302')
      const created = encounter({ id: 'e-9' })
      vi.mocked(api.post).mockResolvedValue(created)
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(api.post).toHaveBeenCalledWith('/api/encounters', {
        patient_id: 'p-1',
        type: 'inpatient',
        status: 'in-progress',
        start_time: '2026-01-01T08:00',
        end_time: null,
        reason: 'Chest pain',
        provider_name: 'Dr. Smith',
        location: 'Room 302',
      })
      expect(wrapper!.emitted('created')).toEqual([[created]])
      expect(wrapper!.emitted('close')).toHaveLength(1)
      expect(valueOf('patient')).toBe('')
      expect(valueOf('start_time')).toBe('')
      expect((radio('ambulatory').element as unknown as { checked: boolean }).checked).toBe(true)
    })

    it('posts the preset patient id when patientId is provided', async () => {
      await mountDialog({ patientId: 'p-2' })
      await field('start_time').setValue('2026-01-01T08:00')
      vi.mocked(api.post).mockResolvedValue(encounter({ patient_id: 'p-2' }))
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(api.post).toHaveBeenCalledWith(
        '/api/encounters',
        expect.objectContaining({ patient_id: 'p-2' }),
      )
    })

    it('keeps the form, shows the error and does not emit when creation fails', async () => {
      await mountDialog()
      await fillValid()
      vi.mocked(api.post).mockRejectedValue(new Error('Encounter overlaps'))
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(pageText()).toContain('Encounter overlaps')
      expect(wrapper!.emitted('created')).toBeUndefined()
      expect(wrapper!.emitted('close')).toBeUndefined()
      expect(valueOf('start_time')).toBe('2026-01-01T08:00')
      expect(isDisabled()).toBe(false)
    })
  })

  describe('closing', () => {
    it('Cancel resets the form and emits close', async () => {
      await mountDialog()
      await fillValid()
      await field('reason').setValue('abc')
      await button('Cancel').trigger('click')
      expect(wrapper!.emitted('close')).toHaveLength(1)
      expect(valueOf('start_time')).toBe('')
      expect(valueOf('reason')).toBe('')
    })

    it('keeps the preset patient after Cancel', async () => {
      await mountDialog({ patientId: 'p-2' })
      await field('reason').setValue('abc')
      await button('Cancel').trigger('click')
      expect(valueOf('patient')).toBe('Grace Hopper (MRN-002)')
      expect(valueOf('reason')).toBe('')
    })

    it('the X button also closes the dialog', async () => {
      await mountDialog()
      await screen().get('button .sr-only').element.parentElement!.click()
      await flushPromises()
      expect(wrapper!.emitted('close')).toHaveLength(1)
    })
  })
})
