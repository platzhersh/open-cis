<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Loader2, Plus } from 'lucide-vue-next'
import { useMedicationStore } from '@/stores/medication'
import { useAuthStore } from '@/stores/auth'
import {
  formatDose,
  ROUTE_LABELS,
  type AllergyWarning,
  type MedicationOrder,
  type MedicationStatus,
} from '@/types/medication'
import MedicationOrderDialog from './MedicationOrderDialog.vue'
import MedicationStopDialog from './MedicationStopDialog.vue'

const props = defineProps<{ patientId: string }>()

const store = useMedicationStore()
const auth = useAuthStore()

const showOrderDialog = ref(false)
const stopTarget = ref<MedicationOrder | null>(null)
const showStopDialog = ref(false)
// Lower-criticality allergy matches do not block an order, but must not go unseen
const notice = ref<{ medication: string; warnings: AllergyWarning[] } | null>(null)

function onCreated(order: MedicationOrder) {
  notice.value = order.allergy_warnings.length
    ? { medication: order.medication_name, warnings: order.allergy_warnings }
    : null
}

watch(
  () => props.patientId,
  (id) => {
    notice.value = null
    store.clear()
    void store.fetchMedications(id)
  },
  { immediate: true },
)

const active = computed(() => store.items.filter((m) => m.status === 'active'))
const past = computed(() => store.items.filter((m) => m.status !== 'active'))

function openStop(order: MedicationOrder) {
  stopTarget.value = order
  showStopDialog.value = true
}

/** Date-only values (YYYY-MM-DD) are calendar dates: parse them as local, not as a UTC instant. */
function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(iso)
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString()
}

const STATUS_CLASS: Record<MedicationStatus, string> = {
  active: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300',
  stopped: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  completed: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
}
</script>

<template>
  <div class="space-y-6" data-test="medication-panel">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 class="text-lg font-semibold">Medications</h3>
        <p class="text-xs text-muted-foreground">Orders stored as openEHR compositions</p>
      </div>
      <button
        v-if="auth.canWrite"
        class="inline-flex items-center justify-center rounded-md text-sm font-medium bg-primary text-primary-foreground h-9 px-3 hover:bg-primary/90"
        data-test="new-medication"
        @click="showOrderDialog = true"
      >
        <Plus class="h-4 w-4 mr-1" />
        New order
      </button>
    </div>

    <div
      v-if="notice"
      class="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200 flex items-start justify-between gap-4"
      role="status"
      data-test="allergy-notice"
    >
      <div>
        <p class="font-medium">{{ notice.medication }} was ordered. Possible allergy / intolerance match:</p>
        <ul class="list-disc pl-5">
          <li v-for="w in notice.warnings" :key="w.cave_entry_id">
            {{ w.substance }} ({{ w.criticality }} criticality)
          </li>
        </ul>
      </div>
      <button class="shrink-0 text-xs underline" @click="notice = null">Dismiss</button>
    </div>

    <div v-if="store.loading" class="py-4 text-center text-muted-foreground">
      <Loader2 class="h-4 w-4 animate-spin mx-auto" />
    </div>
    <div
      v-else-if="store.error"
      class="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive flex items-center justify-between gap-4"
      data-test="medications-error"
    >
      <span>{{ store.error }}</span>
      <button
        class="shrink-0 rounded-md border border-input bg-background px-3 py-1 text-foreground hover:bg-accent"
        @click="store.fetchMedications(patientId)"
      >
        Retry
      </button>
    </div>
    <template v-else>
      <section>
        <h4 class="text-sm font-semibold mb-2">Active</h4>
        <p v-if="active.length === 0" class="text-sm text-muted-foreground" data-test="no-active">
          No active medications
        </p>
        <ul v-else class="divide-y rounded-md border" data-test="active-list">
          <li v-for="m in active" :key="m.composition_uid ?? m.medication_name" class="flex items-start justify-between gap-4 p-3">
            <div class="min-w-0">
              <p class="text-sm font-medium">{{ m.medication_name }}</p>
              <p class="text-xs text-muted-foreground">
                {{ formatDose(m) }} · {{ m.frequency }}
                <template v-if="m.route"> · {{ ROUTE_LABELS[m.route] }}</template>
                · since {{ formatDate(m.start_date) }}
                <template v-if="m.end_date"> until {{ formatDate(m.end_date) }}</template>
              </p>
              <p v-if="m.instructions" class="text-xs text-muted-foreground mt-1">{{ m.instructions }}</p>
            </div>
            <button
              v-if="auth.canWrite && m.composition_uid"
              class="shrink-0 rounded-md border border-input bg-background px-3 py-1 text-xs hover:bg-accent"
              data-test="stop-medication"
              @click="openStop(m)"
            >
              Stop
            </button>
          </li>
        </ul>
      </section>

      <section>
        <h4 class="text-sm font-semibold mb-2">Past</h4>
        <p v-if="past.length === 0" class="text-sm text-muted-foreground" data-test="no-past">
          No stopped or completed medications
        </p>
        <ul v-else class="divide-y rounded-md border" data-test="past-list">
          <li v-for="m in past" :key="m.composition_uid ?? m.medication_name" class="flex items-start justify-between gap-4 p-3">
            <div class="min-w-0">
              <p class="text-sm font-medium">{{ m.medication_name }}</p>
              <p class="text-xs text-muted-foreground">
                {{ formatDose(m) }} · {{ m.frequency }} · {{ formatDate(m.start_date) }}
                <template v-if="m.end_date"> – {{ formatDate(m.end_date) }}</template>
              </p>
              <p v-if="m.stop_reason" class="text-xs text-muted-foreground mt-1">Stopped: {{ m.stop_reason }}</p>
            </div>
            <span class="text-xs px-2 py-0.5 rounded-full shrink-0" :class="STATUS_CLASS[m.status]">
              {{ m.status }}
            </span>
          </li>
        </ul>
      </section>
    </template>

    <MedicationOrderDialog
      v-if="showOrderDialog"
      v-model:open="showOrderDialog"
      :patient-id="patientId"
      @created="onCreated"
    />
    <MedicationStopDialog
      v-model:open="showStopDialog"
      :patient-id="patientId"
      :order="stopTarget"
    />
  </div>
</template>
