<script setup lang="ts">
/* global setTimeout, clearTimeout */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  DialogRoot,
  DialogPortal,
  DialogOverlay,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from 'radix-vue'
import { AlertTriangle, Loader2, X } from 'lucide-vue-next'
import { useMedicationStore } from '@/stores/medication'
import { useEncounterStore } from '@/stores/encounter'
import {
  ROUTE_LABELS,
  type AllergyWarning,
  type DrugLookupItem,
  type MedicationCode,
  type MedicationOrder,
  type MedicationRoute,
} from '@/types/medication'

const props = defineProps<{ open: boolean; patientId: string }>()
const emit = defineEmits<{ 'update:open': [value: boolean]; created: [order: MedicationOrder] }>()

const store = useMedicationStore()
const encounterStore = useEncounterStore()

// Local calendar date (toISOString would give the UTC date, i.e. tomorrow in the evening west of UTC)
function today(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const medicationName = ref('')
const medicationCode = ref<MedicationCode | null>(null)
const dose = ref('')
const doseUnit = ref('mg')
const frequency = ref('')
const route = ref<MedicationRoute | ''>('')
const instructions = ref('')
const startDate = ref(today())
const endDate = ref('')
const encounterId = ref('')
const acknowledged = ref(false)
const blockingWarnings = ref<AllergyWarning[]>([])
const suggestions = ref<DrugLookupItem[]>([])
// Encounter choices are offered only once this patient's list was loaded successfully
const encountersReady = ref(false)
const submitting = ref(false)
const formError = ref<string | null>(null)

let lookupTimer: ReturnType<typeof setTimeout> | undefined
let lookupSeq = 0

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return
    medicationName.value = ''
    medicationCode.value = null
    dose.value = ''
    doseUnit.value = 'mg'
    frequency.value = ''
    route.value = ''
    instructions.value = ''
    startDate.value = today()
    endDate.value = ''
    encounterId.value = ''
    acknowledged.value = false
    blockingWarnings.value = []
    suggestions.value = []
    formError.value = null
    // Optional encounter link: offer this patient's encounters, never a stale list of another patient
    encountersReady.value = false
    const patientId = props.patientId
    void encounterStore.fetchEncounters(patientId).then(() => {
      if (patientId === props.patientId && props.open) encountersReady.value = !encounterStore.error
    })
  },
  { immediate: true },
)

onBeforeUnmount(() => clearTimeout(lookupTimer))

/** Typing invalidates a previously picked code; the name stays as free text. */
function onNameInput() {
  medicationCode.value = null
  blockingWarnings.value = []
  acknowledged.value = false
  clearTimeout(lookupTimer)
  const seq = ++lookupSeq // also invalidates a lookup still pending for the previous text
  const q = medicationName.value.trim()
  if (q.length < 2) {
    suggestions.value = []
    return
  }
  lookupTimer = setTimeout(async () => {
    const items = await store.lookupDrugs(q)
    if (seq === lookupSeq) suggestions.value = items
  }, 250)
}

function pick(item: DrugLookupItem) {
  medicationName.value = item.display
  medicationCode.value = { terminology: item.terminology, code: item.code, display: item.display }
  suggestions.value = []
  lookupSeq++
  // A different medication: a warning (and its acknowledgement) shown for the old one no longer applies
  blockingWarnings.value = []
  acknowledged.value = false
}

const encounterChoices = computed(() =>
  encountersReady.value ? encounterStore.encounters.filter((e) => e.patient_id === props.patientId) : [],
)

const doseNumber = computed(() => Number(dose.value))
const canSubmit = computed(
  () =>
    medicationName.value.trim() !== '' &&
    Number.isFinite(doseNumber.value) &&
    doseNumber.value > 0 &&
    doseUnit.value.trim() !== '' &&
    frequency.value.trim() !== '' &&
    startDate.value !== '' &&
    (!endDate.value || endDate.value >= startDate.value) &&
    (blockingWarnings.value.length === 0 || acknowledged.value),
)

async function submit() {
  if (!canSubmit.value || submitting.value) return
  submitting.value = true
  formError.value = null
  const submittedName = medicationName.value.trim()
  const submittedCode = medicationCode.value?.code ?? null
  const { order, blockingWarnings: warnings } = await store.createOrder({
    patient_id: props.patientId,
    medication_name: medicationName.value.trim(),
    medication_code: medicationCode.value,
    dose: doseNumber.value,
    dose_unit: doseUnit.value.trim(),
    frequency: frequency.value.trim(),
    route: route.value || null,
    instructions: instructions.value.trim() || null,
    start_date: startDate.value,
    end_date: endDate.value || null,
    encounter_id: encounterChoices.value.some((e) => e.id === encounterId.value) ? encounterId.value : null,
    acknowledge_allergy_warning: acknowledged.value,
  })
  submitting.value = false
  if (order) {
    emit('created', order)
    emit('update:open', false)
  } else if (warnings.length > 0) {
    // Only show the warning if it is still about the medication in the form: it was checked for the
    // submitted one, so acknowledging it for an edited medication would skip that check
    if (submittedName === medicationName.value.trim() && submittedCode === (medicationCode.value?.code ?? null)) {
      blockingWarnings.value = warnings
      acknowledged.value = false
    }
  } else {
    formError.value = store.error ?? 'Failed to create medication order'
  }
}

const inputClass =
  'w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring'
</script>

<template>
  <DialogRoot :open="open" @update:open="emit('update:open', $event)">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 bg-black/50" />
      <DialogContent
        class="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-background rounded-lg border shadow-lg w-full max-w-lg max-h-[85vh] overflow-y-auto p-6"
        data-test="medication-order-dialog"
      >
        <div class="flex items-center justify-between mb-4">
          <DialogTitle class="text-lg font-semibold">New medication order</DialogTitle>
          <DialogClose class="rounded-sm opacity-70 hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring">
            <X class="h-4 w-4" />
            <span class="sr-only">Close</span>
          </DialogClose>
        </div>
        <DialogDescription class="text-sm text-muted-foreground mb-4">
          Search the drug catalogue, or type a free-text name if it is not listed.
        </DialogDescription>

        <form class="space-y-4" @submit.prevent="submit">
          <div class="space-y-1 relative">
            <label for="med-name" class="text-sm font-medium">
              Medication <span class="text-destructive">*</span>
            </label>
            <input
              id="med-name"
              v-model="medicationName"
              :class="inputClass"
              autocomplete="off"
              data-test="med-name"
              @input="onNameInput"
            >
            <p v-if="medicationCode" class="text-xs text-muted-foreground" data-test="med-coded">
              Coded: {{ medicationCode.code }}
            </p>
            <ul
              v-if="suggestions.length"
              class="absolute z-10 left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-md border bg-popover text-popover-foreground shadow-md"
              data-test="med-suggestions"
            >
              <li v-for="s in suggestions" :key="`${s.terminology}|${s.code}`">
                <button
                  type="button"
                  class="w-full text-left px-3 py-2 text-sm hover:bg-accent"
                  @click="pick(s)"
                >
                  {{ s.display }} <span class="text-xs text-muted-foreground">{{ s.code }}</span>
                </button>
              </li>
            </ul>
          </div>

          <div class="grid grid-cols-3 gap-3">
            <div class="space-y-1 col-span-1">
              <label for="med-dose" class="text-sm font-medium">Dose <span class="text-destructive">*</span></label>
              <input id="med-dose" v-model="dose" type="number" min="0" step="any" :class="inputClass" data-test="med-dose">
            </div>
            <div class="space-y-1 col-span-1">
              <label for="med-unit" class="text-sm font-medium">Unit <span class="text-destructive">*</span></label>
              <input id="med-unit" v-model="doseUnit" :class="inputClass" data-test="med-unit">
            </div>
            <div class="space-y-1 col-span-1">
              <label for="med-route" class="text-sm font-medium">Route</label>
              <select id="med-route" v-model="route" :class="inputClass">
                <option value="">—</option>
                <option v-for="(label, key) in ROUTE_LABELS" :key="key" :value="key">{{ label }}</option>
              </select>
            </div>
          </div>

          <div class="space-y-1">
            <label for="med-frequency" class="text-sm font-medium">Frequency <span class="text-destructive">*</span></label>
            <input
              id="med-frequency"
              v-model="frequency"
              :class="inputClass"
              placeholder="e.g. twice daily"
              data-test="med-frequency"
            >
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1">
              <label for="med-start" class="text-sm font-medium">Start</label>
              <input id="med-start" v-model="startDate" type="date" :class="inputClass">
            </div>
            <div class="space-y-1">
              <label for="med-end" class="text-sm font-medium">End (optional)</label>
              <input id="med-end" v-model="endDate" type="date" :min="startDate" :class="inputClass">
            </div>
          </div>

          <div class="space-y-1">
            <label for="med-encounter" class="text-sm font-medium">Encounter (optional)</label>
            <select id="med-encounter" v-model="encounterId" :class="inputClass" data-test="med-encounter">
              <option value="">Not linked</option>
              <option v-for="e in encounterChoices" :key="e.id" :value="e.id">
                {{ new Date(e.start_time).toLocaleDateString() }} · {{ e.type }}
              </option>
            </select>
          </div>

          <div class="space-y-1">
            <label for="med-instructions" class="text-sm font-medium">Instructions</label>
            <textarea
              id="med-instructions"
              v-model="instructions"
              rows="2"
              class="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div
            v-if="blockingWarnings.length"
            class="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200 space-y-2"
            role="alert"
            data-test="allergy-warning"
          >
            <p class="flex items-center gap-2 font-medium">
              <AlertTriangle class="h-4 w-4 shrink-0" />
              Possible conflict with a recorded allergy / intolerance
            </p>
            <ul class="list-disc pl-5">
              <li v-for="w in blockingWarnings" :key="w.cave_entry_id">
                {{ w.substance }} ({{ w.criticality }} criticality)
              </li>
            </ul>
            <label class="flex items-start gap-2">
              <input v-model="acknowledged" type="checkbox" class="mt-1" data-test="allergy-ack">
              <span>I have reviewed this warning and want to prescribe anyway. This is recorded in the audit log.</span>
            </label>
          </div>

          <p v-if="formError" class="text-sm text-destructive" data-test="med-form-error">{{ formError }}</p>

          <div class="flex justify-end gap-2 pt-2">
            <DialogClose
              type="button"
              class="rounded-md border border-input bg-background px-4 h-9 text-sm hover:bg-accent"
            >
              Cancel
            </DialogClose>
            <button
              type="submit"
              :disabled="!canSubmit || submitting"
              class="inline-flex items-center rounded-md bg-primary text-primary-foreground px-4 h-9 text-sm font-medium hover:bg-primary/90 disabled:opacity-50"
              data-test="med-submit"
            >
              <Loader2 v-if="submitting" class="h-4 w-4 mr-1 animate-spin" />
              {{ blockingWarnings.length ? 'Prescribe anyway' : 'Create order' }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
