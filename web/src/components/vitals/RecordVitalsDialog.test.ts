import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { api } from '@/lib/api'
import type { Encounter } from '@/types'
import RecordVitalsDialog from './RecordVitalsDialog.vue'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const encounter = (id: string, overrides: Partial<Encounter> = {}): Encounter => ({
  id,
  patient_id: 'p-1',
  type: 'inpatient',
  status: 'in-progress',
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
const submit = () => button('Record Vital Signs')
const isDisabled = () => submit().attributes('disabled') !== undefined

/** Mount closed, then open — the dialog only (re)initialises when `open` flips to true. */
async function openDialog(encounters: Encounter[] = [encounter('e-1')], patientName?: string) {
  vi.mocked(api.get).mockResolvedValue(encounters)
  wrapper = mount(RecordVitalsDialog, {
    props: { open: false, patientId: 'p-1', patientName },
    attachTo: document.body,
  })
  await wrapper.setProps({ open: true })
  await flushPromises()
  return wrapper
}

const PAST = '2026-01-01T08:30'

describe('RecordVitalsDialog', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(api.get).mockReset()
    vi.mocked(api.post).mockReset()
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    document.body.innerHTML = ''
  })

  it('renders nothing while closed and does not fetch encounters', () => {
    wrapper = mount(RecordVitalsDialog, {
      props: { open: false, patientId: 'p-1' },
      attachTo: document.body,
    })
    expect(screen().find('form').exists()).toBe(false)
    expect(api.get).not.toHaveBeenCalled()
  })

  it('fetches the patient’s encounters when opened', async () => {
    await openDialog()
    expect(api.get).toHaveBeenCalledWith('/api/encounters', { patient_id: 'p-1' })
  })

  it.each([
    ['Jane Doe', 'Record vital signs for Jane Doe.'],
    [undefined, 'Record vital signs for this patient.'],
  ])('describes the patient (%s)', async (name, text) => {
    await openDialog([encounter('e-1')], name)
    expect(pageText()).toContain(text)
  })

  describe('encounter selection', () => {
    it('only offers in-progress and planned encounters', async () => {
      await openDialog([
        encounter('a', { status: 'in-progress' }),
        encounter('b', { status: 'planned' }),
        encounter('c', { status: 'finished' }),
        encounter('d', { status: 'cancelled' }),
      ])
      const options = field('encounter').findAll('option')
      // placeholder + 2 active encounters
      expect(options).toHaveLength(3)
      expect(options.slice(1).map((o) => o.attributes('value'))).toEqual(['a', 'b'])
    })

    it('auto-selects the encounter when there is exactly one active', async () => {
      await openDialog([encounter('only')])
      expect(valueOf('encounter')).toBe('only')
    })

    it('does not auto-select when there are several', async () => {
      await openDialog([encounter('a'), encounter('b')])
      expect(valueOf('encounter')).toBe('')
    })

    it('labels options with type and reason', async () => {
      await openDialog([encounter('a', { type: 'virtual', reason: 'Follow-up' })])
      const label = field('encounter').findAll('option')[1].text()
      expect(label).toContain('Virtual - Follow-up')
    })

    it('shows a hint when there are no active encounters', async () => {
      await openDialog([encounter('a', { status: 'finished' })])
      expect(pageText()).toContain('No active encounters found')
      expect(screen().find('#encounter').exists()).toBe(false)
    })

    it('shows a loading indicator while encounters are loading', async () => {
      vi.mocked(api.get).mockReturnValue(new Promise(() => {}))
      wrapper = mount(RecordVitalsDialog, {
        props: { open: false, patientId: 'p-1' },
        attachTo: document.body,
      })
      await wrapper.setProps({ open: true })
      await flushPromises()
      expect(pageText()).toContain('Loading encounters...')
    })

    // The encounter store catches its own errors (it sets `error` and never throws), so the
    // component's "Failed to load encounters" + Retry branch is unreachable today; a failed
    // load is indistinguishable from "no encounters". This documents the current behaviour.
    it('currently reports a failed load as "no active encounters"', async () => {
      vi.mocked(api.get).mockRejectedValue(new Error('network down'))
      wrapper = mount(RecordVitalsDialog, {
        props: { open: false, patientId: 'p-1' },
        attachTo: document.body,
      })
      await wrapper.setProps({ open: true })
      await flushPromises()
      expect(pageText()).toContain('No active encounters found')
      expect(pageText()).not.toContain('Failed to load encounters')
    })
  })

  describe('validation', () => {
    it('disables submit until at least one vital is entered', async () => {
      await openDialog()
      expect(isDisabled()).toBe(true)
      expect(pageText()).toContain('Enter at least blood pressure or pulse rate.')
      await field('pulse-rate').setValue('72')
      expect(isDisabled()).toBe(false)
      expect(pageText()).not.toContain('Enter at least blood pressure or pulse rate.')
    })

    it('accepts a complete blood pressure pair on its own', async () => {
      await openDialog()
      await field('systolic').setValue('120')
      await field('diastolic').setValue('80')
      expect(isDisabled()).toBe(false)
    })

    it.each([
      ['systolic', '120'],
      ['diastolic', '80'],
    ])('rejects blood pressure with only %s entered', async (id, value) => {
      await openDialog()
      await field(id).setValue(value)
      expect(pageText()).toContain('Both systolic and diastolic must be provided together.')
      expect(isDisabled()).toBe(true)
    })

    it('rejects a half-filled blood pressure even when pulse is entered', async () => {
      await openDialog()
      await field('pulse-rate').setValue('72')
      await field('systolic').setValue('120')
      expect(isDisabled()).toBe(true)
    })

    it('requires an encounter to be selected', async () => {
      await openDialog([encounter('a'), encounter('b')])
      await field('pulse-rate').setValue('72')
      expect(isDisabled()).toBe(true)
      await field('encounter').setValue('b')
      expect(isDisabled()).toBe(false)
    })

    it('rejects a future recorded time', async () => {
      await openDialog()
      await field('pulse-rate').setValue('72')
      await field('recorded-at').setValue('2999-01-01T00:00')
      await field('recorded-at').trigger('change')
      expect(pageText()).toContain('Recorded time cannot be in the future')
      expect(isDisabled()).toBe(true)
    })

    it('clears the time error once a past time is entered', async () => {
      await openDialog()
      await field('pulse-rate').setValue('72')
      await field('recorded-at').setValue('2999-01-01T00:00')
      await field('recorded-at').trigger('change')
      await field('recorded-at').setValue(PAST)
      await field('recorded-at').trigger('change')
      expect(pageText()).not.toContain('Recorded time cannot be in the future')
      expect(isDisabled()).toBe(false)
    })

    it('defaults the recorded time to now and "Now" resets it', async () => {
      await openDialog()
      expect(valueOf('recorded-at')).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
      await field('recorded-at').setValue(PAST)
      await button('Now').trigger('click')
      expect(valueOf('recorded-at')).not.toBe(PAST)
    })
  })

  describe('submit', () => {
    it('posts the reading, then emits created and closes', async () => {
      await openDialog()
      const created = { id: 'r-1' }
      vi.mocked(api.post).mockResolvedValue(created)
      await field('recorded-at').setValue(PAST)
      await field('systolic').setValue('118')
      await field('diastolic').setValue('76')
      await field('pulse-rate').setValue('64')
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(api.post).toHaveBeenCalledWith('/api/observations/vital-signs', {
        patient_id: 'p-1',
        encounter_id: 'e-1',
        recorded_at: new Date(PAST).toISOString(),
        systolic: 118,
        diastolic: 76,
        pulse_rate: 64,
      })
      expect(wrapper!.emitted('created')).toEqual([[created]])
      expect(wrapper!.emitted('update:open')).toEqual([[false]])
    })

    it('sends null for vitals that were not entered', async () => {
      await openDialog()
      vi.mocked(api.post).mockResolvedValue({ id: 'r-1' })
      await field('recorded-at').setValue(PAST)
      await field('pulse-rate').setValue('64')
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(api.post).toHaveBeenCalledWith(
        '/api/observations/vital-signs',
        expect.objectContaining({ systolic: null, diastolic: null, pulse_rate: 64 }),
      )
    })

    it('shows the store error and stays open when recording fails', async () => {
      await openDialog()
      vi.mocked(api.post).mockRejectedValue(new Error('EHRBase rejected the composition'))
      await field('recorded-at').setValue(PAST)
      await field('pulse-rate').setValue('64')
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(pageText()).toContain('EHRBase rejected the composition')
      expect(wrapper!.emitted('created')).toBeUndefined()
      expect(wrapper!.emitted('update:open')).toBeUndefined()
      expect(isDisabled()).toBe(false)
    })

    it('does not post when the form is invalid', async () => {
      await openDialog()
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(api.post).not.toHaveBeenCalled()
    })
  })

  describe('closing and reopening', () => {
    it('Cancel emits update:open=false', async () => {
      await openDialog()
      await button('Cancel').trigger('click')
      expect(wrapper!.emitted('update:open')).toEqual([[false]])
    })

    it('clears previously entered values when reopened', async () => {
      await openDialog()
      await field('pulse-rate').setValue('64')
      await wrapper!.setProps({ open: false })
      await flushPromises()
      await wrapper!.setProps({ open: true })
      await flushPromises()
      expect(valueOf('pulse-rate')).toBe('')
    })
  })
})
