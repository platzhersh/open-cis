<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { AlertTriangle, Download, Loader2, Upload, User } from 'lucide-vue-next'
import { useVaccinationStore } from '@/stores/vaccination'
import { useAuthStore } from '@/stores/auth'
import { groupByTargetDisease, type VaccinationImportResponse } from '@/types/vaccination'

const props = defineProps<{ patientId: string }>()

const store = useVaccinationStore()
const auth = useAuthStore()

const fileInput = ref<HTMLInputElement | null>(null)
const importResult = ref<VaccinationImportResponse | null>(null)

const groups = computed(() => groupByTargetDisease(store.items))
const duplicateCount = computed(() => store.items.filter((v) => v.probable_duplicate).length)

watch(
  () => props.patientId,
  (id) => {
    importResult.value = null
    store.fetchVaccinations(id)
  },
  { immediate: true }
)

function formatDate(iso: string): string {
  const d = new Date(iso)
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString()
}

async function onFileSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  importResult.value = await store.importFile(props.patientId, file)
}

async function exportBundle() {
  const bundle = await store.exportBundle(props.patientId)
  if (!bundle) return
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/fhir+json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `vaccinations-ch-vacd-${props.patientId}.json`
  a.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <div class="space-y-4" data-test="vaccination-panel">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 class="text-lg font-semibold">Vaccinations</h3>
        <p class="text-xs text-muted-foreground">
          CH VACD records stored as openEHR compositions
        </p>
      </div>
      <div class="flex gap-2">
        <input
          ref="fileInput"
          type="file"
          accept=".json,.zip,application/json,application/zip"
          class="hidden"
          data-test="import-input"
          @change="onFileSelected"
        />
        <button
          v-if="auth.canWrite"
          type="button"
          class="inline-flex items-center justify-center rounded-md text-sm font-medium border border-input bg-background h-9 px-3 hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
          :disabled="store.importing"
          data-test="import-button"
          @click="fileInput?.click()"
        >
          <Loader2 v-if="store.importing" class="h-4 w-4 mr-2 animate-spin" />
          <Upload v-else class="h-4 w-4 mr-2" />
          Import
        </button>
        <button
          type="button"
          class="inline-flex items-center justify-center rounded-md text-sm font-medium border border-input bg-background h-9 px-3 hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
          :disabled="store.total === 0"
          data-test="export-button"
          @click="exportBundle"
        >
          <Download class="h-4 w-4 mr-2" />
          Export CH VACD
        </button>
      </div>
    </div>

    <div
      v-if="store.error"
      class="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive"
      data-test="error"
    >
      {{ store.error }}
    </div>

    <div
      v-if="importResult"
      class="rounded-md border bg-muted/40 p-3 text-sm"
      data-test="import-result"
    >
      Imported {{ importResult.created }} new,
      {{ importResult.skipped_existing }} already present<span v-if="importResult.errors">,
        <span class="text-destructive">{{ importResult.errors }} failed</span></span><span
        v-if="importResult.skipped_documents.length"
      >, {{ importResult.skipped_documents.length }} non-VACD documents skipped</span>.
    </div>

    <div
      v-if="duplicateCount > 0"
      class="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
      data-test="duplicate-summary"
    >
      <AlertTriangle class="h-4 w-4 mt-0.5 shrink-0" />
      <span>
        {{ duplicateCount }} records are probable duplicates (same vaccine and date). Review the
        dose numbers before relying on them.
      </span>
    </div>

    <div v-if="store.loading" class="py-4 text-center text-muted-foreground">
      <Loader2 class="h-4 w-4 animate-spin mx-auto mb-1" />
      <p class="text-sm">Loading vaccinations...</p>
    </div>

    <p
      v-else-if="store.total === 0 && !store.error"
      class="text-sm text-muted-foreground"
      data-test="empty"
    >
      No vaccinations recorded. Import a CH VACD Bundle (.json) or an XDM export (.zip).
    </p>

    <div v-else class="space-y-5">
      <section v-for="group in groups" :key="group.key" :data-test="`group-${group.key}`">
        <h4 class="text-sm font-semibold mb-2">
          {{ group.label }}
          <span class="ml-1 font-normal text-muted-foreground">({{ group.items.length }})</span>
        </h4>
        <ul class="divide-y rounded-md border">
          <li
            v-for="v in group.items"
            :key="v.composition_uid"
            class="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
            data-test="vaccination-row"
          >
            <div class="space-y-0.5">
              <div class="font-medium">
                {{ v.vaccine.display || v.vaccine.code }}
                <span v-if="v.dose_number" class="ml-1 text-muted-foreground font-normal">
                  · dose {{ v.dose_number }}
                </span>
              </div>
              <div class="text-xs text-muted-foreground">
                {{ formatDate(v.occurrence) }}
                <span v-if="v.lot_number"> · lot {{ v.lot_number }}</span>
                <span v-if="v.organization_name"> · {{ v.organization_name }}</span>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <span
                v-if="v.author_kind === 'patient'"
                class="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-800 dark:bg-blue-950 dark:text-blue-200"
                data-test="self-entered"
              >
                <User class="h-3 w-3" /> Self-entered
              </span>
              <span
                v-if="v.probable_duplicate"
                class="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200"
                data-test="duplicate-badge"
              >
                <AlertTriangle class="h-3 w-3" /> Probable duplicate
              </span>
            </div>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
