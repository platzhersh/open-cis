/* global Event, HTMLButtonElement, HTMLInputElement, HTMLTextAreaElement, HTMLOptionElement */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { api, ApiRequestError } from '@/lib/api'
import { useAuthStore } from '@/stores/auth'
import MedicationPanel from './MedicationPanel.vue'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  ApiRequestError: class extends Error {
    status: number
    details?: Record<string, unknown>
    constructor(status: number, body: { message: string; details?: Record<string, unknown> }) {
      super(body.message)
      this.status = status
      this.details = body.details
    }
  },
}))

const order = (uid: string, over: Record<string, unknown> = {}) => ({
  composition_uid: uid,
  patient_id: 'p-1',
  medication_name: 'Paracetamol',
  medication_code: null,
  dose: 500,
  dose_unit: 'mg',
  frequency: 'twice daily',
  route: 'oral',
  instructions: null,
  start_date: '2026-12-01',
  end_date: null,
  encounter_id: null,
  status: 'active',
  stop_reason: null,
  stopped_at: null,
  template_id: 't',
  allergy_warnings: [],
  ...over,
})

let encounters: unknown[] = []

async function mountPanel(items: unknown[], role: 'CLINICIAN' | 'READONLY' = 'CLINICIAN') {
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url.includes('/lookup')) return { items: [] }
    if (url.includes('/api/encounters')) return encounters
    return { items, total: items.length }
  })
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().user = { role } as never
  const wrapper = mount(MedicationPanel, {
    props: { patientId: 'p-1' },
    attachTo: document.body,
    global: { plugins: [pinia] },
  })
  await flushPromises()
  return wrapper
}

describe('MedicationPanel', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset()
    vi.mocked(api.post).mockReset()
    encounters = []
    document.body.innerHTML = ''
  })

  it('splits active from past orders', async () => {
    const w = await mountPanel([
      order('a'),
      order('b', { medication_name: 'Ibuprofen', status: 'stopped', stop_reason: 'GI upset' }),
    ])
    expect(w.get('[data-test="active-list"]').text()).toContain('Paracetamol')
    expect(w.get('[data-test="active-list"]').text()).toContain('500 mg')
    expect(w.get('[data-test="past-list"]').text()).toContain('Ibuprofen')
    expect(w.get('[data-test="past-list"]').text()).toContain('GI upset')
    w.unmount()
  })

  it('shows empty states', async () => {
    const w = await mountPanel([])
    expect(w.find('[data-test="no-active"]').exists()).toBe(true)
    expect(w.find('[data-test="no-past"]').exists()).toBe(true)
    w.unmount()
  })

  it('hides write actions for read-only users', async () => {
    const w = await mountPanel([order('a')], 'READONLY')
    expect(w.find('[data-test="new-medication"]').exists()).toBe(false)
    expect(w.find('[data-test="stop-medication"]').exists()).toBe(false)
    w.unmount()
  })

  it('shows an error with retry', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('boom'))
    const pinia = createPinia()
    setActivePinia(pinia)
    useAuthStore().user = { role: 'CLINICIAN' } as never
    const w = mount(MedicationPanel, { props: { patientId: 'p-1' }, global: { plugins: [pinia] } })
    await flushPromises()
    expect(w.get('[data-test="medications-error"]').text()).toContain('boom')
    w.unmount()
  })

  it('stops an order with a required reason', async () => {
    const w = await mountPanel([order('uid-1::sys::1')])
    vi.mocked(api.post).mockResolvedValue(order('uid-1::sys::2', { status: 'stopped' }))
    await w.get('[data-test="stop-medication"]').trigger('click')
    await flushPromises()
    const submit = document.body.querySelector('[data-test="stop-submit"]') as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    const reason = document.body.querySelector('[data-test="stop-reason"]') as HTMLTextAreaElement
    reason.value = 'adverse effect'
    reason.dispatchEvent(new Event('input'))
    await flushPromises()
    expect(submit.disabled).toBe(false)
    submit.click()
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith(
      '/api/medications/patient/p-1/uid-1%3A%3Asys%3A%3A1/stop',
      { reason: 'adverse effect' },
    )
    w.unmount()
  })

  it('blocks on a high-criticality conflict until acknowledged, then resubmits', async () => {
    const w = await mountPanel([])
    const warning = { cave_entry_id: 'c1', substance: 'Paracetamol', criticality: 'high', matched_on: 'name' }
    vi.mocked(api.post)
      .mockRejectedValueOnce(new ApiRequestError(409, { error: 'allergy_conflict', message: 'x', details: { allergy_warnings: [warning] } } as never))
      .mockResolvedValueOnce(order('new'))
    await w.get('[data-test="new-medication"]').trigger('click')
    await flushPromises()
    const set = (sel: string, v: string) => {
      const el = document.body.querySelector(sel) as HTMLInputElement
      el.value = v
      el.dispatchEvent(new Event('input'))
    }
    set('[data-test="med-name"]', 'Paracetamol')
    set('[data-test="med-dose"]', '500')
    set('[data-test="med-frequency"]', 'daily')
    await flushPromises()
    const submit = document.body.querySelector('[data-test="med-submit"]') as HTMLButtonElement
    submit.click()
    await flushPromises()
    expect(document.body.querySelector('[data-test="allergy-warning"]')?.textContent).toContain('Paracetamol')
    const btn = document.body.querySelector('[data-test="med-submit"]') as HTMLButtonElement
    expect(btn.disabled).toBe(true)
    const ack = document.body.querySelector('[data-test="allergy-ack"]') as HTMLInputElement
    ack.click()
    await flushPromises()
    btn.click()
    await flushPromises()
    const second = vi.mocked(api.post).mock.calls[1][1] as Record<string, unknown>
    expect(second.acknowledge_allergy_warning).toBe(true)
    expect(second.medication_code).toBeNull()
    w.unmount()
  })

  it('uses a picked drug as a coded medication', async () => {
    vi.useFakeTimers()
    const w = await mountPanel([])
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url.includes('/lookup')) {
        return { items: [{ terminology: 'atc', code: 'N02BE01', display: 'paracetamol' }] }
      }
      return url.includes('/api/encounters') ? [] : { items: [], total: 0 }
    })
    await w.get('[data-test="new-medication"]').trigger('click')
    await flushPromises()
    const name = document.body.querySelector('[data-test="med-name"]') as HTMLInputElement
    name.value = 'parac'
    name.dispatchEvent(new Event('input'))
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    ;(document.body.querySelector('[data-test="med-suggestions"] button') as HTMLButtonElement).click()
    await flushPromises()
    expect(document.body.querySelector('[data-test="med-coded"]')?.textContent).toContain('N02BE01')
    vi.useRealTimers()
    w.unmount()
  })

  const fill = async (sel: string, v: string) => {
    const el = document.body.querySelector(sel) as HTMLInputElement
    el.value = v
    el.dispatchEvent(new Event('input'))
    await flushPromises()
  }

  it('does not carry an acknowledgement over to an edited medication', async () => {
    const w = await mountPanel([])
    const warning = { cave_entry_id: 'c1', substance: 'Paracetamol', criticality: 'high', matched_on: 'name' }
    vi.mocked(api.post).mockRejectedValueOnce(
      new ApiRequestError(409, { error: 'allergy_conflict', message: 'x', details: { allergy_warnings: [warning] } } as never),
    )
    await w.get('[data-test="new-medication"]').trigger('click')
    await flushPromises()
    await fill('[data-test="med-name"]', 'Paracetamol')
    await fill('[data-test="med-dose"]', '500')
    await fill('[data-test="med-frequency"]', 'daily')
    ;(document.body.querySelector('[data-test="med-submit"]') as HTMLButtonElement).click()
    await flushPromises()
    expect(document.body.querySelector('[data-test="allergy-warning"]')).not.toBeNull()
    ;(document.body.querySelector('[data-test="allergy-ack"]') as HTMLInputElement).click()
    await flushPromises()
    // Changing the medication drops the warning and the acknowledgement
    await fill('[data-test="med-name"]', 'Ibuprofen')
    expect(document.body.querySelector('[data-test="allergy-warning"]')).toBeNull()
    w.unmount()
  })

  it('ignores a conflict response that arrives after the medication was edited', async () => {
    const w = await mountPanel([])
    let reject!: (e: unknown) => void
    vi.mocked(api.post).mockReturnValueOnce(new Promise((_, r) => (reject = r)) as never)
    await w.get('[data-test="new-medication"]').trigger('click')
    await flushPromises()
    await fill('[data-test="med-name"]', 'Paracetamol')
    await fill('[data-test="med-dose"]', '500')
    await fill('[data-test="med-frequency"]', 'daily')
    ;(document.body.querySelector('[data-test="med-submit"]') as HTMLButtonElement).click()
    await flushPromises()
    await fill('[data-test="med-name"]', 'Ibuprofen') // edited while the request is in flight
    reject(
      new ApiRequestError(409, {
        error: 'allergy_conflict',
        message: 'x',
        details: { allergy_warnings: [{ cave_entry_id: 'c1', substance: 'Paracetamol', criticality: 'high', matched_on: 'name' }] },
      } as never),
    )
    await flushPromises()
    expect(document.body.querySelector('[data-test="allergy-warning"]')).toBeNull()
    w.unmount()
  })

  it('shows non-blocking allergy warnings after the order was saved', async () => {
    const w = await mountPanel([])
    const warning = { cave_entry_id: 'c1', substance: 'Paracetamol', criticality: 'low', matched_on: 'name' }
    vi.mocked(api.post).mockResolvedValueOnce(order('new', { allergy_warnings: [warning] }))
    await w.get('[data-test="new-medication"]').trigger('click')
    await flushPromises()
    await fill('[data-test="med-name"]', 'Paracetamol')
    await fill('[data-test="med-dose"]', '500')
    await fill('[data-test="med-frequency"]', 'daily')
    ;(document.body.querySelector('[data-test="med-submit"]') as HTMLButtonElement).click()
    await flushPromises()
    expect(w.get('[data-test="allergy-notice"]').text()).toContain('Paracetamol (low criticality)')
    w.unmount()
  })

  it("offers only this patient's encounters", async () => {
    encounters = [
      { id: 'e-1', patient_id: 'p-1', type: 'ambulatory', start_time: '2026-12-01T10:00:00Z' },
      { id: 'e-2', patient_id: 'other', type: 'ambulatory', start_time: '2026-12-01T10:00:00Z' },
    ]
    const w = await mountPanel([])
    await w.get('[data-test="new-medication"]').trigger('click')
    await flushPromises()
    const options = [...document.body.querySelectorAll('[data-test="med-encounter"] option')].map(
      (o) => (o as HTMLOptionElement).value,
    )
    expect(options).toEqual(['', 'e-1'])
    w.unmount()
  })

  it('shows date-only values as the same calendar day in every time zone', async () => {
    const w = await mountPanel([order('a', { start_date: '2026-12-04' })])
    expect(w.get('[data-test="active-list"]').text()).toContain(new Date(2026, 11, 4).toLocaleDateString())
    w.unmount()
  })

  it('does not refresh another patient after a delayed write', async () => {
    const w = await mountPanel([order('a')])
    let resolve!: (v: unknown) => void
    vi.mocked(api.post).mockReturnValueOnce(new Promise((r) => (resolve = r)) as never)
    await w.get('[data-test="stop-medication"]').trigger('click')
    await flushPromises()
    await fill('[data-test="stop-reason"]', 'x')
    ;(document.body.querySelector('[data-test="stop-submit"]') as HTMLButtonElement).click()
    await flushPromises()
    await w.setProps({ patientId: 'p-2' }) // the user switched patient while the stop is in flight
    await flushPromises()
    const before = vi.mocked(api.get).mock.calls.filter((c) => String(c[0]).includes('/patient/p-1')).length
    resolve(order('a', { status: 'stopped' }))
    await flushPromises()
    const after = vi.mocked(api.get).mock.calls.filter((c) => String(c[0]).includes('/patient/p-1')).length
    expect(after).toBe(before)
    w.unmount()
  })

  it('ignores a failed write of another patient', async () => {
    const w = await mountPanel([order('a')])
    let reject!: (e: unknown) => void
    vi.mocked(api.post).mockReturnValueOnce(new Promise((_, r) => (reject = r)) as never)
    await w.get('[data-test="stop-medication"]').trigger('click')
    await flushPromises()
    await fill('[data-test="stop-reason"]', 'x')
    ;(document.body.querySelector('[data-test="stop-submit"]') as HTMLButtonElement).click()
    await flushPromises()
    vi.mocked(api.get).mockResolvedValue({ items: [order('b', { patient_id: 'p-2' })], total: 1 } as never)
    await w.setProps({ patientId: 'p-2' })
    await flushPromises()
    reject(new Error('boom'))
    await flushPromises()
    expect(w.text()).not.toContain('boom')
    expect(w.find('[data-test="active-list"]').exists()).toBe(true)
    w.unmount()
  })
})
