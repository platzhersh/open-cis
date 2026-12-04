import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api } from '@/lib/api'
import type {
  Vaccination,
  VaccinationImportResponse,
  VaccinationListResponse,
} from '@/types/vaccination'

const base = (patientId: string) => `/api/patients/${encodeURIComponent(patientId)}/vaccinations`

export const useVaccinationStore = defineStore('vaccination', () => {
  const items = ref<Vaccination[]>([])
  const total = ref(0)
  const duplicateGroups = ref<string[][]>([])
  const loading = ref(false)
  const importing = ref(false)
  const error = ref<string | null>(null)

  async function fetchVaccinations(patientId: string) {
    loading.value = true
    error.value = null
    try {
      const result = await api.get<VaccinationListResponse>(base(patientId))
      items.value = result.items
      total.value = result.total
      duplicateGroups.value = result.duplicate_groups
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to fetch vaccinations'
      items.value = []
      total.value = 0
      duplicateGroups.value = []
    } finally {
      loading.value = false
    }
  }

  /** Upload a CH VACD Bundle (.json) or IHE XDM package (.zip). Returns null on failure. */
  async function importFile(patientId: string, file: File): Promise<VaccinationImportResponse | null> {
    importing.value = true
    error.value = null
    try {
      const form = new FormData()
      form.append('file', file)
      const result = await api.upload<VaccinationImportResponse>(`${base(patientId)}/import`, form)
      await fetchVaccinations(patientId)
      return result
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to import vaccinations'
      return null
    } finally {
      importing.value = false
    }
  }

  /** CH VACD export: a collection Bundle with one document Bundle per dose. */
  async function exportBundle(patientId: string): Promise<unknown | null> {
    error.value = null
    try {
      return await api.get<unknown>(`${base(patientId)}/export`)
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to export vaccinations'
      return null
    }
  }

  function clear() {
    items.value = []
    total.value = 0
    duplicateGroups.value = []
    error.value = null
  }

  return { items, total, duplicateGroups, loading, importing, error, fetchVaccinations, importFile, exportBundle, clear }
})
