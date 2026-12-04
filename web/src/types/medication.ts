export type MedicationRoute = 'oral' | 'iv' | 'im' | 'sc' | 'topical' | 'inhaled' | 'other'
export type MedicationStatus = 'active' | 'stopped' | 'completed'

export const ROUTE_LABELS: Record<MedicationRoute, string> = {
  oral: 'Oral',
  iv: 'Intravenous',
  im: 'Intramuscular',
  sc: 'Subcutaneous',
  topical: 'Topical',
  inhaled: 'Inhaled',
  other: 'Other',
}

export interface MedicationCode {
  terminology: string
  code: string
  display: string | null
}

export interface AllergyWarning {
  cave_entry_id: string
  substance: string
  criticality: string
  matched_on: string
}

export interface MedicationOrder {
  composition_uid: string | null
  patient_id: string
  medication_name: string
  medication_code: MedicationCode | null
  dose: number
  dose_unit: string
  frequency: string
  route: MedicationRoute | null
  instructions: string | null
  start_date: string
  end_date: string | null
  encounter_id: string | null
  status: MedicationStatus
  stop_reason: string | null
  stopped_at: string | null
  template_id: string
  allergy_warnings: AllergyWarning[]
}

export interface MedicationListResponse {
  items: MedicationOrder[]
  total: number
}

export interface MedicationOrderCreate {
  patient_id: string
  medication_name: string
  medication_code: MedicationCode | null
  dose: number
  dose_unit: string
  frequency: string
  route: MedicationRoute | null
  instructions: string | null
  start_date: string
  end_date: string | null
  encounter_id: string | null
  acknowledge_allergy_warning: boolean
}

export interface DrugLookupItem {
  terminology: string
  code: string
  display: string
}

export interface DrugLookupResponse {
  items: DrugLookupItem[]
}

/** "500 mg" without trailing zeros. */
export function formatDose(order: Pick<MedicationOrder, 'dose' | 'dose_unit'>): string {
  return `${Number(order.dose.toString())} ${order.dose_unit}`
}
