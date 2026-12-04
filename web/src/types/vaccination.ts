export interface Coding {
  system: string
  code: string
  display: string | null
}

export type VaccinationAuthorKind = 'patient' | 'practitioner' | string

export interface Vaccination {
  composition_uid: string
  identifier: string
  vaccine: Coding
  occurrence: string
  target_diseases: Coding[]
  dose_number: number | null
  lot_number: string | null
  performer_name: string | null
  organization_name: string | null
  author_kind: VaccinationAuthorKind
  author_name: string | null
  probable_duplicate: boolean
  duplicate_of: string[]
}

export interface VaccinationListResponse {
  items: Vaccination[]
  total: number
  duplicate_groups: string[][]
}

export interface VaccinationImportItemResult {
  identifier: string
  status: 'created' | 'skipped_existing' | 'error' | string
  composition_uid: string | null
  error: string | null
}

export interface VaccinationImportResponse {
  created: number
  skipped_existing: number
  errors: number
  skipped_documents: string[]
  results: VaccinationImportItemResult[]
}

export interface VaccinationDiseaseGroup {
  key: string
  label: string
  items: Vaccination[]
}

export const UNKNOWN_DISEASE_KEY = 'unknown'
export const UNKNOWN_DISEASE_LABEL = 'Unspecified target disease'

/** Group vaccinations by target disease (a dose can count towards several), newest first. */
export function groupByTargetDisease(items: Vaccination[]): VaccinationDiseaseGroup[] {
  const groups = new Map<string, VaccinationDiseaseGroup>()
  for (const item of items) {
    const targets: Coding[] = item.target_diseases.length
      ? item.target_diseases
      : [{ system: '', code: UNKNOWN_DISEASE_KEY, display: UNKNOWN_DISEASE_LABEL }]
    for (const t of targets) {
      const key = `${t.system}|${t.code}`
      const group = groups.get(key) ?? { key, label: t.display || t.code, items: [] }
      group.items.push(item)
      groups.set(key, group)
    }
  }
  const sorted = [...groups.values()].sort((a, b) => a.label.localeCompare(b.label))
  for (const g of sorted) {
    g.items.sort((a, b) => b.occurrence.localeCompare(a.occurrence))
  }
  return sorted
}
