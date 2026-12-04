import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { api } from '@/lib/api'
import type { Patient } from '@/types'
import { usePatientStore } from './patient'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const patient = (id: string, overrides: Partial<Patient> = {}): Patient => ({
  id,
  mrn: `MRN-${id}`,
  ehr_id: `ehr-${id}`,
  given_name: 'Ada',
  family_name: 'Lovelace',
  birth_date: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  ...overrides,
})

describe('patient store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(api.get).mockReset()
    vi.mocked(api.post).mockReset()
    vi.mocked(api.patch).mockReset()
    vi.mocked(api.delete).mockReset()
  })

  it('fetchPatients loads the list and resets loading', async () => {
    vi.mocked(api.get).mockResolvedValue([patient('1'), patient('2')])
    const store = usePatientStore()
    await store.fetchPatients()
    expect(store.patients).toHaveLength(2)
    expect(store.loading).toBe(false)
    expect(store.error).toBeNull()
  })

  it('fetchPatients records the error message on failure', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('boom'))
    const store = usePatientStore()
    await store.fetchPatients()
    expect(store.error).toBe('boom')
    expect(store.loading).toBe(false)
  })

  it('fetchPatient clears currentPatient on failure', async () => {
    const store = usePatientStore()
    store.currentPatient = patient('1')
    vi.mocked(api.get).mockRejectedValue(new Error('missing'))
    await store.fetchPatient('1')
    expect(store.currentPatient).toBeNull()
    expect(store.error).toBe('missing')
  })

  it('createPatient prepends the new patient', async () => {
    const store = usePatientStore()
    store.patients = [patient('1')]
    vi.mocked(api.post).mockResolvedValue(patient('2'))
    const created = await store.createPatient({ mrn: 'MRN-2', given_name: 'A', family_name: 'B' })
    expect(created?.id).toBe('2')
    expect(store.patients.map((p) => p.id)).toEqual(['2', '1'])
  })

  it('createPatient returns null and sets error on failure', async () => {
    vi.mocked(api.post).mockRejectedValue(new Error('duplicate MRN'))
    const store = usePatientStore()
    await expect(
      store.createPatient({ mrn: 'x', given_name: 'A', family_name: 'B' }),
    ).resolves.toBeNull()
    expect(store.error).toBe('duplicate MRN')
  })

  it('updatePatient updates both the list entry and currentPatient', async () => {
    const store = usePatientStore()
    store.patients = [patient('1'), patient('2')]
    store.currentPatient = patient('1')
    vi.mocked(api.patch).mockResolvedValue(patient('1', { given_name: 'Grace' }))
    await store.updatePatient('1', { given_name: 'Grace' })
    expect(store.patients[0].given_name).toBe('Grace')
    expect(store.currentPatient?.given_name).toBe('Grace')
    expect(store.patients[1].given_name).toBe('Ada')
  })

  it('deletePatient removes the patient and clears currentPatient', async () => {
    const store = usePatientStore()
    store.patients = [patient('1'), patient('2')]
    store.currentPatient = patient('1')
    vi.mocked(api.delete).mockResolvedValue(undefined)
    await expect(store.deletePatient('1')).resolves.toBe(true)
    expect(store.patients.map((p) => p.id)).toEqual(['2'])
    expect(store.currentPatient).toBeNull()
  })

  it('deletePatient keeps state and returns false on failure', async () => {
    const store = usePatientStore()
    store.patients = [patient('1')]
    vi.mocked(api.delete).mockRejectedValue(new Error('forbidden'))
    await expect(store.deletePatient('1')).resolves.toBe(false)
    expect(store.patients).toHaveLength(1)
    expect(store.error).toBe('forbidden')
  })

  it('checkMrnExists URL-encodes the MRN and falls back to false on error', async () => {
    const store = usePatientStore()
    vi.mocked(api.get).mockResolvedValueOnce({ exists: true })
    await expect(store.checkMrnExists('A/B 1')).resolves.toBe(true)
    expect(api.get).toHaveBeenCalledWith('/api/patients/mrn/A%2FB%201/exists')
    vi.mocked(api.get).mockRejectedValueOnce(new Error('net'))
    await expect(store.checkMrnExists('x')).resolves.toBe(false)
  })
})
