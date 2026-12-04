import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import type { VitalSignsReading } from '@/types'
import VitalSignsTable from './VitalSignsTable.vue'

const reading = (id: string, overrides: Partial<VitalSignsReading> = {}): VitalSignsReading =>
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
    ...overrides,
  }) as VitalSignsReading

const mountTable = (readings: VitalSignsReading[]) =>
  mount(VitalSignsTable, { props: { readings } })

describe('VitalSignsTable', () => {
  it('shows the empty state when there are no readings', () => {
    const wrapper = mountTable([])
    expect(wrapper.text()).toContain('No vital signs recorded yet.')
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
  })

  it('sorts readings most recent first without mutating the prop', () => {
    const readings = [
      reading('old', { recorded_at: '2026-01-01T12:00:00Z', pulse_rate: 61 }),
      reading('new', { recorded_at: '2026-03-01T12:00:00Z', pulse_rate: 63 }),
      reading('mid', { recorded_at: '2026-02-01T12:00:00Z', pulse_rate: 62 }),
    ]
    const wrapper = mountTable(readings)
    const pulses = wrapper.findAll('tbody tr').map((r) => r.findAll('td')[2].text())
    expect(pulses.map((p) => parseInt(p))).toEqual([63, 62, 61])
    expect(readings.map((r) => r.id)).toEqual(['old', 'new', 'mid'])
  })

  it('formats blood pressure as systolic/diastolic with units', () => {
    const cell = mountTable([reading('a', { systolic: 118, diastolic: 76 })])
      .findAll('td')[1]
    expect(cell.text()).toContain('118/76')
    expect(cell.text()).toContain('mmHg')
  })

  it('shows an em dash and no unit when blood pressure is missing', () => {
    const cell = mountTable([reading('a', { systolic: null, diastolic: 80 })]).findAll('td')[1]
    expect(cell.text()).toContain('—')
    expect(cell.text()).not.toContain('mmHg')
  })

  it('shows an em dash and no unit when pulse is missing', () => {
    const cell = mountTable([reading('a', { pulse_rate: null })]).findAll('td')[2]
    expect(cell.text()).toContain('—')
    expect(cell.text()).not.toContain('bpm')
  })

  it.each([
    [120, 80, 'text-green-600'],
    [130, 85, 'text-yellow-600'],
    [150, 95, 'text-red-600'],
  ])('colours %i/%i blood pressure with %s', (systolic, diastolic, cls) => {
    const span = mountTable([reading('a', { systolic, diastolic })]).findAll('td')[1].get('span')
    expect(span.classes()).toContain(cls)
  })

  it.each([
    [72, 'text-green-600'],
    [55, 'text-yellow-600'],
    [110, 'text-yellow-600'],
  ])('colours pulse %i with %s', (pulse_rate, cls) => {
    const span = mountTable([reading('a', { pulse_rate })]).findAll('td')[2].get('span')
    expect(span.classes()).toContain(cls)
  })

  it('emits showOpenEHR with the reading when its button is clicked', async () => {
    const target = reading('b', { recorded_at: '2026-03-02T12:00:00Z' })
    const wrapper = mountTable([reading('a', { recorded_at: '2026-03-01T12:00:00Z' }), target])
    await wrapper.findAll('tbody tr')[0].get('button').trigger('click')
    expect(wrapper.emitted('showOpenEHR')).toEqual([[target]])
  })
})
