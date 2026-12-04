<script setup lang="ts">
/* global KeyboardEvent */
import { ref, onMounted, onBeforeUnmount, computed, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import { Github, Moon, Sun, LogOut, Search } from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { usePatientContextStore } from '@/stores/patientContext'
import PatientSearch from '@/components/patients/PatientSearch.vue'
import PatientTabs from '@/components/patients/PatientTabs.vue'

const version = __APP_VERSION__
const isDark = ref(false)
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const patientContext = usePatientContextStore()
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

const showNav = computed(() => !route.meta.public)

function toggleDark() {
  isDark.value = !isDark.value
  document.documentElement.classList.toggle('dark', isDark.value)
  localStorage.setItem('theme', isDark.value ? 'dark' : 'light')
}

// Only patient-scoped pages have an active patient context
const PATIENT_ROUTES = ['patient-detail', 'encounter-detail']
watch(
  () => route.name,
  (name) => {
    if (!PATIENT_ROUTES.includes(name as string)) patientContext.setActive(null)
    else if (name === 'patient-detail') patientContext.setActive(route.params.id as string)
  },
)

function onGlobalKeydown(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && showNav.value) {
    e.preventDefault()
    patientContext.searchOpen = true
  }
}

function handleLogout() {
  patientContext.closeAll()
  auth.clearAuth()
  router.push('/login')
}

onMounted(() => {
  window.addEventListener('keydown', onGlobalKeydown)
  const saved = localStorage.getItem('theme')
  isDark.value = saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', isDark.value)
})

onBeforeUnmount(() => window.removeEventListener('keydown', onGlobalKeydown))
</script>

<template>
  <div class="flex min-h-screen flex-col bg-background">
    <header v-if="showNav" class="border-b">
      <div class="container flex h-16 items-center justify-between px-3 sm:px-4">
        <nav class="flex shrink-0 items-center space-x-3 whitespace-nowrap sm:space-x-4 lg:space-x-6">
          <RouterLink
            to="/"
            class="flex items-center gap-2"
          >
            <!-- Brand logo mark (isometric brick) -->
            <svg width="28" height="28" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" class="shrink-0">
              <path d="M20 65L50 80L80 65V50L50 65L20 50V65Z" fill="#F39200"/>
              <path d="M50 35L80 50L50 65L20 50L50 35Z" fill="#F39200" fill-opacity="0.8"/>
              <path d="M20 40L50 55L80 40V25L50 40L20 25V40Z" fill="#005EB8"/>
              <path d="M50 10L80 25L50 40L20 25L50 10Z" fill="#005EB8" fill-opacity="0.8"/>
            </svg>
            <!-- Brand wordmark -->
            <span class="hidden text-lg tracking-tighter sm:inline">
              <span class="font-light">open</span><span class="font-black text-primary">cis</span>
            </span>
          </RouterLink>
          <RouterLink
            to="/patients"
            class="text-sm font-medium text-muted-foreground transition-colors hover:text-primary"
          >
            Patients
          </RouterLink>
          <RouterLink
            to="/encounters"
            class="text-sm font-medium text-muted-foreground transition-colors hover:text-primary"
          >
            Encounters
          </RouterLink>
          <RouterLink
            to="/system"
            class="text-sm font-medium text-muted-foreground transition-colors hover:text-primary"
          >
            System
          </RouterLink>
        </nav>
        <button
          type="button"
          data-test="open-patient-search"
          class="mx-4 hidden h-9 min-w-0 max-w-72 flex-1 items-center gap-2 rounded-md border bg-muted/40 px-3 text-sm text-muted-foreground transition-colors hover:bg-muted md:flex"
          @click="patientContext.searchOpen = true"
        >
          <Search :size="14" />
          <span class="min-w-0 flex-1 truncate whitespace-nowrap text-left">Find patient…</span>
          <kbd class="shrink-0 whitespace-nowrap rounded border bg-background px-1.5 py-0.5 font-mono text-[10px]">{{ isMac ? '⌘' : 'Ctrl' }} K</kbd>
        </button>
        <button
          type="button"
          class="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-primary md:hidden"
          title="Find patient"
          aria-label="Find patient"
          @click="patientContext.searchOpen = true"
        >
          <Search :size="18" />
        </button>
        <div class="flex shrink-0 items-center gap-1 whitespace-nowrap sm:gap-2 lg:gap-4">
          <!-- User info + role badge -->
          <div v-if="auth.user" class="flex items-center gap-2">
            <span class="hidden text-sm text-muted-foreground lg:inline">
              {{ auth.user.name }}
            </span>
            <span class="hidden items-center rounded-full border px-2 py-0.5 text-xs font-medium text-muted-foreground sm:inline-flex">
              {{ auth.user.role }}
            </span>
          </div>

          <button
            class="inline-flex items-center justify-center rounded-md p-2 text-muted-foreground transition-colors hover:text-primary hover:bg-accent"
            :title="isDark ? 'Switch to light mode' : 'Switch to dark mode'"
            @click="toggleDark"
          >
            <Sun v-if="isDark" :size="18" />
            <Moon v-else :size="18" />
          </button>
        <span class="hidden font-mono text-xs text-muted-foreground/60 lg:inline">v{{ version }}</span>
        <a
          href="https://github.com/platzhersh/open-cis"
          target="_blank"
          rel="noopener noreferrer"
          class="hidden items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-primary sm:flex"
          title="View source code on GitHub"
        >
          <Github :size="18" />
          <span class="hidden xl:inline">Open Source</span>
        </a>
        <button
          v-if="auth.isAuthenticated"
          class="inline-flex items-center justify-center rounded-md p-2 text-muted-foreground transition-colors hover:text-destructive hover:bg-accent"
          title="Sign out"
          @click="handleLogout"
        >
          <LogOut :size="18" />
        </button>
        </div>
      </div>
    </header>
    <PatientTabs v-if="showNav" @search="patientContext.searchOpen = true" />
    <PatientSearch v-if="showNav" v-model:open="patientContext.searchOpen" />
    <main :class="showNav ? 'container flex-1 py-6' : 'flex flex-1 flex-col'">
      <RouterView :key="route.path" />
    </main>
    <footer data-test="app-footer" class="mt-auto border-t py-6 text-center text-xs text-muted-foreground">
      <div class="container flex flex-col items-center justify-center gap-1 px-4 sm:flex-row sm:gap-3">
        <span>
          Created by
          <a
            href="https://www.platzh1rsch.ch/"
            target="_blank"
            rel="noopener noreferrer"
            class="font-medium text-foreground underline-offset-4 hover:text-primary hover:underline"
          >Christian Glatthard</a>
        </span>
        <span class="hidden sm:inline" aria-hidden="true">·</span>
        <a
          href="https://medium.com/@platzh1rsch/building-open-cis-a-minimal-clinical-information-system-on-openehr-7d3c5d75bae8"
          target="_blank"
          rel="noopener noreferrer"
          class="underline-offset-4 hover:text-primary hover:underline"
        >Read the article series</a>
        <span class="hidden sm:inline" aria-hidden="true">·</span>
        <a
          href="https://www.platzh1rsch.ch/#open-cis"
          target="_blank"
          rel="noopener noreferrer"
          class="underline-offset-4 hover:text-primary hover:underline"
        >Project page</a>
      </div>
    </footer>
  </div>
</template>
