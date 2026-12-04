import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import type { TemplateInfo, TemplatesSection } from '@/types'
import TemplateList from './TemplateList.vue'

const tpl = (id: string, cached: boolean): TemplateInfo => ({
  template_id: id,
  concept: `Concept ${id}`,
  archetype_id: `openEHR-EHR-COMPOSITION.${id}.v1`,
  web_template_cached: cached,
})

const section = (overrides: Partial<TemplatesSection> = {}): TemplatesSection => ({
  status: 'ok',
  data: [],
  error: null,
  ...overrides,
})

const mountList = (s: TemplatesSection) => mount(TemplateList, { props: { section: s } })

describe('TemplateList', () => {
  it('shows the API error message when the section failed', () => {
    const wrapper = mountList(
      section({ status: 'error', data: null, error: { code: 'x', message: 'EHRBase is down' } as never }),
    )
    expect(wrapper.text()).toContain('EHRBase is down')
    expect(wrapper.find('table').exists()).toBe(false)
  })

  it('falls back to a generic message when the error has no message', () => {
    const wrapper = mountList(section({ status: 'error', data: null, error: null }))
    expect(wrapper.text()).toContain('Could not fetch templates')
  })

  it.each([
    ['null data', null],
    ['an empty list', []],
  ])('shows the empty state for %s', (_name, data) => {
    const wrapper = mountList(section({ data }))
    expect(wrapper.text()).toContain('No templates registered')
    expect(wrapper.find('table').exists()).toBe(false)
  })

  it('renders one table row and one mobile card per template', () => {
    const wrapper = mountList(section({ data: [tpl('a', true), tpl('b', false)] }))
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
    expect(wrapper.findAll('.md\\:hidden > div')).toHaveLength(2)
    expect(wrapper.find('tbody').text()).toContain('Concept a')
    expect(wrapper.find('tbody').text()).toContain('openEHR-EHR-COMPOSITION.b.v1')
  })

  it('labels each template as Cached or Not cached', () => {
    const wrapper = mountList(section({ data: [tpl('a', true), tpl('b', false)] }))
    const rows = wrapper.findAll('tbody tr')
    expect(rows[0].text()).toContain('Cached')
    expect(rows[0].text()).not.toContain('Not cached')
    expect(rows[1].text()).toContain('Not cached')
  })
})
