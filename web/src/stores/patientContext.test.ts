import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { usePatientContextStore } from './patientContext'

const p = (id: string, given = 'Ada', family = 'Lovelace') => ({
  id,
  mrn: `MRN-${id}`,
  given_name: given,
  family_name: family,
  birth_date: '1980-01-01',
})

describe('patientContext store', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('opens a patient and makes it active', () => {
    const s = usePatientContextStore()
    s.open(p('1'))
    expect(s.openPatients).toHaveLength(1)
    expect(s.activeId).toBe('1')
    expect(s.activePatient?.name).toBe('Ada Lovelace')
  })

  it('does not duplicate a patient that is already open, but refreshes it', () => {
    const s = usePatientContextStore()
    s.open(p('1'))
    s.open(p('2'))
    s.open(p('1', 'Grace', 'Hopper'))
    expect(s.openPatients.map((x) => x.id)).toEqual(['1', '2'])
    expect(s.activeId).toBe('1')
    expect(s.openPatients[0].name).toBe('Grace Hopper')
  })

  it('closing the active tab activates the neighbour', () => {
    const s = usePatientContextStore()
    s.open(p('1'))
    s.open(p('2'))
    s.open(p('3'))
    s.setActive('2')
    expect(s.close('2')).toBe('3')
    s.setActive('3')
    expect(s.close('3')).toBe('1')
    expect(s.close('1')).toBeNull()
    expect(s.activeId).toBeNull()
  })

  it('closing an inactive tab keeps the active one', () => {
    const s = usePatientContextStore()
    s.open(p('1'))
    s.open(p('2'))
    expect(s.close('1')).toBeNull()
    expect(s.activeId).toBe('2')
  })

  it('persists open tabs and restores them without an active patient', async () => {
    const s = usePatientContextStore()
    s.open(p('1'))
    await nextTick()
    setActivePinia(createPinia())
    const restored = usePatientContextStore()
    expect(restored.openPatients.map((x) => x.id)).toEqual(['1'])
    expect(restored.activeId).toBeNull()
  })

  it('ignores corrupt persisted data', () => {
    localStorage.setItem('open_patients', '{nope')
    expect(usePatientContextStore().openPatients).toEqual([])
  })

  it('closeAll clears everything', () => {
    const s = usePatientContextStore()
    s.open(p('1'))
    s.closeAll()
    expect(s.openPatients).toEqual([])
    expect(s.activeId).toBeNull()
  })
})
