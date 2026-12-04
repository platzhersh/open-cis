import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { api } from '@/lib/api'
import type { Encounter, EncounterCreate } from '@/types'
import { useEncounterStore } from './encounter'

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

describe('encounter store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(api.get).mockReset()
    vi.mocked(api.post).mockReset()
    vi.mocked(api.patch).mockReset()
    vi.mocked(api.delete).mockReset()
  })

  describe('fetchEncounters', () => {
    it('loads all encounters without params when no patient is given', async () => {
      vi.mocked(api.get).mockResolvedValue([encounter('1'), encounter('2')])
      const store = useEncounterStore()
      await store.fetchEncounters()
      expect(api.get).toHaveBeenCalledWith('/api/encounters', undefined)
      expect(store.encounters).toHaveLength(2)
      expect(store.loading).toBe(false)
      expect(store.error).toBeNull()
    })

    it('filters by patient_id when given', async () => {
      vi.mocked(api.get).mockResolvedValue([])
      await useEncounterStore().fetchEncounters('p-1')
      expect(api.get).toHaveBeenCalledWith('/api/encounters', { patient_id: 'p-1' })
    })

    it('ignores a slow response from an older request (no cross-patient leak)', async () => {
      let resolveA!: (v: Encounter[]) => void
      vi.mocked(api.get)
        .mockImplementationOnce(() => new Promise<Encounter[]>((r) => { resolveA = r }))
        .mockResolvedValueOnce([encounter('b1', { patient_id: 'p-b' })])
      const store = useEncounterStore()
      const a = store.fetchEncounters('p-a')
      await store.fetchEncounters('p-b')
      resolveA([encounter('a1', { patient_id: 'p-a' })])
      await a
      expect(store.encounters.map((e) => e.id)).toEqual(['b1'])
      expect(store.loading).toBe(false)
    })

    it('does not let an older failed request set the error or clear loading', async () => {
      let rejectA!: (e: Error) => void
      let resolveB!: (v: Encounter[]) => void
      vi.mocked(api.get)
        .mockImplementationOnce(() => new Promise<Encounter[]>((_, rej) => { rejectA = rej }))
        .mockImplementationOnce(() => new Promise<Encounter[]>((r) => { resolveB = r }))
      const store = useEncounterStore()
      const a = store.fetchEncounters('p-a')
      const b = store.fetchEncounters('p-b')
      rejectA(new Error('stale'))
      await a
      expect(store.error).toBeNull()
      expect(store.loading).toBe(true)
      resolveB([])
      await b
      expect(store.loading).toBe(false)
    })

    it('records the error and resets loading on failure', async () => {
      vi.mocked(api.get).mockRejectedValue(new Error('boom'))
      const store = useEncounterStore()
      await store.fetchEncounters()
      expect(store.error).toBe('boom')
      expect(store.loading).toBe(false)
    })

    it('uses a fallback message for non-Error rejections', async () => {
      vi.mocked(api.get).mockRejectedValue('nope')
      const store = useEncounterStore()
      await store.fetchEncounters()
      expect(store.error).toBe('Failed to fetch encounters')
    })

    it('clears a previous error on the next call', async () => {
      const store = useEncounterStore()
      store.error = 'old'
      vi.mocked(api.get).mockResolvedValue([])
      await store.fetchEncounters()
      expect(store.error).toBeNull()
    })
  })

  describe('fetchEncounter', () => {
    it('sets currentEncounter', async () => {
      vi.mocked(api.get).mockResolvedValue(encounter('1'))
      const store = useEncounterStore()
      await store.fetchEncounter('1')
      expect(api.get).toHaveBeenCalledWith('/api/encounters/1')
      expect(store.currentEncounter?.id).toBe('1')
    })

    it('nulls currentEncounter and sets the error on failure', async () => {
      const store = useEncounterStore()
      store.currentEncounter = encounter('1')
      vi.mocked(api.get).mockRejectedValue(new Error('missing'))
      await store.fetchEncounter('1')
      expect(store.currentEncounter).toBeNull()
      expect(store.error).toBe('missing')
      expect(store.loading).toBe(false)
    })
  })

  describe('createEncounter', () => {
    const payload: EncounterCreate = {
      patient_id: 'p-1',
      type: 'inpatient',
      status: 'planned',
      start_time: '2026-01-01T08:00:00Z',
    }

    it('prepends the created encounter', async () => {
      const store = useEncounterStore()
      store.encounters = [encounter('1')]
      vi.mocked(api.post).mockResolvedValue(encounter('2'))
      const created = await store.createEncounter(payload)
      expect(api.post).toHaveBeenCalledWith('/api/encounters', payload)
      expect(created?.id).toBe('2')
      expect(store.encounters.map((e) => e.id)).toEqual(['2', '1'])
    })

    it('returns null, leaves the list alone and sets the error on failure', async () => {
      const store = useEncounterStore()
      store.encounters = [encounter('1')]
      vi.mocked(api.post).mockRejectedValue(new Error('invalid'))
      await expect(store.createEncounter(payload)).resolves.toBeNull()
      expect(store.encounters).toHaveLength(1)
      expect(store.error).toBe('invalid')
      expect(store.loading).toBe(false)
    })
  })

  describe('updateEncounter', () => {
    it('updates the list entry and currentEncounter when ids match', async () => {
      const store = useEncounterStore()
      store.encounters = [encounter('1'), encounter('2')]
      store.currentEncounter = encounter('1')
      vi.mocked(api.patch).mockResolvedValue(encounter('1', { status: 'finished' }))
      await store.updateEncounter('1', { status: 'finished' })
      expect(api.patch).toHaveBeenCalledWith('/api/encounters/1', { status: 'finished' })
      expect(store.encounters[0].status).toBe('finished')
      expect(store.encounters[1].status).toBe('in-progress')
      expect(store.currentEncounter?.status).toBe('finished')
    })

    it('does not touch currentEncounter when it is a different encounter', async () => {
      const store = useEncounterStore()
      store.encounters = [encounter('1'), encounter('2')]
      store.currentEncounter = encounter('2')
      vi.mocked(api.patch).mockResolvedValue(encounter('1', { status: 'finished' }))
      await store.updateEncounter('1', { status: 'finished' })
      expect(store.currentEncounter?.status).toBe('in-progress')
    })

    it('returns null and sets the error on failure', async () => {
      vi.mocked(api.patch).mockRejectedValue(new Error('conflict'))
      const store = useEncounterStore()
      await expect(store.updateEncounter('1', {})).resolves.toBeNull()
      expect(store.error).toBe('conflict')
      expect(store.loading).toBe(false)
    })
  })

  describe('deleteEncounter', () => {
    it('removes the encounter and clears currentEncounter when it matches', async () => {
      const store = useEncounterStore()
      store.encounters = [encounter('1'), encounter('2')]
      store.currentEncounter = encounter('1')
      vi.mocked(api.delete).mockResolvedValue(undefined)
      await expect(store.deleteEncounter('1')).resolves.toBe(true)
      expect(api.delete).toHaveBeenCalledWith('/api/encounters/1')
      expect(store.encounters.map((e) => e.id)).toEqual(['2'])
      expect(store.currentEncounter).toBeNull()
    })

    it('keeps currentEncounter when a different encounter is deleted', async () => {
      const store = useEncounterStore()
      store.encounters = [encounter('1'), encounter('2')]
      store.currentEncounter = encounter('2')
      vi.mocked(api.delete).mockResolvedValue(undefined)
      await store.deleteEncounter('1')
      expect(store.currentEncounter?.id).toBe('2')
    })

    it('keeps state and returns false on failure', async () => {
      const store = useEncounterStore()
      store.encounters = [encounter('1')]
      vi.mocked(api.delete).mockRejectedValue(new Error('forbidden'))
      await expect(store.deleteEncounter('1')).resolves.toBe(false)
      expect(store.encounters).toHaveLength(1)
      expect(store.error).toBe('forbidden')
      expect(store.loading).toBe(false)
    })
  })
})
