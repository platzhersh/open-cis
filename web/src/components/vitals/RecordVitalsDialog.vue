<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription, DialogClose } from 'radix-vue'
import { X, Loader2 } from 'lucide-vue-next'
import { useVitalsStore } from '@/stores/vitals'
import { useEncounterStore } from '@/stores/encounter'
import type { VitalSignsReading, Encounter } from '@/types'

const props = defineProps<{
  open: boolean
  patientId: string
  patientName?: string
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  created: [reading: VitalSignsReading]
}>()

const vitalsStore = useVitalsStore()
const encounterStore = useEncounterStore()

// Form state
const selectedEncounterId = ref<string>('')
const recordedAt = ref('')
const systolic = ref<number | undefined>(undefined)
const diastolic = ref<number | undefined>(undefined)
const pulseRate = ref<number | undefined>(undefined)

const submitting = ref(false)
const loadingEncounters = ref(false)
const formError = ref<string | null>(null)
const encountersError = ref<string | null>(null)

// Filter to active encounters (in-progress or planned)
const availableEncounters = computed<Encounter[]>(() => {
  return encounterStore.encounters.filter(
    (e) => e.status === 'in-progress' || e.status === 'planned'
  )
})

// Load encounters with error handling
async function loadEncounters() {
  loadingEncounters.value = true
  encountersError.value = null

  try {
    await encounterStore.fetchEncounters(props.patientId)

    // The store swallows request errors and exposes them via `error`
    if (encounterStore.error) {
      encountersError.value = encounterStore.error
      return
    }

    // Auto-select if there's exactly one active encounter
    if (availableEncounters.value.length === 1) {
      selectedEncounterId.value = availableEncounters.value[0].id
    }
  } catch (e) {
    console.error('Failed to load encounters:', e)
    encountersError.value = e instanceof Error ? e.message : 'Failed to load encounters'
  } finally {
    loadingEncounters.value = false
  }
}

// Initialize when dialog opens
watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      setNow()
      selectedEncounterId.value = ''
      systolic.value = undefined
      diastolic.value = undefined
      pulseRate.value = undefined
      formError.value = null

      // Fetch encounters for this patient
      await loadEncounters()
    }
  }
)

function setNow() {
  const now = new Date()
  const pad = (n: number) => n.toString().padStart(2, '0')
  recordedAt.value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`
}

function formatEncounterLabel(encounter: Encounter): string {
  const date = new Date(encounter.start_time).toLocaleDateString()
  const type = encounter.type.charAt(0).toUpperCase() + encounter.type.slice(1)
  const reason = encounter.reason ? ` - ${encounter.reason}` : ''
  return `${date} • ${type}${reason}`
}

// Helper to normalize numeric values (handles empty strings from cleared inputs)
function normalizeNumber(value: number | undefined | string | null): number | null {
  if (value === '' || value === undefined || value === null) return null
  if (typeof value === 'number') return value
  const num = Number(value)
  return isNaN(num) ? null : num
}

// Validation
const hasEncounter = computed(() => selectedEncounterId.value !== '')

const hasAtLeastOneVital = computed(() => {
  const normSys = normalizeNumber(systolic.value)
  const normDia = normalizeNumber(diastolic.value)
  const normPulse = normalizeNumber(pulseRate.value)
  return (normSys !== null && normDia !== null) || normPulse !== null
})

const bpIsComplete = computed(() => {
  const normSys = normalizeNumber(systolic.value)
  const normDia = normalizeNumber(diastolic.value)
  return (normSys !== null && normDia !== null) || (normSys === null && normDia === null)
})

const dateTimeError = ref<string | null>(null)

const isDateTimeValid = computed(() => {
  if (!recordedAt.value) return true
  const selected = new Date(recordedAt.value)
  const now = new Date()
  return selected <= now
})

const maxDateTime = computed(() => {
  const now = new Date()
  const pad = (n: number) => n.toString().padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`
})

function validateDateTime() {
  if (!isDateTimeValid.value) {
    dateTimeError.value = 'Recorded time cannot be in the future'
  } else {
    dateTimeError.value = null
  }
}

const canSubmit = computed(() => {
  return (
    hasEncounter.value &&
    recordedAt.value &&
    isDateTimeValid.value &&
    hasAtLeastOneVital.value &&
    bpIsComplete.value &&
    !submitting.value
  )
})

async function handleSubmit() {
  if (!canSubmit.value) return

  formError.value = null
  submitting.value = true

  try {
    const reading = await vitalsStore.recordVitals({
      patient_id: props.patientId,
      encounter_id: selectedEncounterId.value,
      recorded_at: new Date(recordedAt.value).toISOString(),
      systolic: normalizeNumber(systolic.value),
      diastolic: normalizeNumber(diastolic.value),
      pulse_rate: normalizeNumber(pulseRate.value),
    })

    if (reading) {
      emit('created', reading)
      emit('update:open', false)
    } else {
      formError.value = vitalsStore.error || 'Failed to record vital signs'
    }
  } catch (e) {
    formError.value = e instanceof Error ? e.message : 'Failed to record vital signs'
  } finally {
    submitting.value = false
  }
}

function handleOpenChange(open: boolean) {
  emit('update:open', open)
}
</script>

<template>
  <DialogRoot :open="open" @update:open="handleOpenChange">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
      <DialogContent class="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-background rounded-lg border shadow-lg w-full max-w-md p-6 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
        <div class="flex items-center justify-between mb-4">
          <DialogTitle class="text-lg font-semibold">Record Vital Signs</DialogTitle>
          <DialogClose class="rounded-sm opacity-70 hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2">
            <X class="h-4 w-4" />
            <span class="sr-only">Close</span>
          </DialogClose>
        </div>

        <DialogDescription class="text-sm text-muted-foreground mb-4">
          Record vital signs for {{ patientName || 'this patient' }}.
        </DialogDescription>

        <form class="space-y-4" @submit.prevent="handleSubmit">
          <!-- Encounter Selection -->
          <div class="space-y-2">
            <label for="encounter" class="text-sm font-medium">
              Encounter <span class="text-destructive">*</span>
            </label>
            <div v-if="encountersError" class="rounded-lg border border-destructive/50 bg-destructive/10 p-3">
              <div class="flex items-start justify-between gap-3">
                <div class="flex-1">
                  <p class="text-sm font-medium text-destructive">Failed to load encounters</p>
                  <p class="text-sm text-destructive/80 mt-1">{{ encountersError }}</p>
                </div>
                <button
                  type="button"
                  class="inline-flex items-center justify-center rounded-md text-sm font-medium bg-destructive text-destructive-foreground h-8 px-3 hover:bg-destructive/90"
                  @click="loadEncounters"
                >
                  Retry
                </button>
              </div>
            </div>
            <div v-else-if="loadingEncounters" class="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 class="h-4 w-4 animate-spin" />
              Loading encounters...
            </div>
            <div v-else-if="availableEncounters.length === 0" class="rounded-md bg-muted p-3 text-sm text-muted-foreground">
              No active encounters found. Please create an encounter first.
            </div>
            <select
              v-else
              id="encounter"
              v-model="selectedEncounterId"
              required
              class="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <option value="" disabled>Select an encounter...</option>
              <option
                v-for="encounter in availableEncounters"
                :key="encounter.id"
                :value="encounter.id"
              >
                {{ formatEncounterLabel(encounter) }}
              </option>
            </select>
          </div>

          <!-- Date/Time -->
          <div class="space-y-2">
            <label for="recorded-at" class="text-sm font-medium">
              Date & Time <span class="text-destructive">*</span>
            </label>
            <div class="flex gap-2">
              <input
                id="recorded-at"
                v-model="recordedAt"
                type="datetime-local"
                required
                :max="maxDateTime"
                :class="[
                  'flex h-10 flex-1 rounded-md border bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                  dateTimeError ? 'border-destructive' : 'border-input'
                ]"
                @change="validateDateTime"
              />
              <button
                type="button"
                class="inline-flex items-center justify-center rounded-md text-sm font-medium border border-input bg-background h-10 px-3 hover:bg-accent hover:text-accent-foreground"
                @click="setNow"
              >
                Now
              </button>
            </div>
            <p v-if="dateTimeError" class="text-sm text-destructive">
              {{ dateTimeError }}
            </p>
          </div>

          <!-- Blood Pressure Section -->
          <div class="space-y-2">
            <label class="text-sm font-medium">Blood Pressure</label>
            <div class="grid grid-cols-2 gap-4">
              <div class="space-y-1">
                <label for="systolic" class="text-xs text-muted-foreground">Systolic</label>
                <div class="flex items-center gap-2">
                  <input
                    id="systolic"
                    v-model.number="systolic"
                    type="number"
                    min="50"
                    max="300"
                    placeholder="120"
                    class="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  />
                  <span class="text-sm text-muted-foreground">mmHg</span>
                </div>
              </div>
              <div class="space-y-1">
                <label for="diastolic" class="text-xs text-muted-foreground">Diastolic</label>
                <div class="flex items-center gap-2">
                  <input
                    id="diastolic"
                    v-model.number="diastolic"
                    type="number"
                    min="30"
                    max="200"
                    placeholder="80"
                    class="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  />
                  <span class="text-sm text-muted-foreground">mmHg</span>
                </div>
              </div>
            </div>
            <p v-if="!bpIsComplete" class="text-sm text-destructive">
              Both systolic and diastolic must be provided together.
            </p>
          </div>

          <!-- Pulse Section -->
          <div class="space-y-2">
            <label class="text-sm font-medium">Pulse</label>
            <div class="space-y-1">
              <label for="pulse-rate" class="text-xs text-muted-foreground">Heart Rate</label>
              <div class="flex items-center gap-2">
                <input
                  id="pulse-rate"
                  v-model.number="pulseRate"
                  type="number"
                  min="20"
                  max="300"
                  placeholder="72"
                  class="flex h-10 w-32 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
                <span class="text-sm text-muted-foreground">bpm</span>
              </div>
            </div>
          </div>

          <!-- Validation message -->
          <p v-if="!hasAtLeastOneVital" class="text-sm text-muted-foreground">
            Enter at least blood pressure or pulse rate.
          </p>

          <!-- Error message -->
          <div v-if="formError" class="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
            {{ formError }}
          </div>

          <!-- Actions -->
          <div class="flex justify-end gap-3 pt-4">
            <button
              type="button"
              class="inline-flex items-center justify-center rounded-md text-sm font-medium border border-input bg-background h-10 px-4 py-2 hover:bg-accent hover:text-accent-foreground"
              @click="handleOpenChange(false)"
            >
              Cancel
            </button>
            <button
              type="submit"
              class="inline-flex items-center justify-center rounded-md text-sm font-medium bg-primary text-primary-foreground h-10 px-4 py-2 hover:bg-primary/90 disabled:opacity-50 disabled:pointer-events-none"
              :disabled="!canSubmit"
            >
              <Loader2 v-if="submitting" class="h-4 w-4 mr-2 animate-spin" />
              Record Vital Signs
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
