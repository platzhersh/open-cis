<script setup lang="ts">
/* global KeyboardEvent */
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription } from 'radix-vue'
import { Search, Loader2, UserPlus } from 'lucide-vue-next'
import { usePatientStore } from '@/stores/patient'
import { usePatientContextStore } from '@/stores/patientContext'
import type { Patient } from '@/types'

const open = defineModel<boolean>('open', { default: false })

const router = useRouter()
const patientStore = usePatientStore()
const context = usePatientContextStore()

const query = ref('')
const highlighted = ref(0)
const inputRef = ref<HTMLInputElement | null>(null)

watch(open, async (isOpen) => {
  if (!isOpen) return
  query.value = ''
  highlighted.value = 0
  // Always refresh so newly created patients are findable
  patientStore.fetchPatients()
  await nextTick()
  inputRef.value?.focus()
})

function matches(p: Patient, tokens: string[]): boolean {
  const haystack = `${p.given_name} ${p.family_name} ${p.family_name} ${p.given_name} ${p.mrn} ${p.birth_date ?? ''}`.toLowerCase()
  return tokens.every((t) => haystack.includes(t))
}

const results = computed(() => {
  const tokens = query.value.toLowerCase().split(/[\s,]+/).filter(Boolean)
  const list = tokens.length
    ? patientStore.patients.filter((p) => matches(p, tokens))
    : patientStore.patients
  return list.slice(0, 20)
})

watch(results, () => {
  highlighted.value = 0
})

function isOpenInTab(id: string) {
  return context.openPatients.some((p) => p.id === id)
}

function select(patient: Patient) {
  context.open(patient)
  open.value = false
  router.push(`/patients/${patient.id}`)
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    if (results.value.length) highlighted.value = (highlighted.value + 1) % results.value.length
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    if (results.value.length)
      highlighted.value = (highlighted.value - 1 + results.value.length) % results.value.length
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const patient = results.value[highlighted.value]
    if (patient) select(patient)
  }
}

function addPatient() {
  open.value = false
  router.push({ path: '/patients', query: { new: '1' } })
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-black/50" />
      <DialogContent
        class="fixed left-1/2 top-[15%] z-50 w-full max-w-xl -translate-x-1/2 rounded-lg border bg-background shadow-lg"
        @keydown="onKeydown"
      >
        <DialogTitle class="sr-only">
          Find patient
        </DialogTitle>
        <DialogDescription class="sr-only">
          Search by name, MRN or birth date, then press Enter to open the patient.
        </DialogDescription>

        <div class="flex items-center gap-3 border-b px-4">
          <Search class="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref="inputRef"
            v-model="query"
            type="text"
            data-test="patient-search-input"
            placeholder="Search by name, MRN or birth date…"
            class="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          >
          <Loader2 v-if="patientStore.loading" class="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
        </div>

        <ul
          v-if="results.length"
          class="max-h-80 overflow-y-auto p-2"
          role="listbox"
        >
          <li
            v-for="(patient, i) in results"
            :key="patient.id"
            role="option"
            :aria-selected="i === highlighted"
            data-test="patient-search-result"
            class="flex cursor-pointer items-center justify-between rounded-md px-3 py-2 text-sm"
            :class="i === highlighted ? 'bg-accent text-accent-foreground' : ''"
            @mouseenter="highlighted = i"
            @click="select(patient)"
          >
            <div class="min-w-0">
              <p class="truncate font-medium">
                {{ patient.given_name }} {{ patient.family_name }}
              </p>
              <p class="text-xs text-muted-foreground">
                <span class="font-mono">{{ patient.mrn }}</span>
                <span v-if="patient.birth_date"> · {{ patient.birth_date }}</span>
              </p>
            </div>
            <span
              v-if="isOpenInTab(patient.id)"
              class="ml-3 shrink-0 rounded-full border px-2 py-0.5 text-xs text-muted-foreground"
            >
              Open
            </span>
          </li>
        </ul>
        <p
          v-else-if="!patientStore.loading"
          class="px-4 py-8 text-center text-sm text-muted-foreground"
        >
          No patients match "{{ query }}"
        </p>

        <div class="flex items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground">
          <span>↑↓ to navigate · Enter to open · Esc to close</span>
          <button
            type="button"
            class="inline-flex items-center gap-1 hover:text-primary"
            @click="addPatient"
          >
            <UserPlus class="h-3.5 w-3.5" />
            New patient
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
