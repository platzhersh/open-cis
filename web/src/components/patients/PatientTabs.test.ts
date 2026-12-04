import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import PatientTabs from './PatientTabs.vue'
import { usePatientContextStore } from '@/stores/patientContext'

const p = (id: string, given: string) => ({
  id,
  mrn: `MRN-${id}`,
  given_name: given,
  family_name: 'Test',
  birth_date: null,
})

async function setup() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/patients', component: { template: '<div/>' } },
      { path: '/patients/:id', component: { template: '<div/>' } },
    ],
  })
  const context = usePatientContextStore()
  context.open(p('1', 'Ann'))
  context.open(p('2', 'Bob'))
  await router.push('/patients/2')
  const wrapper = mount(PatientTabs, { global: { plugins: [router] } })
  return { wrapper, router, context }
}

describe('PatientTabs', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('renders nothing without open patients', () => {
    const wrapper = mount(PatientTabs, {
      global: { plugins: [createRouter({ history: createMemoryHistory(), routes: [] })] },
    })
    expect(wrapper.find('[data-test="patient-tabs"]').exists()).toBe(false)
  })

  it('shows one tab per open patient', async () => {
    const { wrapper } = await setup()
    expect(wrapper.findAll('[data-test="patient-tab"]')).toHaveLength(2)
    expect(wrapper.text()).toContain('Ann Test')
    expect(wrapper.text()).toContain('Bob Test')
  })

  it('closing the active tab navigates to the neighbouring patient', async () => {
    const { wrapper, router } = await setup()
    await wrapper.get('button[aria-label="Close Bob Test"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/patients/1')
  })

  it('closing the last tab returns to the patient list', async () => {
    const { wrapper, router, context } = await setup()
    context.close('1')
    await wrapper.get('button[aria-label="Close Bob Test"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/patients')
  })

  it('closing an inactive tab does not navigate', async () => {
    const { wrapper, router } = await setup()
    await wrapper.get('button[aria-label="Close Ann Test"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/patients/2')
  })

  it('emits search from the + button', async () => {
    const { wrapper } = await setup()
    await wrapper.get('button[aria-label="Open another patient"]').trigger('click')
    expect(wrapper.emitted('search')).toHaveLength(1)
  })
})
