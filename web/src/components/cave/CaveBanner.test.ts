import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { api } from '@/lib/api'
import type { CaveEntry, CaveSummary } from '@/types/cave'
import CaveBanner from './CaveBanner.vue'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const entry = (id: string, overrides: Partial<CaveEntry> = {}): CaveEntry => ({
  id,
  ehr_id: 'ehr-1',
  patient_id: 'p-1',
  substance: `Substance ${id}`,
  category: 'food',
  reaction_type: 'allergy',
  criticality: 'high',
  status: 'active',
  onset_date: null,
  recorded_date: '2026-01-01T00:00:00Z',
  last_updated: '2026-01-01T00:00:00Z',
  comment: null,
  reactions: [],
  composition_uid: `${id}::host::1`,
  template_id: 't',
  archetype_ids: [],
  ...overrides,
})

const summary = (overrides: Partial<CaveSummary> = {}): CaveSummary => ({
  patient_id: 'p-1',
  total_active: 0,
  has_high_criticality: false,
  has_nka_declaration: false,
  entries: [],
  ...overrides,
})

async function mountBanner(patientId = 'p-1') {
  const wrapper = mount(CaveBanner, { props: { patientId } })
  await flushPromises()
  return wrapper
}

describe('CaveBanner', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(api.get).mockReset()
  })

  it('fetches the summary for the patient on mount', async () => {
    vi.mocked(api.get).mockResolvedValue(summary())
    await mountBanner('p/1')
    expect(api.get).toHaveBeenCalledWith('/api/cave/summary/p%2F1')
  })

  it('re-fetches when the patientId prop changes', async () => {
    vi.mocked(api.get).mockResolvedValue(summary())
    const wrapper = await mountBanner('p-1')
    await wrapper.setProps({ patientId: 'p-2' })
    expect(api.get).toHaveBeenLastCalledWith('/api/cave/summary/p-2')
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('renders nothing while the first load is in flight', () => {
    vi.mocked(api.get).mockReturnValue(new Promise(() => {}))
    const wrapper = mount(CaveBanner, { props: { patientId: 'p-1' } })
    expect(wrapper.text()).toBe('')
  })

  describe('active allergies', () => {
    it('lists each entry with its substance, criticality and category', async () => {
      vi.mocked(api.get).mockResolvedValue(
        summary({
          total_active: 2,
          has_high_criticality: true,
          entries: [
            entry('1', { substance: 'Penicillin', category: 'medication', criticality: 'high' }),
            entry('2', { substance: 'Latex', category: 'environment', criticality: 'low' }),
          ],
        }),
      )
      const text = (await mountBanner()).text()
      expect(text).toContain('CAVE')
      expect(text).toContain('(2 active)')
      expect(text).toContain('Penicillin')
      expect(text).toContain('High')
      expect(text).toContain('Medication')
      expect(text).toContain('Latex')
      expect(text).toContain('Low')
      expect(text).toContain('Environment')
    })

    it('uses the red style when any entry is high criticality', async () => {
      vi.mocked(api.get).mockResolvedValue(
        summary({ total_active: 1, has_high_criticality: true, entries: [entry('1')] }),
      )
      const box = (await mountBanner()).get('.border-2')
      expect(box.classes()).toContain('border-red-300')
      expect(box.classes()).not.toContain('border-yellow-300')
    })

    it('uses the yellow style when none are high criticality', async () => {
      vi.mocked(api.get).mockResolvedValue(
        summary({
          total_active: 1,
          has_high_criticality: false,
          entries: [entry('1', { criticality: 'low' })],
        }),
      )
      const box = (await mountBanner()).get('.border-2')
      expect(box.classes()).toContain('border-yellow-300')
      expect(box.classes()).not.toContain('border-red-300')
    })

    it.each([
      ['high', 'bg-red-100'],
      ['low', 'bg-yellow-100'],
      ['indeterminate', 'bg-orange-100'],
    ] as const)('colours a %s criticality chip %s', async (criticality, cls) => {
      vi.mocked(api.get).mockResolvedValue(
        summary({ total_active: 1, entries: [entry('1', { substance: 'X', criticality })] }),
      )
      const chip = (await mountBanner()).findAll('div.inline-flex').find((d) => d.text().includes('X'))!
      expect(chip.classes()).toContain(cls)
    })

    it('every colour class has a dark-mode counterpart', async () => {
      vi.mocked(api.get).mockResolvedValue(
        summary({ total_active: 1, has_high_criticality: true, entries: [entry('1')] }),
      )
      const html = (await mountBanner()).html()
      expect(html).toContain('dark:bg-red-950')
      expect(html).toContain('dark:border-red-800')
    })

    it('shows a "Manage" button that emits manage', async () => {
      vi.mocked(api.get).mockResolvedValue(summary({ total_active: 1, entries: [entry('1')] }))
      const wrapper = await mountBanner()
      const button = wrapper.get('button')
      expect(button.text()).toBe('Manage')
      await button.trigger('click')
      expect(wrapper.emitted('manage')).toHaveLength(1)
    })
  })

  describe('no active allergies', () => {
    it('shows "No Known Allergies" when NKA is declared', async () => {
      vi.mocked(api.get).mockResolvedValue(summary({ has_nka_declaration: true }))
      const wrapper = await mountBanner()
      expect(wrapper.text()).toContain('CAVE: No Known Allergies')
      expect(wrapper.find('.border-green-300').exists()).toBe(true)
      expect(wrapper.get('button').text()).toBe('Manage')
    })

    it('active allergies take precedence over an NKA declaration', async () => {
      vi.mocked(api.get).mockResolvedValue(
        summary({ total_active: 1, has_nka_declaration: true, entries: [entry('1')] }),
      )
      const text = (await mountBanner()).text()
      expect(text).not.toContain('No Known Allergies')
      expect(text).toContain('(1 active)')
    })

    it('shows "Not Yet Assessed" with a Record button when nothing is recorded', async () => {
      vi.mocked(api.get).mockResolvedValue(summary())
      const wrapper = await mountBanner()
      expect(wrapper.text()).toContain('CAVE: Not Yet Assessed')
      expect(wrapper.text()).toContain('No allergy information has been recorded')
      const button = wrapper.get('button')
      expect(button.text()).toBe('Record')
      await button.trigger('click')
      expect(wrapper.emitted('manage')).toHaveLength(1)
    })
  })

  describe('error state', () => {
    it('shows "Status Unavailable" with a Manage button when the fetch fails', async () => {
      vi.mocked(api.get).mockRejectedValue(new Error('boom'))
      const wrapper = await mountBanner()
      expect(wrapper.text()).toContain('CAVE: Status Unavailable')
      const button = wrapper.get('button')
      expect(button.text()).toBe('Manage')
      await button.trigger('click')
      expect(wrapper.emitted('manage')).toHaveLength(1)
    })

    it('does not claim "Not Yet Assessed" when the status is unknown', async () => {
      vi.mocked(api.get).mockRejectedValue(new Error('boom'))
      expect((await mountBanner()).text()).not.toContain('Not Yet Assessed')
    })
  })
})
