import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { api } from '@/lib/api'
import type { CaveEntry, CaveSummary } from '@/types/cave'
import { useCaveStore } from './cave'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const entry = (id: string, overrides: Partial<CaveEntry> = {}): CaveEntry => ({
  id,
  ehr_id: 'ehr-1',
  patient_id: 'p-1',
  substance: 'Peanuts',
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
  template_id: 'Open CIS - Adverse Reaction List.v1',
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

describe('cave store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(api.get).mockReset()
    vi.mocked(api.post).mockReset()
    vi.mocked(api.patch).mockReset()
    vi.mocked(api.delete).mockReset()
  })

  describe('fetchEntries', () => {
    it('loads items and total, sending only the provided filters', async () => {
      vi.mocked(api.get).mockResolvedValue({ items: [entry('1'), entry('2')], total: 7 })
      const store = useCaveStore()
      await store.fetchEntries('p-1', 'active')
      expect(api.get).toHaveBeenCalledWith('/api/cave', { patient_id: 'p-1', status: 'active' })
      expect(store.entries).toHaveLength(2)
      expect(store.total).toBe(7)
      expect(store.loading).toBe(false)
      expect(store.error).toBeNull()
    })

    it('sends both status and category filters when given', async () => {
      vi.mocked(api.get).mockResolvedValue({ items: [], total: 0 })
      await useCaveStore().fetchEntries('p-1', 'active', 'food')
      expect(api.get).toHaveBeenCalledWith('/api/cave', {
        patient_id: 'p-1',
        status: 'active',
        category: 'food',
      })
    })

    it('clears stale entries up front and on failure, and records the error', async () => {
      const store = useCaveStore()
      store.entries = [entry('old')]
      store.total = 1
      vi.mocked(api.get).mockRejectedValue(new Error('boom'))
      await store.fetchEntries('p-1')
      expect(store.entries).toEqual([])
      expect(store.total).toBe(0)
      expect(store.error).toBe('boom')
      expect(store.loading).toBe(false)
    })

    it('uses a fallback message for non-Error rejections', async () => {
      vi.mocked(api.get).mockRejectedValue('nope')
      const store = useCaveStore()
      await store.fetchEntries('p-1')
      expect(store.error).toBe('Failed to fetch CAVE entries')
    })
  })

  describe('fetchSummary', () => {
    it('stores the summary and URL-encodes the patient id', async () => {
      vi.mocked(api.get).mockResolvedValue(summary({ total_active: 2 }))
      const store = useCaveStore()
      await store.fetchSummary('p/1')
      expect(api.get).toHaveBeenCalledWith('/api/cave/summary/p%2F1')
      expect(store.summary?.total_active).toBe(2)
    })

    it('nulls the summary and records the error on failure', async () => {
      const store = useCaveStore()
      store.summary = summary()
      vi.mocked(api.get).mockRejectedValue(new Error('down'))
      await store.fetchSummary('p-1')
      expect(store.summary).toBeNull()
      expect(store.error).toBe('down')
      expect(store.loading).toBe(false)
    })
  })

  describe('createEntry', () => {
    const payload = {
      patient_id: 'p-1',
      substance: 'Peanuts',
      category: 'food',
      reaction_type: 'allergy',
      criticality: 'high',
    } as const

    it('prepends the entry and increments the total', async () => {
      const store = useCaveStore()
      store.entries = [entry('1')]
      store.total = 1
      vi.mocked(api.post).mockResolvedValue(entry('2'))
      const created = await store.createEntry(payload)
      expect(api.post).toHaveBeenCalledWith('/api/cave', payload)
      expect(created?.id).toBe('2')
      expect(store.entries.map((e) => e.id)).toEqual(['2', '1'])
      expect(store.total).toBe(2)
    })

    it('returns null, leaves state untouched and sets the error on failure', async () => {
      const store = useCaveStore()
      store.entries = [entry('1')]
      store.total = 1
      vi.mocked(api.post).mockRejectedValue(new Error('invalid'))
      await expect(store.createEntry(payload)).resolves.toBeNull()
      expect(store.entries).toHaveLength(1)
      expect(store.total).toBe(1)
      expect(store.error).toBe('invalid')
      expect(store.loading).toBe(false)
    })
  })

  describe('updateEntry', () => {
    it('PATCHes the encoded URL and replaces the matching entry only', async () => {
      const store = useCaveStore()
      store.entries = [entry('a'), entry('b')]
      vi.mocked(api.patch).mockResolvedValue(entry('b', { status: 'resolved' }))
      const updated = await store.updateEntry('b', 'p/1', { status: 'resolved' })
      expect(api.patch).toHaveBeenCalledWith('/api/cave/b?patient_id=p%2F1', {
        status: 'resolved',
      })
      expect(updated?.status).toBe('resolved')
      expect(store.entries[1].status).toBe('resolved')
      expect(store.entries[0].status).toBe('active')
    })

    it('still returns the entry when it is not in the local list', async () => {
      const store = useCaveStore()
      store.entries = [entry('a')]
      vi.mocked(api.patch).mockResolvedValue(entry('z'))
      await expect(store.updateEntry('z', 'p-1', { comment: 'x' })).resolves.toMatchObject({
        id: 'z',
      })
      expect(store.entries.map((e) => e.id)).toEqual(['a'])
    })

    it('returns null and sets the error on failure', async () => {
      vi.mocked(api.patch).mockRejectedValue(new Error('conflict'))
      const store = useCaveStore()
      await expect(store.updateEntry('a', 'p-1', {})).resolves.toBeNull()
      expect(store.error).toBe('conflict')
      expect(store.loading).toBe(false)
    })
  })

  describe('deleteEntry', () => {
    it('removes the entry and decrements the total', async () => {
      const store = useCaveStore()
      store.entries = [entry('a'), entry('b')]
      store.total = 2
      vi.mocked(api.delete).mockResolvedValue(undefined)
      await expect(store.deleteEntry('a', 'p-1')).resolves.toBe(true)
      expect(api.delete).toHaveBeenCalledWith('/api/cave/a?patient_id=p-1')
      expect(store.entries.map((e) => e.id)).toEqual(['b'])
      expect(store.total).toBe(1)
    })

    it('never lets the total go below zero', async () => {
      const store = useCaveStore()
      store.total = 0
      vi.mocked(api.delete).mockResolvedValue(undefined)
      await store.deleteEntry('a', 'p-1')
      expect(store.total).toBe(0)
    })

    it('keeps state and returns false on failure', async () => {
      const store = useCaveStore()
      store.entries = [entry('a')]
      store.total = 1
      vi.mocked(api.delete).mockRejectedValue(new Error('forbidden'))
      await expect(store.deleteEntry('a', 'p-1')).resolves.toBe(false)
      expect(store.entries).toHaveLength(1)
      expect(store.total).toBe(1)
      expect(store.error).toBe('forbidden')
    })
  })

  describe.each([
    {
      name: 'recordNka',
      call: (s: ReturnType<typeof useCaveStore>) => s.recordNka('p/1'),
      mutation: () => vi.mocked(api.post),
      expectedCall: ['/api/cave/nka', { patient_id: 'p/1' }],
      failure: 'Failed to record NKA',
    },
    {
      name: 'removeNka',
      call: (s: ReturnType<typeof useCaveStore>) => s.removeNka('p/1'),
      mutation: () => vi.mocked(api.delete),
      expectedCall: ['/api/cave/nka?patient_id=p%2F1'],
      failure: 'Failed to remove NKA declaration',
    },
  ])('$name', ({ call, mutation, expectedCall, failure }) => {
    it('performs the mutation, then refreshes the summary', async () => {
      mutation().mockResolvedValue(undefined)
      vi.mocked(api.get).mockResolvedValue(summary({ has_nka_declaration: true }))
      const store = useCaveStore()
      await expect(call(store)).resolves.toBe(true)
      expect(mutation()).toHaveBeenCalledWith(...expectedCall)
      expect(api.get).toHaveBeenCalledWith('/api/cave/summary/p%2F1')
      expect(store.summary?.has_nka_declaration).toBe(true)
      expect(store.loading).toBe(false)
    })

    it('returns false without refreshing when the mutation fails', async () => {
      mutation().mockRejectedValue(new Error('denied'))
      const store = useCaveStore()
      await expect(call(store)).resolves.toBe(false)
      expect(api.get).not.toHaveBeenCalled()
      expect(store.error).toBe('denied')
      expect(store.loading).toBe(false)
    })

    it('uses a fallback message for non-Error rejections', async () => {
      mutation().mockRejectedValue('nope')
      const store = useCaveStore()
      await call(store)
      expect(store.error).toBe(failure)
    })

    it('still reports success if only the follow-up summary refresh fails', async () => {
      mutation().mockResolvedValue(undefined)
      vi.mocked(api.get).mockRejectedValue(new Error('refresh failed'))
      const store = useCaveStore()
      await expect(call(store)).resolves.toBe(true)
      expect(store.error).toBe('refresh failed')
      expect(store.loading).toBe(false)
    })
  })

  it('clearEntries resets all data and the error', () => {
    const store = useCaveStore()
    store.entries = [entry('a')]
    store.summary = summary()
    store.total = 1
    store.error = 'old'
    store.clearEntries()
    expect(store.entries).toEqual([])
    expect(store.summary).toBeNull()
    expect(store.total).toBe(0)
    expect(store.error).toBeNull()
  })
})
