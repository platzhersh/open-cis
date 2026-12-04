<script setup lang="ts">
import { ref, watch } from 'vue'
import {
  DialogRoot,
  DialogPortal,
  DialogOverlay,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from 'radix-vue'
import { Loader2 } from 'lucide-vue-next'
import { useMedicationStore } from '@/stores/medication'
import type { MedicationOrder } from '@/types/medication'

const props = defineProps<{ open: boolean; patientId: string; order: MedicationOrder | null }>()
const emit = defineEmits<{ 'update:open': [value: boolean] }>()

const store = useMedicationStore()
const reason = ref('')
const submitting = ref(false)
const error = ref<string | null>(null)

watch(
  () => props.open,
  (isOpen) => {
    generation++ // invalidates a submission still in flight from an earlier opening
    if (isOpen) {
      reason.value = ''
      error.value = null
      submitting.value = false
    }
  },
)

// Each opening is a new "generation"; a submission only touches the form it was started from
let generation = 0

async function submit() {
  const uid = props.order?.composition_uid
  if (!uid || !reason.value.trim() || submitting.value) return
  const mine = generation
  submitting.value = true
  error.value = null
  const ok = await store.stopOrder(props.patientId, uid, reason.value.trim())
  if (mine !== generation) return // the dialog was closed / reopened for another order meanwhile
  submitting.value = false
  if (ok) emit('update:open', false)
  else error.value = store.error ?? 'Failed to stop medication'
}
</script>

<template>
  <DialogRoot :open="open" @update:open="emit('update:open', $event)">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 bg-black/50" />
      <DialogContent
        class="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-background rounded-lg border shadow-lg w-full max-w-md p-6"
        data-test="medication-stop-dialog"
      >
        <DialogTitle class="text-lg font-semibold">Stop medication</DialogTitle>
        <DialogDescription class="text-sm text-muted-foreground mb-4">
          Stopping {{ order?.medication_name }} keeps the order in the history with the reason below.
        </DialogDescription>
        <form class="space-y-4" @submit.prevent="submit">
          <div class="space-y-1">
            <label for="stop-reason" class="text-sm font-medium">
              Reason <span class="text-destructive">*</span>
            </label>
            <textarea
              id="stop-reason"
              v-model="reason"
              rows="3"
              class="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              data-test="stop-reason"
            />
          </div>
          <p v-if="error" class="text-sm text-destructive" data-test="stop-error">{{ error }}</p>
          <div class="flex justify-end gap-2">
            <DialogClose
              type="button"
              class="rounded-md border border-input bg-background px-4 h-9 text-sm hover:bg-accent"
            >
              Cancel
            </DialogClose>
            <button
              type="submit"
              :disabled="!reason.trim() || submitting"
              class="inline-flex items-center rounded-md bg-destructive text-destructive-foreground px-4 h-9 text-sm font-medium hover:bg-destructive/90 disabled:opacity-50"
              data-test="stop-submit"
            >
              <Loader2 v-if="submitting" class="h-4 w-4 mr-1 animate-spin" />
              Stop medication
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
