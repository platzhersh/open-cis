<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { LayoutDashboard, Activity, Syringe, CalendarClock, Pill } from 'lucide-vue-next'

export type PatientSection = 'overview' | 'vitals' | 'vaccinations' | 'encounters' | 'medications'

defineProps<{ active: PatientSection; encounterCount?: number }>()

const route = useRoute()

const sections = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'vitals', label: 'Vital Signs', icon: Activity },
  { id: 'vaccinations', label: 'Vaccinations', icon: Syringe },
  { id: 'encounters', label: 'Encounters', icon: CalendarClock },
  { id: 'medications', label: 'Medications', icon: Pill, disabled: true },
] as const

// Overview is the default section, so it keeps a clean URL
const target = computed(() => (id: string) => ({
  path: route.path,
  query: { ...route.query, tab: id === 'overview' ? undefined : id },
}))
</script>

<template>
  <nav
    aria-label="Patient sections"
    class="flex gap-1 overflow-x-auto border-b"
    data-test="patient-sections"
  >
    <template v-for="s in sections" :key="s.id">
      <span
        v-if="'disabled' in s && s.disabled"
        class="inline-flex shrink-0 cursor-not-allowed items-center gap-2 px-4 py-2.5 text-sm text-muted-foreground/60"
        :title="`${s.label} — coming soon`"
      >
        <component :is="s.icon" :size="16" />
        {{ s.label }}
        <span class="rounded-full border px-1.5 text-[10px]">Soon</span>
      </span>
      <RouterLink
        v-else
        :to="target(s.id)"
        replace
        class="-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm transition-colors"
        :class="
          active === s.id
            ? 'border-primary font-medium text-foreground'
            : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
        "
        :aria-current="active === s.id ? 'page' : undefined"
      >
        <component :is="s.icon" :size="16" />
        {{ s.label }}
        <span
          v-if="s.id === 'encounters' && encounterCount"
          class="rounded-full bg-muted px-1.5 text-[10px] text-muted-foreground"
        >{{ encounterCount }}</span>
      </RouterLink>
    </template>
  </nav>
</template>
