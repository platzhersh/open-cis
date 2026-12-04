import { describe, expect, it } from 'vitest'
import { groupByTargetDisease, type Vaccination } from './vaccination'

const v = (id: string, date: string, diseases: string[]): Vaccination => ({
  composition_uid: id,
  identifier: id,
  vaccine: { system: 's', code: 'v', display: 'Vaccine' },
  occurrence: date,
  target_diseases: diseases.map((d) => ({ system: 'snomed', code: d, display: d })),
  dose_number: 1,
  lot_number: null,
  performer_name: null,
  organization_name: null,
  author_kind: 'practitioner',
  author_name: null,
  probable_duplicate: false,
  duplicate_of: [],
})

describe('groupByTargetDisease', () => {
  it('groups by disease, sorted by label, newest first', () => {
    const groups = groupByTargetDisease([
      v('a', '2020-01-01', ['Tetanus']),
      v('b', '2022-01-01', ['Tetanus']),
      v('c', '2021-01-01', ['Measles']),
    ])
    expect(groups.map((g) => g.label)).toEqual(['Measles', 'Tetanus'])
    expect(groups[1].items.map((i) => i.composition_uid)).toEqual(['b', 'a'])
  })

  it('lists a multi-disease dose under each disease', () => {
    const groups = groupByTargetDisease([v('a', '2020-01-01', ['Measles', 'Mumps'])])
    expect(groups).toHaveLength(2)
  })

  it('puts doses without target disease into an unspecified group', () => {
    const groups = groupByTargetDisease([v('a', '2020-01-01', [])])
    expect(groups[0].label).toBe('Unspecified target disease')
  })
})
