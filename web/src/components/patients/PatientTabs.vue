<script setup lang="ts">
import { RouterLink, useRouter } from 'vue-router'
import { X, Plus } from 'lucide-vue-next'
import { usePatientContextStore } from '@/stores/patientContext'

defineEmits<{ (e: 'search'): void }>()

const router = useRouter()
const context = usePatientContextStore()

function closeTab(id: string) {
  const wasActive = context.activeId === id
  const next = context.close(id)
  if (!wasActive) return
  router.push(next ? `/patients/${next}` : '/patients')
}
</script>

<template>
  <div
    v-if="context.openPatients.length"
    class="border-b bg-muted/30"
    data-test="patient-tabs"
  >
    <div class="container flex items-end gap-1 overflow-x-auto px-4 pt-2">
      <div
        v-for="p in context.openPatients"
        :key="p.id"
        data-test="patient-tab"
        class="group flex max-w-[16rem] shrink-0 items-center rounded-t-md border border-b-0 text-sm transition-colors"
        :class="
          context.activeId === p.id
            ? 'bg-background font-medium border-t-2 border-t-primary -mb-px'
            : 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground'
        "
      >
        <RouterLink
          :to="`/patients/${p.id}`"
          class="min-w-0 py-1.5 pl-3 pr-1"
          :aria-current="context.activeId === p.id ? 'page' : undefined"
        >
          <span class="block truncate">{{ p.name }}</span>
          <span class="block truncate font-mono text-[10px] leading-3 text-muted-foreground">{{ p.mrn }}</span>
        </RouterLink>
        <button
          type="button"
          class="mr-1 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          :title="`Close ${p.name}`"
          :aria-label="`Close ${p.name}`"
          @click="closeTab(p.id)"
        >
          <X :size="14" />
        </button>
      </div>
      <button
        type="button"
        class="mb-1 ml-1 shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
        title="Open another patient"
        aria-label="Open another patient"
        @click="$emit('search')"
      >
        <Plus :size="16" />
      </button>
    </div>
  </div>
</template>
