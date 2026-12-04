import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { api } from '@/lib/api'
import type { VitalSignsReading } from '@/types'
import OpenEHRMetadataPanel from './OpenEHRMetadataPanel.vue'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const BP = 'openEHR-EHR-OBSERVATION.blood_pressure.v2'
const PULSE = 'openEHR-EHR-OBSERVATION.pulse.v2'

const reading = (overrides: Partial<VitalSignsReading> = {}): VitalSignsReading =>
  ({
    id: 'abc::host::1',
    patient_id: 'p-1',
    encounter_id: 'e-1',
    recorded_at: '2026-01-01T08:00:00Z',
    systolic: 120,
    diastolic: 80,
    pulse_rate: 70,
    created_at: '2026-01-01T08:00:00Z',
    openehr_metadata: {
      composition_uid: 'abc::host::1',
      template_id: 'IDCR - Vital Signs Encounter.v1',
      ehr_id: 'ehr-123',
      archetype_ids: [BP, PULSE],
      path_mappings: [
        {
          field: 'systolic',
          archetype_id: BP,
          archetype_path: '/data[at0001]/events[at0006]/data[at0003]/items[at0004]',
          flat_path: 'vitals/blood_pressure/any_event/systolic',
          value: 120,
          unit: 'mmHg',
        },
        {
          field: 'pulse_rate',
          archetype_id: PULSE,
          archetype_path: '/data[at0002]/events[at0003]/data[at0001]/items[at0004]',
          flat_path: 'vitals/pulse/any_event/rate',
          value: 70,
          unit: null,
        },
      ],
    },
    ...overrides,
  }) as VitalSignsReading

const COMPOSITION = { format: 'FLAT', template_id: 't', composition: { 'vitals/ctx/language': 'en' } }

let wrapper: VueWrapper | undefined
const writeText = vi.fn().mockResolvedValue(undefined)

// radix-vue teleports dialog content to <body>, so query the document rather than the wrapper
const screen = () => new DOMWrapper(document.body)
const pageText = () => document.body.textContent ?? ''

const compositionCalls = () =>
  vi.mocked(api.get).mock.calls.filter((c) => String(c[0]).includes('/compositions/'))
const archetypeCalls = () =>
  vi.mocked(api.get).mock.calls.filter((c) => String(c[0]).includes('/archetypes/'))

/** Route GETs by URL; archetypes can be given per id, compositions by format. */
function mockServer(
  opts: {
    composition?: unknown
    archetypes?: Record<string, unknown>
  } = {},
) {
  vi.mocked(api.get).mockImplementation(async (url: string, params?: Record<string, unknown>) => {
    if (url.includes('/compositions/')) {
      if (opts.composition === undefined) return { ...COMPOSITION, format: params?.format }
      if (opts.composition instanceof Error) throw opts.composition
      return opts.composition
    }
    const id = decodeURIComponent(url.split('/archetypes/')[1])
    const info = opts.archetypes?.[id]
    if (info instanceof Error) throw info
    return info ?? { archetype_id: id, description: `About ${id}`, ckm_url: `https://ckm.example/${id}` }
  })
}

async function mountPanel(
  props: { open?: boolean; reading?: VitalSignsReading | null } = {},
) {
  wrapper = mount(OpenEHRMetadataPanel, {
    props: { open: true, reading: reading(), patientId: 'p-1', ...props },
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}

describe('OpenEHRMetadataPanel', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(api.get).mockReset()
    writeText.mockClear()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    vi.useRealTimers()
    Reflect.deleteProperty(navigator, 'clipboard')
    document.body.innerHTML = ''
  })

  describe('closed / no reading', () => {
    it('renders nothing and loads nothing while closed', async () => {
      mockServer()
      await mountPanel({ open: false })
      expect(pageText()).toBe('')
      expect(api.get).not.toHaveBeenCalled()
    })

    it('shows a prompt and loads nothing when there is no reading', async () => {
      mockServer()
      await mountPanel({ reading: null })
      expect(pageText()).toContain('Select a vital signs reading')
      expect(api.get).not.toHaveBeenCalled()
    })

    it('loads when the panel is opened after mounting', async () => {
      mockServer()
      await mountPanel({ open: false })
      await wrapper!.setProps({ open: true })
      await flushPromises()
      expect(compositionCalls()).toHaveLength(1)
    })

    it('loads again when a different reading is selected while open', async () => {
      mockServer()
      await mountPanel()
      await wrapper!.setProps({ reading: reading({ id: 'other::host::1' }) })
      await flushPromises()
      expect(compositionCalls()).toHaveLength(2)
      expect(String(compositionCalls()[1][0])).toContain('other%3A%3Ahost%3A%3A1')
    })
  })

  describe('metadata', () => {
    it('shows the composition uid, template and EHR id', async () => {
      mockServer()
      await mountPanel()
      const text = pageText()
      expect(text).toContain('openEHR Data Structure')
      expect(text).toContain('abc::host::1')
      expect(text).toContain('IDCR - Vital Signs Encounter.v1')
      expect(text).toContain('ehr-123')
    })

    it('shows each path mapping with value, optional unit, and both paths', async () => {
      mockServer()
      await mountPanel()
      const text = pageText()
      expect(text).toContain('systolic')
      expect(text).toContain('mmHg')
      expect(text).toContain('/data[at0001]/events[at0006]/data[at0003]/items[at0004]')
      expect(text).toContain('vitals/blood_pressure/any_event/systolic')
      // underscore in the field name becomes a space
      expect(text).toContain('pulse rate')
      expect(text).toContain('vitals/pulse/any_event/rate')
    })
  })

  describe('loading data', () => {
    it('fetches the FLAT composition for the reading, URL-encoded', async () => {
      mockServer()
      await mountPanel()
      expect(compositionCalls()).toHaveLength(1)
      expect(compositionCalls()[0]).toEqual([
        '/api/observations/openehr/compositions/abc%3A%3Ahost%3A%3A1',
        { patient_id: 'p-1', format: 'FLAT' },
      ])
    })

    it('shows the composition as pretty-printed JSON', async () => {
      mockServer()
      await mountPanel()
      expect(screen().get('pre').text()).toBe(JSON.stringify(COMPOSITION.composition, null, 2))
    })

    it('shows a loading indicator while the composition is pending', async () => {
      vi.mocked(api.get).mockReturnValue(new Promise(() => {}))
      await mountPanel()
      expect(pageText()).toContain('Loading...')
      expect(screen().find('pre').exists()).toBe(false)
    })

    it('fetches info for each archetype and shows description and CKM link', async () => {
      mockServer()
      await mountPanel()
      expect(archetypeCalls().map((c) => c[0])).toEqual([
        `/api/observations/openehr/archetypes/${BP}`,
        `/api/observations/openehr/archetypes/${PULSE}`,
      ])
      expect(pageText()).toContain(`About ${BP}`)
      const link = screen().get(`a[href="https://ckm.example/${BP}"]`)
      expect(link.attributes('target')).toBe('_blank')
    })

    it('omits the CKM link when an archetype has none', async () => {
      mockServer({ archetypes: { [BP]: { archetype_id: BP, description: 'No link', ckm_url: null } } })
      await mountPanel()
      expect(pageText()).toContain('No link')
      expect(screen().find(`a[href="https://ckm.example/${BP}"]`).exists()).toBe(false)
      expect(screen().find(`a[href="https://ckm.example/${PULSE}"]`).exists()).toBe(true)
    })

    it('still lists an archetype whose info could not be loaded', async () => {
      mockServer({ archetypes: { [BP]: new Error('404') } })
      await mountPanel()
      expect(pageText()).toContain(BP)
      expect(pageText()).not.toContain(`About ${BP}`)
      expect(pageText()).toContain(`About ${PULSE}`)
    })

    it('shows "not available" when the composition cannot be loaded', async () => {
      mockServer({ composition: new Error('boom') })
      await mountPanel()
      expect(pageText()).toContain('Composition data not available.')
      expect(screen().find('pre').exists()).toBe(false)
    })

    // The vitals store catches its own errors and returns null, so the component's
    // "Failed to load openEHR data" banner and Retry button are unreachable today.
    // Documents current behaviour.
    it('currently never shows the error banner or Retry button', async () => {
      mockServer({ composition: new Error('boom') })
      await mountPanel()
      expect(pageText()).not.toContain('Failed to load openEHR data')
      expect(screen().findAll('button').some((b) => b.text() === 'Retry')).toBe(false)
    })
  })

  describe('format tabs', () => {
    const structuredTab = () =>
      screen().findAll('button').find((b) => b.text() === 'STRUCTURED')!

    it('offers FLAT and STRUCTURED tabs with FLAT selected', async () => {
      mockServer()
      await mountPanel()
      const tabs = screen().findAll('[role="tab"]')
      expect(tabs.map((t) => t.text())).toEqual(['FLAT', 'STRUCTURED'])
      expect(tabs[0].attributes('data-state')).toBe('active')
    })

    it('re-fetches the composition in the chosen format without re-fetching archetypes', async () => {
      mockServer()
      await mountPanel()
      await structuredTab().trigger('mousedown', { button: 0, ctrlKey: false })
      await flushPromises()
      expect(compositionCalls()).toHaveLength(2)
      expect(compositionCalls()[1][1]).toEqual({ patient_id: 'p-1', format: 'STRUCTURED' })
      expect(archetypeCalls()).toHaveLength(2)
    })

    it('ignores a stale response when the format is switched quickly', async () => {
      const resolvers: Array<(v: unknown) => void> = []
      vi.mocked(api.get).mockImplementation((url: string, params?: Record<string, unknown>) => {
        if (url.includes('/compositions/')) {
          return new Promise((resolve) => {
            resolvers.push(() =>
              resolve({ format: params?.format, template_id: 't', composition: { answer: params?.format } }),
            )
          })
        }
        return Promise.resolve({ archetype_id: 'x', description: 'd', ckm_url: null })
      })
      await mountPanel()
      // First (FLAT) request is still pending; switch to STRUCTURED
      await structuredTab().trigger('mousedown', { button: 0, ctrlKey: false })
      await flushPromises()
      expect(resolvers).toHaveLength(2)
      // The newer (STRUCTURED) request resolves first, then the stale FLAT one
      resolvers[1](null)
      await flushPromises()
      resolvers[0](null)
      await flushPromises()
      expect(pageText()).toContain('"answer": "STRUCTURED"')
      expect(pageText()).not.toContain('"answer": "FLAT"')
    })
  })

  describe('copying', () => {
    it('copies a FLAT path and shows a check mark for two seconds', async () => {
      mockServer()
      await mountPanel()
      vi.useFakeTimers()
      const copyButtons = screen()
        .findAll('code')
        .filter((c) => c.text() === 'vitals/blood_pressure/any_event/systolic')
        .map((c) => c.element.parentElement!.querySelector('button')!)
      expect(copyButtons).toHaveLength(1)
      copyButtons[0].click()
      await vi.advanceTimersByTimeAsync(0)
      expect(writeText).toHaveBeenCalledWith('vitals/blood_pressure/any_event/systolic')
      expect(copyButtons[0].querySelector('.text-green-600')).not.toBeNull()
      await vi.advanceTimersByTimeAsync(1900)
      expect(copyButtons[0].querySelector('.text-green-600')).not.toBeNull()
      await vi.advanceTimersByTimeAsync(200)
      expect(copyButtons[0].querySelector('.text-green-600')).toBeNull()
    })

    it('copies the formatted composition', async () => {
      mockServer()
      await mountPanel()
      const pre = screen().get('pre').element
      pre.parentElement!.querySelector('button')!.click()
      await flushPromises()
      expect(writeText).toHaveBeenCalledWith(JSON.stringify(COMPOSITION.composition, null, 2))
    })

    it('does not throw when the clipboard is unavailable', async () => {
      mockServer()
      await mountPanel()
      writeText.mockRejectedValueOnce(new Error('denied'))
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      screen().get('pre').element.parentElement!.querySelector('button')!.click()
      await flushPromises()
      expect(errorSpy).toHaveBeenCalled()
      errorSpy.mockRestore()
    })
  })

  it('the Close button emits update:open=false', async () => {
    mockServer()
    await mountPanel()
    const close = screen().findAll('button').find((b) => b.text() === 'Close')!
    await close.trigger('click')
    expect(wrapper!.emitted('update:open')).toEqual([[false]])
  })
})
