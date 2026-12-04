import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api, ApiRequestError } from '@/lib/api'
import type {
  AllergyWarning,
  DrugLookupItem,
  DrugLookupResponse,
  MedicationListResponse,
  MedicationOrder,
  MedicationOrderCreate,
} from '@/types/medication'

export interface CreateResult {
  order: MedicationOrder | null
  /** High-criticality conflicts that need an explicit acknowledgement before the order is accepted. */
  blockingWarnings: AllergyWarning[]
}

export const useMedicationStore = defineStore('medication', () => {
  const items = ref<MedicationOrder[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)
  // Ignore responses of superseded requests so a quick patient switch cannot show the wrong chart
  let latestRequest = 0
  // The patient whose list the store currently holds; a delayed write for another patient must not refresh it
  let currentPatientId: string | null = null

  async function fetchMedications(patientId: string) {
    currentPatientId = patientId
    const request = ++latestRequest
    loading.value = true
    error.value = null
    try {
      const result = await api.get<MedicationListResponse>(
        `/api/medications/patient/${encodeURIComponent(patientId)}`,
        { status: 'all' },
      )
      if (request !== latestRequest) return
      items.value = result.items
    } catch (e) {
      if (request !== latestRequest) return
      error.value = e instanceof Error ? e.message : 'Failed to fetch medications'
      items.value = []
    } finally {
      if (request === latestRequest) loading.value = false
    }
  }

  async function createOrder(data: MedicationOrderCreate): Promise<CreateResult> {
    error.value = null
    try {
      const order = await api.post<MedicationOrder>('/api/medications', data)
      if (currentPatientId === data.patient_id) await fetchMedications(data.patient_id)
      return { order, blockingWarnings: [] }
    } catch (e) {
      if (e instanceof ApiRequestError && e.status === 409) {
        const warnings = (e.details?.allergy_warnings ?? []) as AllergyWarning[]
        return { order: null, blockingWarnings: warnings }
      }
      // A late failure of another patient's write must not replace this patient's list with an error
      if (currentPatientId === data.patient_id) {
        error.value = e instanceof Error ? e.message : 'Failed to create medication order'
      }
      return { order: null, blockingWarnings: [] }
    }
  }

  async function stopOrder(patientId: string, compositionUid: string, reason: string): Promise<boolean> {
    error.value = null
    try {
      await api.post<MedicationOrder>(
        `/api/medications/patient/${encodeURIComponent(patientId)}/${encodeURIComponent(compositionUid)}/stop`,
        { reason },
      )
      if (currentPatientId === patientId) await fetchMedications(patientId)
      return true
    } catch (e) {
      if (currentPatientId === patientId) {
        error.value = e instanceof Error ? e.message : 'Failed to stop medication'
      }
      return false
    }
  }

  async function lookupDrugs(query: string): Promise<DrugLookupItem[]> {
    try {
      const result = await api.get<DrugLookupResponse>('/api/medications/lookup', { q: query })
      return result.items
    } catch {
      return [] // free text stays available when the terminology server is down
    }
  }

  function clear() {
    latestRequest++
    currentPatientId = null
    items.value = []
    loading.value = false
    error.value = null
  }

  return { items, loading, error, fetchMedications, createOrder, stopOrder, lookupDrugs, clear }
})
