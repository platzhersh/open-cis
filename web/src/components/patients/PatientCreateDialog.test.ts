import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { api } from '@/lib/api'
import { usePatientStore } from '@/stores/patient'
import PatientCreateDialog from './PatientCreateDialog.vue'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

let wrapper: VueWrapper | undefined

function mountDialog(open = true) {
  wrapper = mount(PatientCreateDialog, {
    props: { open },
    attachTo: document.body,
  })
  return wrapper
}

// radix-vue teleports dialog content to <body>, so query the document rather than the wrapper
const screen = () => new DOMWrapper(document.body)
const pageText = () => document.body.textContent ?? ''

const input = (id: string) => screen().get(`#${id}`)
const valueOf = (id: string) => (input(id).element as unknown as { value: string }).value
const submitButton = () =>
  screen().findAll('button').find((b) => b.text().includes('Create Patient'))!

async function type(id: string, value: string) {
  await input(id).setValue(value)
}

/** Fill the form with valid data and let the debounced MRN check settle as "available". */
async function fillValid(mrn = 'MRN-123') {
  vi.mocked(api.get).mockResolvedValue({ exists: false })
  await type('mrn', mrn)
  await type('given_name', 'Ada')
  await type('family_name', 'Lovelace')
  await vi.advanceTimersByTimeAsync(600)
  await flushPromises()
}

describe('PatientCreateDialog', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    vi.mocked(api.get).mockReset()
    vi.mocked(api.post).mockReset()
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('renders nothing when closed', () => {
    mountDialog(false)
    expect(screen().find('form').exists()).toBe(false)
  })

  it('renders the form with a disabled submit button when open', async () => {
    mountDialog()
    await flushPromises()
    expect(pageText()).toContain('Add New Patient')
    expect(submitButton().attributes('disabled')).toBeDefined()
  })

  describe('field validation', () => {
    it.each([
      ['', 'MRN is required'],
      ['ab', 'MRN must be at least 3 characters'],
      ['a'.repeat(21), 'MRN must be at most 20 characters'],
      ['abc def', 'MRN must contain only letters, numbers, and hyphens'],
      ['abc_123', 'MRN must contain only letters, numbers, and hyphens'],
    ])('MRN %j shows "%s" on blur', async (value, message) => {
      mountDialog()
      await flushPromises()
      await type('mrn', value)
      await input('mrn').trigger('blur')
      expect(pageText()).toContain(message)
    })

    it('requires given and family names, and caps them at 50 characters', async () => {
      mountDialog()
      await flushPromises()
      await type('given_name', '   ')
      await input('given_name').trigger('blur')
      await type('family_name', 'x'.repeat(51))
      await input('family_name').trigger('blur')
      expect(pageText()).toContain('Given name is required')
      expect(pageText()).toContain('Family name must be at most 50 characters')
    })

    it.each([
      ['2999-01-01', 'Birth date cannot be in the future'],
      ['1899-12-31', 'Birth date must be after 1900'],
    ])('birth date %s shows "%s"', async (value, message) => {
      mountDialog()
      await flushPromises()
      await type('birth_date', value)
      await input('birth_date').trigger('blur')
      expect(pageText()).toContain(message)
    })

    it('accepts an empty birth date (optional)', async () => {
      mountDialog()
      await flushPromises()
      await input('birth_date').trigger('blur')
      expect(pageText()).not.toContain('Birth date')
    })
  })

  describe('MRN uniqueness check', () => {
    it('is debounced and not called for an invalid MRN', async () => {
      mountDialog()
      await flushPromises()
      await type('mrn', 'ab')
      await vi.advanceTimersByTimeAsync(600)
      expect(api.get).not.toHaveBeenCalled()
    })

    it('waits for the debounce before checking, then reports availability', async () => {
      vi.mocked(api.get).mockResolvedValue({ exists: false })
      mountDialog()
      await flushPromises()
      await type('mrn', 'MRN-123')
      await vi.advanceTimersByTimeAsync(400)
      expect(api.get).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(200)
      await flushPromises()
      expect(api.get).toHaveBeenCalledWith('/api/patients/mrn/MRN-123/exists')
      expect(pageText()).toContain('MRN is available')
    })

    it('reports an MRN that already exists and keeps submit disabled', async () => {
      vi.mocked(api.get).mockResolvedValue({ exists: true })
      mountDialog()
      await flushPromises()
      await type('mrn', 'MRN-123')
      await type('given_name', 'Ada')
      await type('family_name', 'Lovelace')
      await vi.advanceTimersByTimeAsync(600)
      await flushPromises()
      expect(pageText()).toContain('MRN already exists')
      expect(submitButton().attributes('disabled')).toBeDefined()
    })
  })

  describe('submit', () => {
    it('enables submit once the form is valid and the MRN is available', async () => {
      mountDialog()
      await flushPromises()
      await fillValid()
      expect(submitButton().attributes('disabled')).toBeUndefined()
    })

    it('stays disabled while a required field is missing', async () => {
      mountDialog()
      await flushPromises()
      vi.mocked(api.get).mockResolvedValue({ exists: false })
      await type('mrn', 'MRN-123')
      await vi.advanceTimersByTimeAsync(600)
      await flushPromises()
      expect(submitButton().attributes('disabled')).toBeDefined()
    })

    it('creates the patient, emits "created" and resets the form', async () => {
      mountDialog()
      await flushPromises()
      await fillValid()
      vi.mocked(api.post).mockResolvedValue({ id: '1', mrn: 'MRN-123' })
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(api.post).toHaveBeenCalledWith(
        '/api/patients',
        expect.objectContaining({ mrn: 'MRN-123', given_name: 'Ada', family_name: 'Lovelace' }),
      )
      expect(wrapper!.emitted('created')).toHaveLength(1)
      expect(valueOf('mrn')).toBe('')
      expect(valueOf('given_name')).toBe('')
    })

    it('does not emit "created" and shows the store error when creation fails', async () => {
      mountDialog()
      await flushPromises()
      await fillValid()
      vi.mocked(api.post).mockRejectedValue(new Error('duplicate MRN'))
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(wrapper!.emitted('created')).toBeUndefined()
      expect(pageText()).toContain('duplicate MRN')
      expect(valueOf('mrn')).toBe('MRN-123')
      expect(usePatientStore().loading).toBe(false)
    })

    it('does not post when the form is invalid', async () => {
      mountDialog()
      await flushPromises()
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(api.post).not.toHaveBeenCalled()
      expect(pageText()).toContain('MRN is required')
      expect(pageText()).toContain('Given name is required')
    })
  })

  describe('closing', () => {
    it('Cancel emits update:open=false and clears the entered data', async () => {
      mountDialog()
      await flushPromises()
      await type('given_name', 'Ada')
      const cancel = screen().findAll('button').find((b) => b.text() === 'Cancel')!
      await cancel.trigger('click')
      expect(wrapper!.emitted('update:open')?.[0]).toEqual([false])
      expect(valueOf('given_name')).toBe('')
    })
  })
})
