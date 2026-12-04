/* global __APP_VERSION__ */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { api } from '@/lib/api'
import type { SystemInfo } from '@/types'
import SystemInfoPage from './SystemInfoPage.vue'

vi.mock('@/lib/api', () => ({ api: { get: vi.fn() } }))

const ok = <T,>(data: T) => ({ status: 'ok' as const, data, error: null })

function info(over: Partial<SystemInfo> = {}): SystemInfo {
  const item = { status: 'ok' as const, data: { status: 'ok' }, error: null }
  return {
    healthChecks: ok({ api: item, database: item, ehrbase: item, terminology: item, oidc: item }),
    version: ok({ api: '1.2.3', ehrbase: '2.0.0', oehrpy: '0.9.0' }),
    templates: ok([]),
    dbCounts: ok({ patients: 12, encounters: 34, audit_logs: 56 }),
    terminology: ok({ url: 'https://tx.fhir.ch', response_ms: 42 }),
    oidc: ok({
      issuer: 'http://localhost:5556/dex',
      client_id: 'open-cis-web',
      discovery_url: 'http://localhost:5556/dex/.well-known/openid-configuration',
      jwks_uri: 'http://localhost:5556/dex/keys',
      jwks_cached: true,
      response_ms: 7,
    }),
    ...over,
  }
}

let wrapper: VueWrapper | undefined
async function mountPage() {
  wrapper = mount(SystemInfoPage, {
    global: { stubs: { SystemHealthDiagram: true, TemplateList: true } },
  })
  await flushPromises()
  return wrapper
}
const refresh = () => wrapper!.findAll('button').find((b) => b.text().includes('Refresh'))!
const checkbox = () => wrapper!.get('input[type="checkbox"]')

describe('SystemInfoPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    setActivePinia(createPinia())
    vi.mocked(api.get).mockReset()
    vi.mocked(api.get).mockResolvedValue(info())
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    vi.useRealTimers()
  })

  it('fetches system info on mount', async () => {
    await mountPage()
    expect(api.get).toHaveBeenCalledWith('/api/system')
  })

  it('shows the loading state before the first response', async () => {
    vi.mocked(api.get).mockReturnValue(new Promise(() => {}))
    await mountPage()
    expect(wrapper!.text()).toContain('Loading system info...')
  })

  it('shows the error when the first fetch fails', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('API unreachable'))
    await mountPage()
    expect(wrapper!.text()).toContain('API unreachable')
    expect(wrapper!.text()).not.toContain('Versions')
  })

  it('renders versions including the frontend version', async () => {
    await mountPage()
    const text = wrapper!.text()
    expect(text).toContain('1.2.3')
    expect(text).toContain('2.0.0')
    expect(text).toContain('0.9.0')
    expect(text).toContain(__APP_VERSION__)
  })

  it('shows N/A for versions that could not be determined', async () => {
    vi.mocked(api.get).mockResolvedValue(info({ version: ok({ api: '1.2.3', ehrbase: null, oehrpy: null }) }))
    await mountPage()
    expect(wrapper!.text().match(/N\/A/g)).toHaveLength(2)
  })

  it('shows the section error when versions are unavailable', async () => {
    vi.mocked(api.get).mockResolvedValue(
      info({ version: { status: 'error', data: null, error: { code: 'x', message: 'EHRBase down' } } }),
    )
    await mountPage()
    expect(wrapper!.text()).toContain('EHRBase down')
  })

  it('falls back to a generic message when versions fail without a message', async () => {
    vi.mocked(api.get).mockResolvedValue(info({ version: { status: 'error', data: null, error: null } }))
    await mountPage()
    expect(wrapper!.text()).toContain('Could not determine versions')
  })

  it('renders data statistics', async () => {
    await mountPage()
    const text = wrapper!.text()
    expect(text).toContain('Data Statistics')
    expect(text).toMatch(/Patients\s*12/)
    expect(text).toMatch(/Encounters\s*34/)
    expect(text).toMatch(/Audit Logs\s*56/)
  })

  it('shows a fallback when database counts are unavailable', async () => {
    vi.mocked(api.get).mockResolvedValue(info({ dbCounts: { status: 'error', data: null, error: null } }))
    await mountPage()
    expect(wrapper!.text()).toContain('Database unavailable')
  })

  it('renders terminology and OIDC details', async () => {
    await mountPage()
    const text = wrapper!.text()
    expect(text).toContain('https://tx.fhir.ch')
    expect(text).toContain('42ms')
    expect(text).toContain('open-cis-web')
    expect(text).toContain('http://localhost:5556/dex/keys')
    expect(text).toContain('Cached')
    expect(text).toContain('7ms')
  })

  it('shows "Not cached" and hides optional OIDC rows when absent', async () => {
    const base = info()
    vi.mocked(api.get).mockResolvedValue(
      info({
        oidc: ok({ ...base.oidc.data!, jwks_uri: null, jwks_cached: false, response_ms: null }),
        terminology: ok({ url: 'https://tx.fhir.ch', response_ms: null }),
      }),
    )
    await mountPage()
    const text = wrapper!.text()
    expect(text).toContain('Not cached')
    expect(text).not.toMatch(/JWKS(?! Cache)/)
    expect(text).not.toContain('Discovery')
    expect(text).not.toContain('Response')
  })

  it('shows the OIDC section error message', async () => {
    const base = info()
    vi.mocked(api.get).mockResolvedValue(
      info({
        oidc: { status: 'partial', data: base.oidc.data, error: { code: 'jwks', message: 'JWKS fetch failed' } },
      }),
    )
    await mountPage()
    expect(wrapper!.text()).toContain('JWKS fetch failed')
  })

  it('passes the matching sections to the diagram and template list', async () => {
    const data = info({
      templates: ok([{ template_id: 't1', concept: 'c', archetype_id: 'a', web_template_cached: true }]),
    })
    vi.mocked(api.get).mockResolvedValue(data)
    await mountPage()
    const diagram = wrapper!.findComponent({ name: 'SystemHealthDiagram' })
    expect(diagram.props('healthChecks')).toEqual(data.healthChecks)
    expect(diagram.props('terminology')).toEqual(data.terminology)
    expect(diagram.props('oidc')).toEqual(data.oidc)
    expect(wrapper!.findComponent({ name: 'TemplateList' }).props('section')).toEqual(data.templates)
  })

  it('refetches when Refresh is clicked', async () => {
    await mountPage()
    await refresh().trigger('click')
    await flushPromises()
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('disables Refresh while loading', async () => {
    vi.mocked(api.get).mockReturnValue(new Promise(() => {}))
    await mountPage()
    expect(refresh().attributes('disabled')).toBeDefined()
  })

  it('keeps showing existing data when a refresh fails', async () => {
    await mountPage()
    vi.mocked(api.get).mockRejectedValue(new Error('blip'))
    await refresh().trigger('click')
    await flushPromises()
    expect(wrapper!.text()).toContain('1.2.3')
    expect(wrapper!.text()).not.toContain('blip')
  })

  describe('auto-refresh', () => {
    it('is off by default', async () => {
      await mountPage()
      expect((checkbox().element as unknown as { checked: boolean }).checked).toBe(false)
      await vi.advanceTimersByTimeAsync(90_000)
      expect(api.get).toHaveBeenCalledTimes(1)
    })

    it('refetches every 30 seconds once enabled', async () => {
      await mountPage()
      await checkbox().trigger('change')
      await vi.advanceTimersByTimeAsync(29_000)
      expect(api.get).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1_000)
      expect(api.get).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(30_000)
      expect(api.get).toHaveBeenCalledTimes(3)
    })

    it('stops when disabled again', async () => {
      await mountPage()
      await checkbox().trigger('change')
      await vi.advanceTimersByTimeAsync(30_000)
      await checkbox().trigger('change')
      await vi.advanceTimersByTimeAsync(120_000)
      expect(api.get).toHaveBeenCalledTimes(2)
    })

    it('stops when the page is unmounted', async () => {
      await mountPage()
      await checkbox().trigger('change')
      wrapper!.unmount()
      wrapper = undefined
      await vi.advanceTimersByTimeAsync(120_000)
      expect(api.get).toHaveBeenCalledTimes(1)
    })
  })
})
