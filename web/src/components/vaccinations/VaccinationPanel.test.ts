import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth'
import VaccinationPanel from './VaccinationPanel.vue'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), upload: vi.fn() },
}))

const item = (id: string, over: Record<string, unknown> = {}) => ({
  composition_uid: id,
  identifier: id,
  vaccine: { system: 's', code: '450', display: 'FSME-Immun CC' },
  occurrence: '2022-05-01T00:00:00Z',
  target_diseases: [{ system: 'snomed', code: '1', display: 'Tick-borne encephalitis' }],
  dose_number: 2,
  lot_number: 'L1',
  performer_name: null,
  organization_name: 'Praxis',
  author_kind: 'practitioner',
  author_name: null,
  probable_duplicate: false,
  duplicate_of: [],
  ...over,
})

async function mountPanel(items: unknown[], role: 'CLINICIAN' | 'READONLY' = 'CLINICIAN') {
  vi.mocked(api.get).mockResolvedValue({ items, total: items.length, duplicate_groups: [] })
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.user = { role } as never
  const wrapper = mount(VaccinationPanel, { props: { patientId: 'p-1' }, global: { plugins: [pinia] } })
  await flushPromises()
  return wrapper
}

describe('VaccinationPanel', () => {
  beforeEach(() => vi.mocked(api.get).mockReset())

  it('shows an empty state', async () => {
    const w = await mountPanel([])
    expect(w.find('[data-test="empty"]').exists()).toBe(true)
    expect(w.find('[data-test="export-button"]').attributes('disabled')).toBeDefined()
  })

  it('groups rows by target disease', async () => {
    const w = await mountPanel([item('a'), item('b')])
    expect(w.find('[data-test="group-snomed|1"]').text()).toContain('Tick-borne encephalitis')
    expect(w.findAll('[data-test="vaccination-row"]')).toHaveLength(2)
  })

  it('flags probable duplicates and self-entered records', async () => {
    const w = await mountPanel([
      item('a', { probable_duplicate: true }),
      item('b', { author_kind: 'patient' }),
    ])
    expect(w.findAll('[data-test="duplicate-badge"]')).toHaveLength(1)
    expect(w.find('[data-test="duplicate-summary"]').text()).toContain('1 records')
    expect(w.findAll('[data-test="self-entered"]')).toHaveLength(1)
  })

  it('hides import for read-only users', async () => {
    const w = await mountPanel([item('a')], 'READONLY')
    expect(w.find('[data-test="import-button"]').exists()).toBe(false)
  })

  it('shows the import summary after uploading', async () => {
    const w = await mountPanel([])
    vi.mocked(api.upload).mockResolvedValue({
      created: 3, skipped_existing: 1, errors: 0, skipped_documents: ['a.pdf'], results: [],
    })
    const input = w.find('[data-test="import-input"]')
    Object.defineProperty(input.element, 'files', { value: [new File(['{}'], 'b.json')], configurable: true })
    await input.trigger('change')
    await flushPromises()
    const text = w.find('[data-test="import-result"]').text()
    expect(text).toContain('3 new')
    expect(text).toContain('1 already present')
    expect(text).toContain('1 non-VACD documents skipped')
  })
})
