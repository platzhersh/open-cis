import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import type { HealthChecksSection, OidcSection, TerminologySection } from '@/types'
import SystemHealthDiagram from './SystemHealthDiagram.vue'

type Item = { status: 'ok' | 'error'; data: { status: string } | null }
const item = (status: 'ok' | 'error', data: string | null): Item => ({
  status,
  data: data ? { status: data } : null,
})

const health = (overrides: Record<string, Item> = {}): HealthChecksSection =>
  ({
    status: 'ok',
    data: {
      api: item('ok', 'online'),
      database: item('ok', 'online'),
      ehrbase: item('ok', 'online'),
      ...overrides,
    },
    error: null,
  }) as unknown as HealthChecksSection

const terminology = (
  status: TerminologySection['status'] = 'ok',
  url: string | null = 'https://tx.fhir.ch/r4',
  response_ms: number | null = 42,
): TerminologySection => ({
  status,
  data: url ? { url, response_ms } : null,
  error: null,
})

const oidc = (
  status: OidcSection['status'] = 'ok',
  issuer: string | null = 'http://localhost:5556/dex',
  response_ms: number | null = 12,
): OidcSection => ({
  status,
  data: issuer
    ? {
        issuer,
        client_id: 'c',
        discovery_url: '',
        jwks_uri: null,
        jwks_cached: true,
        response_ms,
      }
    : null,
  error: null,
})

const mountDiagram = (
  props: Partial<{ healthChecks: HealthChecksSection; terminology: TerminologySection; oidc: OidcSection }> = {},
) =>
  mount(SystemHealthDiagram, {
    props: {
      healthChecks: health(),
      terminology: terminology(),
      oidc: oidc(),
      ...props,
    },
  })

const desktop = (w: ReturnType<typeof mountDiagram>) => w.get('.hidden.md\\:block')
const mobile = (w: ReturnType<typeof mountDiagram>) => w.get('.md\\:hidden')

describe('SystemHealthDiagram', () => {
  it('capitalises the reported status of each backend component', () => {
    const text = desktop(mountDiagram()).text()
    expect(text).toContain('Online')
    expect(text).not.toContain('Unavailable')
  })

  it('shows "Unavailable" and a red dot when a component has no data', () => {
    const wrapper = mountDiagram({ healthChecks: health({ ehrbase: item('error', null) }) })
    const text = desktop(wrapper).text()
    expect(text).toContain('Unavailable')
    const ehrbaseCard = desktop(wrapper)
      .findAll('div.rounded-md')
      .find((d) => d.text().includes('EHRBase') && !d.text().includes('EHRBase DB'))!
    expect(ehrbaseCard.get('span').classes()).toContain('bg-red-500')
  })

  it('derives the EHRBase DB status from the EHRBase check', () => {
    const wrapper = mountDiagram({ healthChecks: health({ ehrbase: item('error', null) }) })
    const dbCard = desktop(wrapper)
      .findAll('div.rounded-md')
      .find((d) => d.text().includes('EHRBase DB'))!
    expect(dbCard.text()).toContain('Unavailable')
    expect(dbCard.get('span').classes()).toContain('bg-red-500')
  })

  describe.each([
    ['ok', 'Online', 'bg-green-500'],
    ['partial', 'Degraded', 'bg-yellow-500'],
    ['error', 'Offline', 'bg-red-500'],
  ] as const)('terminology status %s', (status, label, dot) => {
    it(`shows ${label} with a ${dot} dot`, () => {
      const card = desktop(mountDiagram({ terminology: terminology(status) }))
        .findAll('div.rounded-md')
        .find((d) => d.text().includes('Terminology'))!
      expect(card.text()).toContain(label)
      expect(card.get('span').classes()).toContain(dot)
    })
  })

  describe.each([
    ['ok', 'Available', 'bg-green-500'],
    ['partial', 'Degraded', 'bg-yellow-500'],
    ['error', 'Unavailable', 'bg-red-500'],
  ] as const)('oidc status %s', (status, label, dot) => {
    it(`shows ${label} with a ${dot} dot`, () => {
      const card = desktop(mountDiagram({ oidc: oidc(status) }))
        .findAll('div.rounded-md')
        .find((d) => d.text().includes('OIDC Provider'))!
      expect(card.text()).toContain(label)
      expect(card.get('span').classes()).toContain(dot)
    })
  })

  describe('terminology hostname', () => {
    it.each([
      ['https://tx.fhir.ch/r4', 'tx.fhir.ch (Swiss)'],
      ['http://localhost:8081/fhir', 'Self-hosted'],
      ['http://127.0.0.1/fhir', 'Self-hosted'],
      ['https://snowstorm.internal/fhir', 'Self-hosted'],
      ['https://terminology.example.org/r4', 'terminology.example.org'],
      ['not a url', 'not a url'],
    ])('%s -> %s', (url, expected) => {
      expect(desktop(mountDiagram({ terminology: terminology('ok', url) })).text()).toContain(expected)
    })

    it('says "Not configured" without data', () => {
      expect(desktop(mountDiagram({ terminology: terminology('error', null) })).text()).toContain(
        'Not configured',
      )
    })

    it('shows the response time only when present', () => {
      expect(desktop(mountDiagram()).text()).toContain('42ms')
      expect(desktop(mountDiagram({ terminology: terminology('ok', 'https://tx.fhir.ch', null) })).text()).not.toContain('42ms')
    })
  })

  describe('oidc hostname', () => {
    it.each([
      ['http://localhost:5556/dex', 'localhost (Dex)'],
      ['http://127.0.0.1:5556/dex', '127.0.0.1 (Dex)'],
      ['https://auth.example.com/realms/x', 'auth.example.com'],
      ['garbage', 'garbage'],
    ])('%s -> %s', (issuer, expected) => {
      expect(desktop(mountDiagram({ oidc: oidc('ok', issuer) })).text()).toContain(expected)
    })

    it('says "Not configured" without data', () => {
      expect(desktop(mountDiagram({ oidc: oidc('error', null) })).text()).toContain('Not configured')
    })

    it('shows the response time only when present', () => {
      expect(desktop(mountDiagram()).text()).toContain('12ms')
      expect(desktop(mountDiagram({ oidc: oidc('ok', 'http://localhost/x', null) })).text()).not.toContain('12ms')
    })
  })

  describe('mobile list', () => {
    it('renders all seven components', () => {
      const names = mobile(mountDiagram()).findAll('p.font-medium').map((p) => p.text())
      expect(names).toEqual([
        'Frontend',
        'API',
        'App Database',
        'EHRBase',
        'EHRBase DB',
        'OIDC Provider',
        'Terminology',
      ])
    })

    it('marks a failing component red', () => {
      const wrapper = mountDiagram({ healthChecks: health({ api: item('error', null) }) })
      const api = mobile(wrapper).findAll('div.rounded-md')[1]
      expect(api.get('span').classes()).toContain('bg-red-500')
      expect(api.text()).toContain('Unavailable')
    })

    // Documents current behaviour: the mobile list collapses "partial" into red, while the
    // desktop diagram shows it as yellow.
    it('currently shows a partial OIDC / terminology status as red', () => {
      const wrapper = mountDiagram({ oidc: oidc('partial'), terminology: terminology('partial') })
      const cards = mobile(wrapper).findAll('div.rounded-md')
      expect(cards[5].get('span').classes()).toContain('bg-red-500')
      expect(cards[6].get('span').classes()).toContain('bg-red-500')
    })
  })
})
