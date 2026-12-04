import { describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import type { ChartData, ChartOptions } from 'chart.js'
import type { VitalSignsReading } from '@/types'
import VitalSignsChart from './VitalSignsChart.vue'

// Chart.js needs a real canvas, so replace the wrapper with a stub that exposes its props
vi.mock('vue-chartjs', () => ({
  Line: defineComponent({
    name: 'Line',
    props: { data: { type: Object, required: true }, options: { type: Object, required: true } },
    setup: () => () => h('canvas'),
  }),
}))

const reading = (id: string, over: Partial<VitalSignsReading> = {}): VitalSignsReading =>
  ({
    id,
    patient_id: 'p-1',
    encounter_id: 'e-1',
    recorded_at: '2026-03-10T12:00:00Z',
    systolic: 120,
    diastolic: 80,
    pulse_rate: 70,
    created_at: '',
    openehr_metadata: {},
    ...over,
  }) as VitalSignsReading

const mountChart = (readings: VitalSignsReading[]) =>
  mount(VitalSignsChart, { props: { readings } })

const charts = (w: VueWrapper) => w.findAllComponents({ name: 'Line' })
const dataOf = (c: ReturnType<typeof charts>[number]) => c.props('data') as ChartData<'line'>
const optsOf = (c: ReturnType<typeof charts>[number]) => c.props('options') as ChartOptions<'line'>

type Click = (e: unknown, els: { index: number }[]) => void
type TitleFn = (items: { parsed: { x: number | null } }[]) => string
const clickOf = (c: ReturnType<typeof charts>[number]) => optsOf(c).onClick as unknown as Click
const titleFn = (c: ReturnType<typeof charts>[number]) =>
  optsOf(c).plugins!.tooltip!.callbacks!.title as unknown as TitleFn

describe('VitalSignsChart', () => {
  describe('which charts are shown', () => {
    it('shows the empty message when there are no readings', () => {
      const w = mountChart([])
      expect(charts(w)).toHaveLength(0)
      expect(w.text()).toContain('No vital signs recorded yet.')
      expect(w.text()).toContain('Record Vitals')
    })

    it('shows both charts when blood pressure and pulse are present', () => {
      const w = mountChart([reading('a')])
      expect(charts(w)).toHaveLength(2)
      expect(w.text()).not.toContain('No vital signs recorded yet.')
    })

    it('shows only the blood pressure chart when no reading has a pulse', () => {
      const w = mountChart([reading('a', { pulse_rate: null })])
      expect(charts(w)).toHaveLength(1)
      expect(dataOf(charts(w)[0]).datasets.map((d) => d.label)).toEqual(['Systolic', 'Diastolic'])
    })

    it('shows only the pulse chart when no reading has a systolic value', () => {
      const w = mountChart([reading('a', { systolic: null, diastolic: null })])
      expect(charts(w)).toHaveLength(1)
      expect(dataOf(charts(w)[0]).datasets.map((d) => d.label)).toEqual(['Pulse Rate'])
    })

    it('shows the empty message when every value is null', () => {
      const w = mountChart([reading('a', { systolic: null, diastolic: null, pulse_rate: null })])
      expect(charts(w)).toHaveLength(0)
      expect(w.text()).toContain('No vital signs recorded yet.')
    })

    it('treats a zero value as present data', () => {
      const w = mountChart([reading('a', { systolic: 0, diastolic: null, pulse_rate: 0 })])
      expect(charts(w)).toHaveLength(2)
    })

    it('shows the normal ranges under each chart', () => {
      const text = mountChart([reading('a')]).text()
      expect(text).toContain('Normal: 90-120/60-80 mmHg')
      expect(text).toContain('Normal: 60-100 bpm')
    })
  })

  describe('chart data', () => {
    const readings = [
      reading('late', { recorded_at: '2026-03-12T12:00:00Z', systolic: 130, diastolic: 85, pulse_rate: 75 }),
      reading('early', { recorded_at: '2026-03-10T12:00:00Z', systolic: 110, diastolic: 70, pulse_rate: 65 }),
      reading('mid', { recorded_at: '2026-03-11T12:00:00Z', systolic: null, diastolic: null, pulse_rate: 68 }),
    ]

    it('orders readings oldest first without mutating the prop', () => {
      const w = mountChart(readings)
      const [bp] = charts(w)
      expect((dataOf(bp).labels as Date[]).map((d) => d.toISOString())).toEqual([
        '2026-03-10T12:00:00.000Z',
        '2026-03-11T12:00:00.000Z',
        '2026-03-12T12:00:00.000Z',
      ])
      expect(readings.map((r) => r.id)).toEqual(['late', 'early', 'mid'])
    })

    it('plots systolic and diastolic in order, keeping gaps as null', () => {
      const [bp] = charts(mountChart(readings))
      const [sys, dia] = dataOf(bp).datasets
      expect(sys.data).toEqual([110, null, 130])
      expect(dia.data).toEqual([70, null, 85])
    })

    it('plots the pulse rate in order', () => {
      const pulse = charts(mountChart(readings))[1]
      expect(dataOf(pulse).datasets[0].data).toEqual([65, 68, 75])
    })

    it('updates when the readings change', async () => {
      const w = mountChart([reading('a', { systolic: 100 })])
      await w.setProps({ readings: [reading('a', { systolic: 100 }), reading('b', { systolic: 150, recorded_at: '2026-03-11T12:00:00Z' })] })
      expect(dataOf(charts(w)[0]).datasets[0].data).toEqual([100, 150])
    })
  })

  describe('chart options', () => {
    it('titles the charts and fixes the y ranges', () => {
      const [bp, pulse] = charts(mountChart([reading('a')]))
      expect(optsOf(bp).plugins!.title!.text).toBe('Blood Pressure (mmHg)')
      expect(optsOf(bp).scales!.y).toMatchObject({ min: 40, max: 200 })
      expect(optsOf(pulse).plugins!.title!.text).toBe('Pulse Rate (bpm)')
      expect(optsOf(pulse).scales!.y).toMatchObject({ min: 40, max: 140 })
    })

    it('uses a daily time axis', () => {
      for (const c of charts(mountChart([reading('a')]))) {
        expect(optsOf(c).scales!.x).toMatchObject({ type: 'time', time: { unit: 'day' } })
      }
    })

    it('formats the tooltip title as a local date and time', () => {
      const x = Date.parse('2026-03-10T12:00:00Z')
      const d = new Date(x)
      for (const c of charts(mountChart([reading('a')]))) {
        expect(titleFn(c)([{ parsed: { x } }])).toBe(`${d.toLocaleDateString()} ${d.toLocaleTimeString()}`)
      }
    })

    it('returns an empty tooltip title without a date', () => {
      for (const c of charts(mountChart([reading('a')]))) {
        expect(titleFn(c)([])).toBe('')
        expect(titleFn(c)([{ parsed: { x: null } }])).toBe('')
      }
    })
  })

  describe('selecting a reading', () => {
    const readings = [
      reading('late', { recorded_at: '2026-03-12T12:00:00Z' }),
      reading('early', { recorded_at: '2026-03-10T12:00:00Z' }),
    ]

    it.each([0, 1])('emits the reading for the clicked point on chart %i, by chronological index', (chart) => {
      const w = mountChart(readings)
      clickOf(charts(w)[chart])({}, [{ index: 0 }])
      clickOf(charts(w)[chart])({}, [{ index: 1 }])
      const emitted = w.emitted('selectReading')!.map((e) => (e[0] as VitalSignsReading).id)
      expect(emitted).toEqual(['early', 'late'])
    })

    it.each([0, 1])('ignores clicks that hit no point on chart %i', (chart) => {
      const w = mountChart(readings)
      clickOf(charts(w)[chart])({}, [])
      expect(w.emitted('selectReading')).toBeUndefined()
    })
  })
})
