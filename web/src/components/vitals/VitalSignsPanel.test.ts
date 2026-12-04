import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { SelectRoot } from 'radix-vue'
import { api } from '@/lib/api'
import type { VitalSignsReading } from '@/types'
import VitalSignsPanel from './VitalSignsPanel.vue'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const reading = (id: string): VitalSignsReading =>
  ({
    id,
    patient_id: 'p-1',
    encounter_id: 'e-1',
    recorded_at: '2026-03-10T12:00:00Z',
    systolic: 120,
    diastolic: 80,
    pulse_rate: 70,
    created_at: '2026-03-10T12:00:00Z',
    openehr_metadata: {},
  }) as VitalSignsReading

// The chart needs a canvas, and the dialog and metadata panel are covered by their own tests.
const ChartStub = defineComponent({
  name: 'VitalSignsChart',
  props: { readings: { type: Array, default: () => [] } },
  emits: ['selectReading'],
  setup: (props) => () => h('div', { 'data-test': 'chart' }, `chart:${props.readings.length}`),
})
const DialogStub = defineComponent({
  name: 'RecordVitalsDialog',
  props: { open: Boolean, patientId: String, patientName: String },
  emits: ['update:open', 'created'],
  setup: () => () => h('div', { 'data-test': 'record-dialog' }),
})
const MetadataStub = defineComponent({
  name: 'OpenEHRMetadataPanel',
  props: { open: Boolean, reading: Object, patientId: String },
  emits: ['update:open'],
  setup: () => () => h('div', { 'data-test': 'metadata' }),
})

const NOW = new Date('2026-04-01T12:00:00.000Z')
let wrapper: VueWrapper | undefined

async function mountPanel(props: { patientId: string; patientName?: string } = { patientId: 'p-1' }) {
  wrapper = mount(VitalSignsPanel, {
    props,
    global: {
      stubs: {
        VitalSignsChart: ChartStub,
        RecordVitalsDialog: DialogStub,
        OpenEHRMetadataPanel: MetadataStub,
      },
    },
  })
  await flushPromises()
  return wrapper
}

const button = (label: string) => wrapper!.findAll('button').find((b) => b.text().includes(label))!
const refreshButton = () => wrapper!.findAll('button').find((b) => b.text() === '' && !b.attributes('role'))!
const calls = () => vi.mocked(api.get).mock.calls
const lastParams = () => calls().at(-1)![1] as Record<string, string | number>
const daysBetween = (p: Record<string, string | number>) =>
  Math.round((Date.parse(String(p.to_date)) - Date.parse(String(p.from_date))) / 86_400_000)

describe('VitalSignsPanel', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    setActivePinia(createPinia())
    vi.mocked(api.get).mockReset()
    vi.mocked(api.get).mockResolvedValue({ items: [reading('r1'), reading('r2')], total: 2 })
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    vi.useRealTimers()
  })

  describe('loading', () => {
    it('fetches the last 30 days for the patient on mount', async () => {
      await mountPanel()
      expect(calls()).toHaveLength(1)
      expect(calls()[0][0]).toBe('/api/observations/vital-signs')
      expect(lastParams()).toMatchObject({ patient_id: 'p-1', to_date: NOW.toISOString() })
      expect(daysBetween(lastParams())).toBe(30)
    })

    it('shows a loading message while the first fetch is pending', async () => {
      vi.mocked(api.get).mockReturnValue(new Promise(() => {}))
      await mountPanel()
      expect(wrapper!.text()).toContain('Loading vital signs...')
      expect(wrapper!.find('[data-test="chart"]').exists()).toBe(false)
    })

    it('shows the store error instead of the chart and table', async () => {
      vi.mocked(api.get).mockRejectedValue(new Error('EHRBase unavailable'))
      await mountPanel()
      expect(wrapper!.text()).toContain('EHRBase unavailable')
      expect(wrapper!.find('[data-test="chart"]').exists()).toBe(false)
      expect(wrapper!.text()).not.toContain('Recent Readings')
    })

    it('passes the readings to the chart and the table', async () => {
      await mountPanel()
      expect(wrapper!.get('[data-test="chart"]').text()).toBe('chart:2')
      expect(wrapper!.text()).toContain('Recent Readings')
      expect(wrapper!.findAll('tbody tr')).toHaveLength(2)
    })

    it('shows the empty table state when there are no readings', async () => {
      vi.mocked(api.get).mockResolvedValue({ items: [], total: 0 })
      await mountPanel()
      expect(wrapper!.text()).toContain('No vital signs recorded yet.')
    })

    it('shows the reading count only when there are readings', async () => {
      await mountPanel()
      expect(wrapper!.text()).toContain('(2 readings)')
      wrapper!.unmount()
      vi.mocked(api.get).mockResolvedValue({ items: [], total: 0 })
      await mountPanel()
      expect(wrapper!.text()).not.toContain('readings)')
    })

    it('refetches for the new patient when the patient changes', async () => {
      await mountPanel()
      await wrapper!.setProps({ patientId: 'p-2' })
      await flushPromises()
      expect(calls()).toHaveLength(2)
      expect(lastParams().patient_id).toBe('p-2')
    })

    it('refetches when the refresh button is clicked', async () => {
      await mountPanel()
      await refreshButton().trigger('click')
      await flushPromises()
      expect(calls()).toHaveLength(2)
    })

    it('disables the refresh button while loading', async () => {
      vi.mocked(api.get).mockReturnValue(new Promise(() => {}))
      await mountPanel()
      expect(refreshButton().attributes('disabled')).toBeDefined()
    })
  })

  describe('date range', () => {
    it.each([
      ['7', 7, 'Last 7 days'],
      ['90', 90, 'Last 90 days'],
      ['365', 365, 'Last year'],
    ])('refetches %s days when the range changes and updates the label', async (value, days, label) => {
      await mountPanel()
      expect(wrapper!.text()).toContain('Last 30 days')
      wrapper!.findComponent(SelectRoot).vm.$emit('update:modelValue', value)
      await flushPromises()
      expect(calls()).toHaveLength(2)
      expect(daysBetween(lastParams())).toBe(days)
      expect(wrapper!.text()).toContain(label)
    })
  })

  describe('record vitals dialog', () => {
    it('is closed initially and opens from the Record Vitals button', async () => {
      await mountPanel({ patientId: 'p-1', patientName: 'Ada Lovelace' })
      const dialog = () => wrapper!.findComponent(DialogStub)
      expect(dialog().props('open')).toBe(false)
      await button('Record Vitals').trigger('click')
      expect(dialog().props('open')).toBe(true)
      expect(dialog().props('patientId')).toBe('p-1')
      expect(dialog().props('patientName')).toBe('Ada Lovelace')
    })

    it('closes and reloads the readings after a reading is created', async () => {
      await mountPanel()
      await button('Record Vitals').trigger('click')
      wrapper!.findComponent(DialogStub).vm.$emit('created')
      await flushPromises()
      expect(wrapper!.findComponent(DialogStub).props('open')).toBe(false)
      expect(calls()).toHaveLength(2)
    })

    it('can be closed via v-model without reloading', async () => {
      await mountPanel()
      await button('Record Vitals').trigger('click')
      wrapper!.findComponent(DialogStub).vm.$emit('update:open', false)
      await flushPromises()
      expect(wrapper!.findComponent(DialogStub).props('open')).toBe(false)
      expect(calls()).toHaveLength(1)
    })
  })

  describe('openEHR panel', () => {
    it('is closed with no reading initially', async () => {
      await mountPanel()
      const panel = wrapper!.findComponent(MetadataStub)
      expect(panel.props('open')).toBe(false)
      expect(panel.props('reading')).toBeNull()
      expect(panel.props('patientId')).toBe('p-1')
    })

    it('opens for the reading chosen in the table', async () => {
      await mountPanel()
      await wrapper!.findAll('tbody button')[0].trigger('click')
      const panel = wrapper!.findComponent(MetadataStub)
      expect(panel.props('open')).toBe(true)
      expect((panel.props('reading') as VitalSignsReading).id).toMatch(/^r[12]$/)
    })

    it('opens for the reading chosen in the chart', async () => {
      await mountPanel()
      const r = reading('r2')
      wrapper!.findComponent(ChartStub).vm.$emit('selectReading', r)
      await flushPromises()
      const panel = wrapper!.findComponent(MetadataStub)
      expect(panel.props('open')).toBe(true)
      expect(panel.props('reading')).toEqual(r)
    })
  })
})
