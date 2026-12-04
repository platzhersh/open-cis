import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { api } from '@/lib/api'
import type { VitalSignsCreate, VitalSignsReading } from '@/types'
import { useVitalsStore } from './vitals'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const reading = (id: string, overrides: Partial<VitalSignsReading> = {}): VitalSignsReading =>
  ({
    id,
    patient_id: 'p-1',
    encounter_id: 'e-1',
    recorded_at: '2026-01-01T08:00:00Z',
    systolic: 120,
    diastolic: 80,
    pulse_rate: 70,
    created_at: '2026-01-01T08:00:00Z',
    openehr_metadata: {},
    ...overrides,
  }) as VitalSignsReading

describe('vitals store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(api.get).mockReset()
    vi.mocked(api.post).mockReset()
    vi.mocked(api.delete).mockReset()
  })

  describe('fetchVitals', () => {
    it('loads readings and total with only patient_id by default', async () => {
      vi.mocked(api.get).mockResolvedValue({ items: [reading('a'), reading('b')], total: 9 })
      const store = useVitalsStore()
      await store.fetchVitals('p-1')
      expect(api.get).toHaveBeenCalledWith('/api/observations/vital-signs', {
        patient_id: 'p-1',
      })
      expect(store.readings).toHaveLength(2)
      expect(store.total).toBe(9)
      expect(store.loading).toBe(false)
      expect(store.error).toBeNull()
    })

    it('maps options to snake_case query params', async () => {
      vi.mocked(api.get).mockResolvedValue({ items: [], total: 0 })
      await useVitalsStore().fetchVitals('p-1', {
        fromDate: '2026-01-01',
        toDate: '2026-02-01',
        skip: 20,
        limit: 10,
      })
      expect(api.get).toHaveBeenCalledWith('/api/observations/vital-signs', {
        patient_id: 'p-1',
        from_date: '2026-01-01',
        to_date: '2026-02-01',
        skip: 20,
        limit: 10,
      })
    })

    it('sends skip=0 (falsy but valid) while omitting unset options', async () => {
      vi.mocked(api.get).mockResolvedValue({ items: [], total: 0 })
      await useVitalsStore().fetchVitals('p-1', { skip: 0 })
      expect(api.get).toHaveBeenCalledWith('/api/observations/vital-signs', {
        patient_id: 'p-1',
        skip: 0,
      })
    })

    it('clears readings and total and records the error on failure', async () => {
      const store = useVitalsStore()
      store.readings = [reading('old')]
      store.total = 1
      vi.mocked(api.get).mockRejectedValue(new Error('boom'))
      await store.fetchVitals('p-1')
      expect(store.readings).toEqual([])
      expect(store.total).toBe(0)
      expect(store.error).toBe('boom')
      expect(store.loading).toBe(false)
    })
  })

  describe('recordVitals', () => {
    const payload: VitalSignsCreate = {
      patient_id: 'p-1',
      encounter_id: 'e-1',
      recorded_at: '2026-01-01T08:00:00Z',
      systolic: 120,
      diastolic: 80,
    }

    it('prepends the reading and increments the total', async () => {
      const store = useVitalsStore()
      store.readings = [reading('a')]
      store.total = 1
      vi.mocked(api.post).mockResolvedValue(reading('b'))
      const created = await store.recordVitals(payload)
      expect(api.post).toHaveBeenCalledWith('/api/observations/vital-signs', payload)
      expect(created?.id).toBe('b')
      expect(store.readings.map((r) => r.id)).toEqual(['b', 'a'])
      expect(store.total).toBe(2)
    })

    it('returns null and leaves state untouched on failure', async () => {
      const store = useVitalsStore()
      store.readings = [reading('a')]
      store.total = 1
      vi.mocked(api.post).mockRejectedValue(new Error('invalid'))
      await expect(store.recordVitals(payload)).resolves.toBeNull()
      expect(store.readings).toHaveLength(1)
      expect(store.total).toBe(1)
      expect(store.error).toBe('invalid')
      expect(store.loading).toBe(false)
    })
  })

  describe('deleteVitals', () => {
    it('removes the reading, decrements total and clears a matching currentReading', async () => {
      const store = useVitalsStore()
      store.readings = [reading('a'), reading('b')]
      store.total = 2
      store.currentReading = reading('a')
      vi.mocked(api.delete).mockResolvedValue(undefined)
      await expect(store.deleteVitals('a', 'p-1')).resolves.toBe(true)
      expect(api.delete).toHaveBeenCalledWith('/api/observations/vital-signs/a?patient_id=p-1')
      expect(store.readings.map((r) => r.id)).toEqual(['b'])
      expect(store.total).toBe(1)
      expect(store.currentReading).toBeNull()
    })

    it('URL-encodes composition UIDs (they contain "::")', async () => {
      vi.mocked(api.delete).mockResolvedValue(undefined)
      await useVitalsStore().deleteVitals('abc::host::1', 'p/1')
      expect(api.delete).toHaveBeenCalledWith(
        '/api/observations/vital-signs/abc%3A%3Ahost%3A%3A1?patient_id=p%2F1',
      )
    })

    it('keeps a different currentReading and never lets total go below zero', async () => {
      const store = useVitalsStore()
      store.total = 0
      store.currentReading = reading('other')
      vi.mocked(api.delete).mockResolvedValue(undefined)
      await store.deleteVitals('a', 'p-1')
      expect(store.currentReading?.id).toBe('other')
      expect(store.total).toBe(0)
    })

    it('keeps state and returns false on failure', async () => {
      const store = useVitalsStore()
      store.readings = [reading('a')]
      store.total = 1
      vi.mocked(api.delete).mockRejectedValue(new Error('forbidden'))
      await expect(store.deleteVitals('a', 'p-1')).resolves.toBe(false)
      expect(store.readings).toHaveLength(1)
      expect(store.total).toBe(1)
      expect(store.error).toBe('forbidden')
      expect(store.loading).toBe(false)
    })
  })

  describe('openEHR helpers', () => {
    it('fetchRawComposition defaults to FLAT and encodes the UID', async () => {
      const raw = { format: 'FLAT', template_id: 't' }
      vi.mocked(api.get).mockResolvedValue(raw)
      await expect(useVitalsStore().fetchRawComposition('a::b', 'p-1')).resolves.toBe(raw)
      expect(api.get).toHaveBeenCalledWith('/api/observations/openehr/compositions/a%3A%3Ab', {
        patient_id: 'p-1',
        format: 'FLAT',
      })
    })

    it('fetchRawComposition passes an explicit format', async () => {
      vi.mocked(api.get).mockResolvedValue({})
      await useVitalsStore().fetchRawComposition('a', 'p-1', 'STRUCTURED')
      expect(vi.mocked(api.get).mock.calls[0][1]).toMatchObject({ format: 'STRUCTURED' })
    })

    it('fetchCompositionPaths hits the /paths endpoint', async () => {
      const paths = { paths: [] }
      vi.mocked(api.get).mockResolvedValue(paths)
      await expect(useVitalsStore().fetchCompositionPaths('a', 'p-1')).resolves.toBe(paths)
      expect(api.get).toHaveBeenCalledWith('/api/observations/openehr/compositions/a/paths', {
        patient_id: 'p-1',
      })
    })

    it('fetchArchetypeInfo encodes the archetype id', async () => {
      vi.mocked(api.get).mockResolvedValue({})
      await useVitalsStore().fetchArchetypeInfo('openEHR-EHR-OBSERVATION.blood_pressure.v2')
      expect(api.get).toHaveBeenCalledWith(
        '/api/observations/openehr/archetypes/openEHR-EHR-OBSERVATION.blood_pressure.v2',
      )
    })

    it.each([
      ['fetchRawComposition', (s: ReturnType<typeof useVitalsStore>) => s.fetchRawComposition('a', 'p'), 'Failed to fetch composition'],
      ['fetchCompositionPaths', (s: ReturnType<typeof useVitalsStore>) => s.fetchCompositionPaths('a', 'p'), 'Failed to fetch composition paths'],
      ['fetchArchetypeInfo', (s: ReturnType<typeof useVitalsStore>) => s.fetchArchetypeInfo('a'), 'Failed to fetch archetype info'],
    ])('%s returns null and sets a fallback error on non-Error rejection', async (_n, call, msg) => {
      vi.mocked(api.get).mockRejectedValue('nope')
      const store = useVitalsStore()
      await expect(call(store)).resolves.toBeNull()
      expect(store.error).toBe(msg)
    })

    it('fetchRawComposition clears a stale error before a successful fetch', async () => {
      const store = useVitalsStore()
      vi.mocked(api.get).mockRejectedValueOnce(new Error('down'))
      await store.fetchRawComposition('a', 'p')
      expect(store.error).toBe('down')
      vi.mocked(api.get).mockResolvedValueOnce({ format: 'FLAT', template_id: 't', composition: {} })
      await store.fetchRawComposition('a', 'p')
      expect(store.error).toBeNull()
    })

    it('helpers surface the Error message and do not toggle loading', async () => {
      vi.mocked(api.get).mockRejectedValue(new Error('down'))
      const store = useVitalsStore()
      await expect(store.fetchArchetypeInfo('a')).resolves.toBeNull()
      expect(store.error).toBe('down')
      expect(store.loading).toBe(false)
    })
  })

  describe('local state helpers', () => {
    it('setCurrentReading sets and clears', () => {
      const store = useVitalsStore()
      store.setCurrentReading(reading('a'))
      expect(store.currentReading?.id).toBe('a')
      store.setCurrentReading(null)
      expect(store.currentReading).toBeNull()
    })

    it('clearReadings resets everything including the error', () => {
      const store = useVitalsStore()
      store.readings = [reading('a')]
      store.currentReading = reading('a')
      store.total = 1
      store.error = 'old'
      store.clearReadings()
      expect(store.readings).toEqual([])
      expect(store.currentReading).toBeNull()
      expect(store.total).toBe(0)
      expect(store.error).toBeNull()
    })
  })
})
