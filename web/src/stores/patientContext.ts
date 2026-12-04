import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import type { Patient } from '@/types'

const STORAGE_KEY = 'open_patients'

/** Minimal snapshot of a patient, enough to render a tab without a fetch. */
export interface OpenPatient {
  id: string
  mrn: string
  name: string
  birth_date: string | null
}

type PatientLike = Pick<Patient, 'id' | 'mrn' | 'given_name' | 'family_name' | 'birth_date'>

function toOpenPatient(p: PatientLike): OpenPatient {
  return {
    id: p.id,
    mrn: p.mrn,
    name: `${p.given_name} ${p.family_name}`.trim(),
    birth_date: p.birth_date ?? null,
  }
}

function load(): OpenPatient[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (p): p is OpenPatient =>
        !!p && typeof p.id === 'string' && typeof p.name === 'string' && typeof p.mrn === 'string',
    )
  } catch {
    return []
  }
}

/**
 * Patient context: the set of patients a user currently has "open" (shown as
 * tabs) and which one is active. Open tabs survive reloads via localStorage.
 */
export const usePatientContextStore = defineStore('patientContext', () => {
  const openPatients = ref<OpenPatient[]>(load())
  const activeId = ref<string | null>(null)
  /** Whether the global patient search palette is open (shared by header, tabs and dashboard) */
  const searchOpen = ref(false)

  const activePatient = computed(
    () => openPatients.value.find((p) => p.id === activeId.value) ?? null,
  )

  watch(
    openPatients,
    (list) => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
      } catch {
        // storage unavailable — tabs just won't persist
      }
    },
    { deep: true },
  )

  /** Open (or refresh) a patient tab and make it active. */
  function open(patient: PatientLike) {
    const snapshot = toOpenPatient(patient)
    const index = openPatients.value.findIndex((p) => p.id === snapshot.id)
    if (index === -1) openPatients.value.push(snapshot)
    else openPatients.value[index] = snapshot
    activeId.value = snapshot.id
  }

  function setActive(id: string | null) {
    activeId.value = id
  }

  /**
   * Close a tab. Returns the id of the patient that should become active
   * (the neighbouring tab) when the closed tab was active, otherwise null.
   */
  function close(id: string): string | null {
    const index = openPatients.value.findIndex((p) => p.id === id)
    if (index === -1) return null
    openPatients.value.splice(index, 1)
    if (activeId.value !== id) return null
    const next = openPatients.value[index] ?? openPatients.value[index - 1] ?? null
    activeId.value = next?.id ?? null
    return activeId.value
  }

  function closeAll() {
    openPatients.value = []
    activeId.value = null
  }

  return { openPatients, activeId, activePatient, searchOpen, open, setActive, close, closeAll }
})
