<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { Users, CalendarClock, Search } from 'lucide-vue-next'
import { usePatientContextStore } from '@/stores/patientContext'

const context = usePatientContextStore()
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
</script>

<template>
  <div class="space-y-6">
    <div>
      <h1 class="text-3xl font-bold tracking-tight">
        Dashboard
      </h1>
      <p class="text-muted-foreground">
        Welcome to Open CIS - Clinical Information System
      </p>
    </div>

    <div class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      <RouterLink
        to="/patients"
        class="flex items-start gap-4 p-6 bg-card rounded-lg border hover:border-primary transition-colors"
      >
        <span class="rounded-md bg-primary/10 p-2 text-primary">
          <Users :size="24" />
        </span>
        <div>
          <h3 class="text-lg font-semibold">
            Patients
          </h3>
          <p class="text-sm text-muted-foreground mt-1">
            View and manage patient records
          </p>
        </div>
      </RouterLink>

      <RouterLink
        to="/encounters"
        class="flex items-start gap-4 p-6 bg-card rounded-lg border hover:border-primary transition-colors"
      >
        <span class="rounded-md bg-primary/10 p-2 text-primary">
          <CalendarClock :size="24" />
        </span>
        <div>
          <h3 class="text-lg font-semibold">
            Encounters
          </h3>
          <p class="text-sm text-muted-foreground mt-1">
            Clinical encounters and visits
          </p>
        </div>
      </RouterLink>

      <button
        type="button"
        data-test="find-patient"
        class="flex items-start gap-4 p-6 bg-card rounded-lg border hover:border-primary transition-colors text-left"
        @click="context.searchOpen = true"
      >
        <span class="rounded-md bg-primary/10 p-2 text-primary">
          <Search :size="24" />
        </span>
        <div>
          <h3 class="text-lg font-semibold">
            Find patient
          </h3>
          <p class="text-sm text-muted-foreground mt-1">
            Search by name or MRN
            <kbd class="ml-1 rounded border bg-background px-1.5 py-0.5 font-mono text-[10px]">{{ isMac ? '⌘' : 'Ctrl' }} K</kbd>
          </p>
        </div>
      </button>
    </div>

    <div
      v-if="context.openPatients.length"
      class="rounded-lg border p-6"
      data-test="open-patients"
    >
      <h2 class="text-xl font-semibold mb-4">
        Open patients
      </h2>
      <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <li
          v-for="p in context.openPatients"
          :key="p.id"
        >
          <RouterLink
            :to="`/patients/${p.id}`"
            class="block rounded-md border px-3 py-2 hover:bg-accent transition-colors"
          >
            <span class="block text-sm font-medium truncate">{{ p.name }}</span>
            <span class="block text-xs text-muted-foreground font-mono">{{ p.mrn }}</span>
          </RouterLink>
        </li>
      </ul>
    </div>

    <div class="rounded-lg border p-6">
      <h2 class="text-xl font-semibold mb-4">
        About Open CIS
      </h2>
      <p class="text-muted-foreground">
        Open CIS is a minimal Clinical Information System built on openEHR/EHRBase
        for learning and experimentation with clinical data architecture.
      </p>
      <ul class="mt-4 space-y-2 text-sm text-muted-foreground">
        <li>• EHRBase for clinical data storage (openEHR)</li>
        <li>• PostgreSQL for application data (users, audit logs)</li>
        <li>• FastAPI backend with async Python</li>
        <li>• Vue 3 frontend with TypeScript</li>
      </ul>
    </div>
  </div>
</template>
