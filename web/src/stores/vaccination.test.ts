import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { api } from '@/lib/api'
import { useVaccinationStore } from './vaccination'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), upload: vi.fn() },
}))

const list = { items: [{ composition_uid: 'c1' }], total: 1, duplicate_groups: [['c1', 'c2']] }

describe('vaccination store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(api.get).mockReset()
    vi.mocked(api.upload).mockReset()
  })

  it('fetches the list', async () => {
    vi.mocked(api.get).mockResolvedValue(list)
    const store = useVaccinationStore()
    await store.fetchVaccinations('p 1')
    expect(api.get).toHaveBeenCalledWith('/api/patients/p%201/vaccinations')
    expect(store.total).toBe(1)
    expect(store.duplicateGroups).toEqual([['c1', 'c2']])
  })

  it('records an error and clears items when fetching fails', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('boom'))
    const store = useVaccinationStore()
    await store.fetchVaccinations('p1')
    expect(store.error).toBe('boom')
    expect(store.items).toEqual([])
    expect(store.loading).toBe(false)
  })

  it('uploads a file as multipart and refreshes the list', async () => {
    const result = { created: 2, skipped_existing: 0, errors: 0, skipped_documents: [], results: [] }
    vi.mocked(api.upload).mockResolvedValue(result)
    vi.mocked(api.get).mockResolvedValue(list)
    const store = useVaccinationStore()
    const file = new File(['{}'], 'b.json', { type: 'application/json' })
    expect(await store.importFile('p1', file)).toEqual(result)
    const [endpoint, form] = vi.mocked(api.upload).mock.calls[0]
    expect(endpoint).toBe('/api/patients/p1/vaccinations/import')
    expect((form as FormData).get('file')).toBeInstanceOf(File)
    expect(api.get).toHaveBeenCalledTimes(1)
    expect(store.importing).toBe(false)
  })

  it('returns null and sets error when import fails', async () => {
    vi.mocked(api.upload).mockRejectedValue(new Error('Invalid upload'))
    const store = useVaccinationStore()
    expect(await store.importFile('p1', new File([], 'x.zip'))).toBeNull()
    expect(store.error).toBe('Invalid upload')
  })

  it('exports the bundle', async () => {
    vi.mocked(api.get).mockResolvedValue({ resourceType: 'Bundle' })
    const store = useVaccinationStore()
    expect(await store.exportBundle('p1')).toEqual({ resourceType: 'Bundle' })
    expect(api.get).toHaveBeenCalledWith('/api/patients/p1/vaccinations/export')
  })
})
