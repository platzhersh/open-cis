import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { api } from '@/lib/api'
import type { CaveEntry } from '@/types/cave'
import CaveEntryDialog from './CaveEntryDialog.vue'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const entry = (overrides: Partial<CaveEntry> = {}): CaveEntry => ({
  id: 'abc::host::1',
  ehr_id: 'ehr-1',
  patient_id: 'p-1',
  substance: 'Penicillin',
  category: 'medication',
  reaction_type: 'allergy',
  criticality: 'high',
  status: 'active',
  onset_date: '2024-05-06T00:00:00Z',
  recorded_date: '2026-01-01T00:00:00Z',
  last_updated: '2026-01-01T00:00:00Z',
  comment: 'Rash within minutes',
  reactions: [
    {
      manifestation: 'Urticaria',
      severity: 'severe',
      certainty: 'confirmed',
      onset_date: null,
      description: 'Widespread',
    },
  ],
  composition_uid: 'abc::host::1',
  template_id: 't',
  archetype_ids: [],
  ...overrides,
})

let wrapper: VueWrapper | undefined

// radix-vue teleports dialog content to <body>, so query the document rather than the wrapper
const screen = () => new DOMWrapper(document.body)
const pageText = () => document.body.textContent ?? ''
const field = (id: string) => screen().get(`#${id}`)
const valueOf = (id: string) => (field(id).element as unknown as { value: string }).value
const button = (label: string) => screen().findAll('button').find((b) => b.text().includes(label))!
const radio = (value: string) => screen().get(`input[type="radio"][value="${value}"]`)
const isChecked = (value: string) => (radio(value).element as unknown as { checked: boolean }).checked
const submitBtn = () => screen().get('button[type="submit"]')
const isDisabled = () => submitBtn().attributes('disabled') !== undefined
/** Icon-only buttons (no text) — the per-reaction trash buttons. */
const trashButtons = () => screen().findAll('button').filter((b) => b.text() === '')

/** Mount closed, then open — the form only (re)initialises when `open` flips to true. */
async function openDialog(editEntry?: CaveEntry | null) {
  wrapper = mount(CaveEntryDialog, {
    props: { open: false, patientId: 'p-1', editEntry },
    attachTo: document.body,
  })
  await wrapper.setProps({ open: true })
  await flushPromises()
  return wrapper
}

describe('CaveEntryDialog', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(api.post).mockReset()
    vi.mocked(api.patch).mockReset()
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    document.body.innerHTML = ''
  })

  it('renders nothing while closed', () => {
    wrapper = mount(CaveEntryDialog, {
      props: { open: false, patientId: 'p-1' },
      attachTo: document.body,
    })
    expect(screen().find('form').exists()).toBe(false)
  })

  describe('create mode', () => {
    it('shows the create title and defaults', async () => {
      await openDialog()
      expect(pageText()).toContain('Add Allergy / Adverse Reaction')
      expect(button('Save Entry')).toBeDefined()
      expect(valueOf('substance')).toBe('')
      expect(isChecked('medication')).toBe(true)
      expect(isChecked('allergy')).toBe(true)
      expect(isChecked('indeterminate')).toBe(true)
    })

    it('disables save until a substance is entered', async () => {
      await openDialog()
      expect(isDisabled()).toBe(true)
      await field('substance').setValue('   ')
      expect(isDisabled()).toBe(true)
      await field('substance').setValue('Latex')
      expect(isDisabled()).toBe(false)
    })

    it('posts the trimmed substance with the chosen options', async () => {
      await openDialog()
      vi.mocked(api.post).mockResolvedValue(entry())
      await field('substance').setValue('  Peanuts  ')
      await radio('food').setValue(true)
      await radio('intolerance').setValue(true)
      await radio('high').setValue(true)
      await field('onset-date').setValue('2020-02-03')
      await field('comment').setValue('Hives')
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(api.post).toHaveBeenCalledWith('/api/cave', {
        patient_id: 'p-1',
        substance: 'Peanuts',
        category: 'food',
        reaction_type: 'intolerance',
        criticality: 'high',
        onset_date: '2020-02-03',
        comment: 'Hives',
        reactions: [],
      })
    })

    it('sends null for an empty onset date and comment', async () => {
      await openDialog()
      vi.mocked(api.post).mockResolvedValue(entry())
      await field('substance').setValue('Latex')
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(api.post).toHaveBeenCalledWith(
        '/api/cave',
        expect.objectContaining({ onset_date: null, comment: null }),
      )
    })

    it('emits saved and closes on success', async () => {
      await openDialog()
      vi.mocked(api.post).mockResolvedValue(entry())
      await field('substance').setValue('Latex')
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(wrapper!.emitted('saved')).toHaveLength(1)
      expect(wrapper!.emitted('update:open')).toEqual([[false]])
    })

    it('shows the store error and stays open when saving fails', async () => {
      await openDialog()
      vi.mocked(api.post).mockRejectedValue(new Error('Duplicate substance'))
      await field('substance').setValue('Latex')
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(pageText()).toContain('Duplicate substance')
      expect(wrapper!.emitted('saved')).toBeUndefined()
      expect(wrapper!.emitted('update:open')).toBeUndefined()
      expect(isDisabled()).toBe(false)
    })

    it('does not post when the form is invalid', async () => {
      await openDialog()
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(api.post).not.toHaveBeenCalled()
    })
  })

  describe('reaction events', () => {
    it('adds a reaction with defaults and removes it again', async () => {
      await openDialog()
      expect(pageText()).not.toContain('Reaction #1')
      await button('Add Reaction').trigger('click')
      expect(pageText()).toContain('Reaction #1')
      const selects = screen().findAll('select')
      expect((selects[0].element as unknown as { value: string }).value).toBe('moderate')
      expect((selects[1].element as unknown as { value: string }).value).toBe('suspected')
      await trashButtons()[0].trigger('click')
      expect(pageText()).not.toContain('Reaction #1')
    })

    it('numbers multiple reactions and removes the right one', async () => {
      await openDialog()
      await button('Add Reaction').trigger('click')
      await button('Add Reaction').trigger('click')
      await field('manifestation-0').setValue('Rash')
      await field('manifestation-1').setValue('Nausea')
      expect(pageText()).toContain('Reaction #2')
      await trashButtons()[0].trigger('click')
      expect(pageText()).not.toContain('Reaction #2')
      expect(valueOf('manifestation-0')).toBe('Nausea')
    })

    it('blocks saving while any reaction lacks a manifestation', async () => {
      await openDialog()
      await field('substance').setValue('Latex')
      await button('Add Reaction').trigger('click')
      expect(isDisabled()).toBe(true)
      await field('manifestation-0').setValue('   ')
      expect(isDisabled()).toBe(true)
      await field('manifestation-0').setValue('Anaphylaxis')
      expect(isDisabled()).toBe(false)
    })

    it('includes the reactions in the posted entry', async () => {
      await openDialog()
      vi.mocked(api.post).mockResolvedValue(entry())
      await field('substance').setValue('Latex')
      await button('Add Reaction').trigger('click')
      await field('manifestation-0').setValue('Anaphylaxis')
      const [severity, certainty] = screen().findAll('select')
      await severity.setValue('severe')
      await certainty.setValue('confirmed')
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(api.post).toHaveBeenCalledWith(
        '/api/cave',
        expect.objectContaining({
          reactions: [
            {
              manifestation: 'Anaphylaxis',
              severity: 'severe',
              certainty: 'confirmed',
              onset_date: null,
              description: null,
            },
          ],
        }),
      )
    })
  })

  describe('edit mode', () => {
    it('prefills the form from the entry and shows the edit title', async () => {
      await openDialog(entry())
      expect(pageText()).toContain('Edit CAVE Entry')
      expect(button('Save Changes')).toBeDefined()
      expect(valueOf('substance')).toBe('Penicillin')
      expect(isChecked('medication')).toBe(true)
      expect(isChecked('allergy')).toBe(true)
      expect(isChecked('high')).toBe(true)
      expect(valueOf('onset-date')).toBe('2024-05-06')
      expect(valueOf('comment')).toBe('Rash within minutes')
      expect(valueOf('manifestation-0')).toBe('Urticaria')
    })

    it('locks substance, category and reaction type but not criticality', async () => {
      await openDialog(entry())
      expect(field('substance').attributes('disabled')).toBeDefined()
      expect(radio('food').attributes('disabled')).toBeDefined()
      expect(radio('intolerance').attributes('disabled')).toBeDefined()
      expect(radio('low').attributes('disabled')).toBeUndefined()
    })

    it('handles entries without onset date, comment or reactions', async () => {
      await openDialog(entry({ onset_date: null, comment: null, reactions: [] }))
      expect(valueOf('onset-date')).toBe('')
      expect(valueOf('comment')).toBe('')
      expect(pageText()).not.toContain('Reaction #1')
    })

    it('patches the entry by encoded composition uid, keeping its status', async () => {
      await openDialog(entry({ status: 'inactive' }))
      vi.mocked(api.patch).mockResolvedValue(entry())
      await radio('low').setValue(true)
      await field('comment').setValue('')
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(api.patch).toHaveBeenCalledWith('/api/cave/abc%3A%3Ahost%3A%3A1?patient_id=p-1', {
        criticality: 'low',
        status: 'inactive',
        comment: null,
        reactions: [
          {
            manifestation: 'Urticaria',
            severity: 'severe',
            certainty: 'confirmed',
            onset_date: null,
            description: 'Widespread',
          },
        ],
      })
      expect(api.post).not.toHaveBeenCalled()
      expect(wrapper!.emitted('saved')).toHaveLength(1)
      expect(wrapper!.emitted('update:open')).toEqual([[false]])
    })

    it('does not mutate the original entry’s reactions while editing', async () => {
      const original = entry()
      await openDialog(original)
      await field('manifestation-0').setValue('Changed')
      expect(original.reactions[0].manifestation).toBe('Urticaria')
    })

    // The onset-date input is editable in edit mode, but the update payload has no onset field,
    // so a change there is silently dropped. Documents current behaviour.
    it('currently ignores a changed onset date when saving an edit', async () => {
      await openDialog(entry())
      vi.mocked(api.patch).mockResolvedValue(entry())
      expect(field('onset-date').attributes('disabled')).toBeUndefined()
      await field('onset-date').setValue('2001-01-01')
      await screen().get('form').trigger('submit')
      await flushPromises()
      const payload = vi.mocked(api.patch).mock.calls[0][1] as Record<string, unknown>
      expect(Object.keys(payload).sort()).toEqual(['comment', 'criticality', 'reactions', 'status'])
    })

    it('shows the store error and stays open when the update fails', async () => {
      await openDialog(entry())
      vi.mocked(api.patch).mockRejectedValue(new Error('Version conflict'))
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(pageText()).toContain('Version conflict')
      expect(wrapper!.emitted('saved')).toBeUndefined()
    })
  })

  describe('reopening', () => {
    it('resets to defaults when reopened in create mode', async () => {
      await openDialog()
      await field('substance').setValue('Latex')
      await button('Add Reaction').trigger('click')
      await wrapper!.setProps({ open: false })
      await flushPromises()
      await wrapper!.setProps({ open: true })
      await flushPromises()
      expect(valueOf('substance')).toBe('')
      expect(pageText()).not.toContain('Reaction #1')
    })

    it('clears a previous error when reopened', async () => {
      await openDialog()
      vi.mocked(api.post).mockRejectedValue(new Error('Duplicate substance'))
      await field('substance').setValue('Latex')
      await screen().get('form').trigger('submit')
      await flushPromises()
      expect(pageText()).toContain('Duplicate substance')
      await wrapper!.setProps({ open: false })
      await flushPromises()
      await wrapper!.setProps({ open: true })
      await flushPromises()
      expect(pageText()).not.toContain('Duplicate substance')
    })
  })

  it('Cancel emits update:open=false', async () => {
    await openDialog()
    await button('Cancel').trigger('click')
    expect(wrapper!.emitted('update:open')).toEqual([[false]])
  })
})
