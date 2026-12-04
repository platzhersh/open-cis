import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { api } from '@/lib/api'
import type { CaveEntry, CaveSummary } from '@/types/cave'
import CaveEntryDialog from './CaveEntryDialog.vue'
import CaveManagementPanel from './CaveManagementPanel.vue'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const entry = (id: string, overrides: Partial<CaveEntry> = {}): CaveEntry => ({
  id,
  ehr_id: 'ehr-1',
  patient_id: 'p-1',
  substance: `Substance ${id}`,
  category: 'medication',
  reaction_type: 'allergy',
  criticality: 'high',
  status: 'active',
  onset_date: null,
  recorded_date: '2026-01-01T00:00:00Z',
  last_updated: '2026-01-01T00:00:00Z',
  comment: null,
  reactions: [],
  composition_uid: `${id}::host::1`,
  template_id: 't',
  archetype_ids: [],
  ...overrides,
})

const summary = (overrides: Partial<CaveSummary> = {}): CaveSummary => ({
  patient_id: 'p-1',
  total_active: 0,
  has_high_criticality: false,
  has_nka_declaration: false,
  entries: [],
  ...overrides,
})

let wrapper: VueWrapper | undefined
// happy-dom has no window.confirm, so stub it as a global
const confirmSpy = vi.fn<(message?: string) => boolean>()

// radix-vue teleports dialog content to <body>, so query the document rather than the wrapper
const screen = () => new DOMWrapper(document.body)
const pageText = () => document.body.textContent ?? ''
const buttons = (label: string) => screen().findAll('button').filter((b) => b.text() === label)
const button = (label: string) => buttons(label)[0]

/** Route GETs by URL so the list and summary calls can return different shapes. */
function mockServer(entries: CaveEntry[] = [], sum: CaveSummary = summary()) {
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url.startsWith('/api/cave/summary')) return sum
    return { items: entries, total: entries.length }
  })
}

const listCalls = () => vi.mocked(api.get).mock.calls.filter((c) => c[0] === '/api/cave')
const summaryCalls = () =>
  vi.mocked(api.get).mock.calls.filter((c) => String(c[0]).startsWith('/api/cave/summary'))

/** Mount closed, then open — entries load only when `open` flips to true. */
async function openPanel(patientName?: string) {
  wrapper = mount(CaveManagementPanel, {
    props: { open: false, patientId: 'p-1', patientName },
    attachTo: document.body,
  })
  await wrapper.setProps({ open: true })
  await flushPromises()
  return wrapper
}

describe('CaveManagementPanel', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    for (const fn of [api.get, api.post, api.patch, api.delete]) vi.mocked(fn).mockReset()
    confirmSpy.mockReset().mockReturnValue(true)
    vi.stubGlobal('confirm', confirmSpy)
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it('renders nothing and loads nothing while closed', () => {
    wrapper = mount(CaveManagementPanel, {
      props: { open: false, patientId: 'p-1' },
      attachTo: document.body,
    })
    expect(pageText()).toBe('')
    expect(api.get).not.toHaveBeenCalled()
  })

  describe('loading', () => {
    it('fetches entries and the summary when opened', async () => {
      mockServer()
      await openPanel()
      expect(listCalls()[0][1]).toEqual({ patient_id: 'p-1' })
      expect(summaryCalls()).toHaveLength(1)
    })

    it('shows the patient name, or a fallback', async () => {
      mockServer()
      await openPanel('Jane Doe')
      expect(pageText()).toContain('Jane Doe')
      wrapper!.unmount()
      document.body.innerHTML = ''
      await openPanel()
      expect(pageText()).toContain('Patient')
    })

    it('shows a loading indicator while the first load is pending', async () => {
      vi.mocked(api.get).mockReturnValue(new Promise(() => {}))
      wrapper = mount(CaveManagementPanel, {
        props: { open: false, patientId: 'p-1' },
        attachTo: document.body,
      })
      await wrapper.setProps({ open: true })
      await flushPromises()
      expect(pageText()).toContain('Loading CAVE entries...')
    })

    it('shows the empty state when there are no entries', async () => {
      mockServer([])
      await openPanel()
      expect(pageText()).toContain('No CAVE entries recorded.')
    })

    it('shows the error when loading fails', async () => {
      vi.mocked(api.get).mockRejectedValue(new Error('EHRBase unavailable'))
      await openPanel()
      expect(pageText()).toContain('EHRBase unavailable')
      expect(pageText()).not.toContain('No CAVE entries recorded.')
    })
  })

  describe('entries list', () => {
    it('shows substance, criticality, status, category and reaction type', async () => {
      mockServer([
        entry('1', {
          substance: 'Penicillin',
          criticality: 'high',
          status: 'active',
          category: 'medication',
          reaction_type: 'allergy',
        }),
      ])
      await openPanel()
      const text = pageText()
      expect(text).toContain('Penicillin')
      expect(text).toContain('High')
      expect(text).toContain('Active')
      expect(text).toContain('Medication')
      expect(text).toContain('Allergy')
    })

    it('shows reactions, descriptions and comments only when present', async () => {
      mockServer([
        entry('1', {
          reactions: [
            {
              manifestation: 'Urticaria',
              severity: 'severe',
              certainty: 'confirmed',
              onset_date: null,
              description: 'Widespread',
            },
          ],
          comment: 'Avoid all beta-lactams',
        }),
        entry('2', { substance: 'Plain' }),
      ])
      await openPanel()
      const text = pageText()
      expect(text).toContain('Reactions:')
      expect(text).toContain('Urticaria')
      expect(text).toContain('(Severe, Confirmed)')
      expect(text).toContain('- Widespread')
      expect(text).toContain('Avoid all beta-lactams')
      expect(text.match(/Reactions:/g)).toHaveLength(1)
    })

    it.each([
      ['active', ['Resolve'], ['Reactivate']],
      ['inactive', ['Reactivate'], ['Resolve']],
      ['resolved', ['Reactivate'], ['Resolve']],
      ['refuted', [], ['Resolve', 'Reactivate']],
    ] as const)('status %s offers the right action', async (status, present, absent) => {
      mockServer([entry('1', { status })])
      await openPanel()
      for (const label of present) expect(buttons(label)).toHaveLength(1)
      for (const label of absent) expect(buttons(label)).toHaveLength(0)
      expect(buttons('Edit')).toHaveLength(1)
      expect(buttons('Delete')).toHaveLength(1)
    })
  })

  describe('filters', () => {
    it('reloads with the chosen status and category', async () => {
      mockServer([entry('1')])
      await openPanel()
      const [status, category] = screen().findAll('select')
      await status.setValue('resolved')
      await flushPromises()
      expect(listCalls().at(-1)![1]).toEqual({ patient_id: 'p-1', status: 'resolved' })
      await category.setValue('food')
      await flushPromises()
      expect(listCalls().at(-1)![1]).toEqual({
        patient_id: 'p-1',
        status: 'resolved',
        category: 'food',
      })
      await status.setValue('')
      await flushPromises()
      expect(listCalls().at(-1)![1]).toEqual({ patient_id: 'p-1', category: 'food' })
    })
  })

  describe('status changes', () => {
    it('resolves an entry, reloads and emits updated', async () => {
      mockServer([entry('1')])
      await openPanel()
      vi.mocked(api.patch).mockResolvedValue(entry('1', { status: 'resolved' }))
      const before = listCalls().length
      await button('Resolve').trigger('click')
      await flushPromises()
      expect(api.patch).toHaveBeenCalledWith('/api/cave/1%3A%3Ahost%3A%3A1?patient_id=p-1', {
        status: 'resolved',
      })
      expect(listCalls().length).toBe(before + 1)
      expect(wrapper!.emitted('updated')).toHaveLength(1)
    })

    it('reactivates a resolved entry', async () => {
      mockServer([entry('1', { status: 'resolved' })])
      await openPanel()
      vi.mocked(api.patch).mockResolvedValue(entry('1'))
      await button('Reactivate').trigger('click')
      await flushPromises()
      expect(api.patch).toHaveBeenCalledWith(expect.any(String), { status: 'active' })
    })

    it('does not reload or emit updated when the change fails', async () => {
      mockServer([entry('1')])
      await openPanel()
      vi.mocked(api.patch).mockRejectedValue(new Error('conflict'))
      const before = listCalls().length
      await button('Resolve').trigger('click')
      await flushPromises()
      expect(listCalls().length).toBe(before)
      expect(wrapper!.emitted('updated')).toBeUndefined()
    })
  })

  describe('delete', () => {
    it('asks for confirmation, deletes, reloads and emits updated', async () => {
      mockServer([entry('1', { substance: 'Latex' })])
      await openPanel()
      vi.mocked(api.delete).mockResolvedValue(undefined)
      await button('Delete').trigger('click')
      await flushPromises()
      expect(confirmSpy).toHaveBeenCalledWith('Delete CAVE entry for "Latex"?')
      expect(api.delete).toHaveBeenCalledWith('/api/cave/1%3A%3Ahost%3A%3A1?patient_id=p-1')
      expect(wrapper!.emitted('updated')).toHaveLength(1)
    })

    it('does nothing when the user cancels the confirmation', async () => {
      mockServer([entry('1')])
      await openPanel()
      confirmSpy.mockReturnValue(false)
      await button('Delete').trigger('click')
      await flushPromises()
      expect(api.delete).not.toHaveBeenCalled()
      expect(wrapper!.emitted('updated')).toBeUndefined()
    })

    it('does not emit updated when the delete fails', async () => {
      mockServer([entry('1')])
      await openPanel()
      vi.mocked(api.delete).mockRejectedValue(new Error('forbidden'))
      await button('Delete').trigger('click')
      await flushPromises()
      expect(wrapper!.emitted('updated')).toBeUndefined()
    })

    // Both error blocks render when an action fails while entries exist: the first sits in the
    // same v-else-if chain as the list, so the entries disappear and the message appears twice.
    // Documents current behaviour.
    it('currently hides the entries and shows the error twice when an action fails', async () => {
      mockServer([entry('1', { substance: 'Latex' })])
      await openPanel()
      vi.mocked(api.delete).mockRejectedValue(new Error('forbidden'))
      await button('Delete').trigger('click')
      await flushPromises()
      expect(pageText().match(/forbidden/g)).toHaveLength(2)
      expect(pageText()).not.toContain('Latex')
    })
  })

  describe('"No Known Allergies"', () => {
    it('offers to record NKA when none is declared', async () => {
      mockServer([], summary({ has_nka_declaration: false }))
      await openPanel()
      expect(button('Record "No Known Allergies"')).toBeDefined()
      expect(pageText()).not.toContain('is currently recorded for this patient')
    })

    it('records NKA, refreshes and emits updated', async () => {
      mockServer([])
      await openPanel()
      vi.mocked(api.post).mockResolvedValue(undefined)
      await button('Record "No Known Allergies"').trigger('click')
      await flushPromises()
      expect(confirmSpy).not.toHaveBeenCalled()
      expect(api.post).toHaveBeenCalledWith('/api/cave/nka', { patient_id: 'p-1' })
      expect(wrapper!.emitted('updated')).toHaveLength(1)
    })

    it('warns before recording NKA when active entries exist', async () => {
      mockServer([entry('1', { status: 'active' })])
      await openPanel()
      confirmSpy.mockReturnValue(false)
      await button('Record "No Known Allergies"').trigger('click')
      await flushPromises()
      expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('active allergy entries'))
      expect(api.post).not.toHaveBeenCalled()
    })

    it('does not warn when only inactive entries exist', async () => {
      mockServer([entry('1', { status: 'resolved' })])
      await openPanel()
      vi.mocked(api.post).mockResolvedValue(undefined)
      await button('Record "No Known Allergies"').trigger('click')
      await flushPromises()
      expect(confirmSpy).not.toHaveBeenCalled()
      expect(api.post).toHaveBeenCalled()
    })

    it('shows the NKA banner with a Remove button instead of the record button', async () => {
      mockServer([], summary({ has_nka_declaration: true }))
      await openPanel()
      expect(pageText()).toContain('is currently recorded for this patient')
      expect(button('Record "No Known Allergies"')).toBeUndefined()
      expect(button('Remove')).toBeDefined()
    })

    it('removes NKA after confirmation, refreshes and emits updated', async () => {
      mockServer([], summary({ has_nka_declaration: true }))
      await openPanel()
      vi.mocked(api.delete).mockResolvedValue(undefined)
      await button('Remove').trigger('click')
      await flushPromises()
      expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('Remove "No Known Allergies"'))
      expect(api.delete).toHaveBeenCalledWith('/api/cave/nka?patient_id=p-1')
      expect(wrapper!.emitted('updated')).toHaveLength(1)
    })

    it('keeps NKA when the removal is not confirmed', async () => {
      mockServer([], summary({ has_nka_declaration: true }))
      await openPanel()
      confirmSpy.mockReturnValue(false)
      await button('Remove').trigger('click')
      await flushPromises()
      expect(api.delete).not.toHaveBeenCalled()
    })
  })

  describe('entry dialog', () => {
    const entryDialog = () => wrapper!.findComponent(CaveEntryDialog)

    it('"Add Entry" opens the create dialog', async () => {
      mockServer([entry('1')])
      await openPanel()
      expect(entryDialog().props('open')).toBe(false)
      await button('Add Entry').trigger('click')
      expect(entryDialog().props('open')).toBe(true)
      expect(entryDialog().props('editEntry')).toBeNull()
      expect(pageText()).toContain('Add Allergy / Adverse Reaction')
    })

    it('"Edit" opens the dialog for that entry', async () => {
      const target = entry('2', { substance: 'Peanuts' })
      mockServer([entry('1'), target])
      await openPanel()
      await buttons('Edit')[1].trigger('click')
      expect(entryDialog().props('open')).toBe(true)
      expect(entryDialog().props('editEntry')).toMatchObject({ id: '2' })
      expect(pageText()).toContain('Edit CAVE Entry')
    })

    it('passes the patient id through', async () => {
      mockServer([])
      await openPanel()
      expect(entryDialog().props('patientId')).toBe('p-1')
    })

    it('reloads and emits updated when the dialog reports a save', async () => {
      mockServer([])
      await openPanel()
      const before = listCalls().length
      await entryDialog().vm.$emit('saved')
      await flushPromises()
      expect(listCalls().length).toBe(before + 1)
      expect(wrapper!.emitted('updated')).toHaveLength(1)
    })
  })

  it('the Close button emits update:open=false', async () => {
    mockServer([])
    await openPanel()
    await button('Close').trigger('click')
    expect(wrapper!.emitted('update:open')).toEqual([[false]])
  })
})
