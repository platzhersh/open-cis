import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const loadOidc = async () => {
  vi.resetModules()
  return import('./oidc')
}

describe('oidc config', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('defaults to the local Dex issuer and client id', async () => {
    vi.stubEnv('VITE_OIDC_ISSUER', '')
    vi.stubEnv('VITE_OIDC_CLIENT_ID', '')
    const oidc = await loadOidc()
    expect(oidc.OIDC_ISSUER).toBe('http://localhost:5556/dex')
    expect(oidc.OIDC_CLIENT_ID).toBe('open-cis-web')
    expect(oidc.OIDC_AUTH_ENDPOINT).toBe('http://localhost:5556/dex/auth')
    expect(oidc.OIDC_TOKEN_ENDPOINT).toBe('http://localhost:5556/dex/token')
  })

  it('reads the issuer and client id from the environment', async () => {
    vi.stubEnv('VITE_OIDC_ISSUER', 'https://id.example.com/realm')
    vi.stubEnv('VITE_OIDC_CLIENT_ID', 'my-client')
    const oidc = await loadOidc()
    expect(oidc.OIDC_ISSUER).toBe('https://id.example.com/realm')
    expect(oidc.OIDC_CLIENT_ID).toBe('my-client')
    expect(oidc.OIDC_AUTH_ENDPOINT).toBe('https://id.example.com/realm/auth')
  })

  it('strips trailing slashes from the issuer', async () => {
    vi.stubEnv('VITE_OIDC_ISSUER', 'https://id.example.com/dex///')
    const oidc = await loadOidc()
    expect(oidc.OIDC_ISSUER).toBe('https://id.example.com/dex')
    expect(oidc.OIDC_TOKEN_ENDPOINT).toBe('https://id.example.com/dex/token')
  })

  it('builds the redirect URI from the current origin', async () => {
    const oidc = await loadOidc()
    expect(oidc.OIDC_REDIRECT_URI).toBe(`${window.location.origin}/auth/callback`)
  })
})

describe('generateState', () => {
  it('returns 64 lowercase hex characters (32 bytes)', async () => {
    const { generateState } = await loadOidc()
    expect(generateState()).toMatch(/^[0-9a-f]{64}$/)
  })

  it('pads single-digit bytes with a leading zero', async () => {
    const { generateState } = await loadOidc()
    const spy = vi.spyOn(crypto, 'getRandomValues').mockImplementation(((arr: Uint8Array) => {
      arr.fill(1)
      return arr
    }) as typeof crypto.getRandomValues)
    expect(generateState()).toBe('01'.repeat(32))
    spy.mockRestore()
  })

  it('differs between calls', async () => {
    const { generateState } = await loadOidc()
    expect(generateState()).not.toBe(generateState())
  })
})

describe('exchangeCodeForToken', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

  it('posts the code and verifier to the API token proxy and returns the access token', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.example.com/')
    vi.stubEnv('VITE_OIDC_CLIENT_ID', 'my-client')
    const { exchangeCodeForToken, OIDC_REDIRECT_URI } = await loadOidc()
    fetchMock.mockResolvedValue(ok({ access_token: 'tok-1', token_type: 'Bearer' }))

    await expect(exchangeCodeForToken('code-1', 'verifier-1')).resolves.toBe('tok-1')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.example.com/api/auth/token')
    expect(init.method).toBe('POST')
    expect(init.headers['Content-Type']).toBe('application/x-www-form-urlencoded')
    expect(Object.fromEntries(new URLSearchParams(init.body))).toEqual({
      grant_type: 'authorization_code',
      code: 'code-1',
      redirect_uri: OIDC_REDIRECT_URI,
      client_id: 'my-client',
      code_verifier: 'verifier-1',
    })
  })

  it('uses a relative URL when no API URL is configured', async () => {
    vi.stubEnv('VITE_API_URL', '')
    const { exchangeCodeForToken } = await loadOidc()
    fetchMock.mockResolvedValue(ok({ access_token: 't', token_type: 'Bearer' }))
    await exchangeCodeForToken('c', 'v')
    expect(fetchMock.mock.calls[0][0]).toBe('/api/auth/token')
  })

  it('throws with the status and body when the exchange fails', async () => {
    const { exchangeCodeForToken } = await loadOidc()
    fetchMock.mockResolvedValue(new Response('invalid_grant', { status: 400 }))
    await expect(exchangeCodeForToken('c', 'v')).rejects.toThrow('Token exchange failed: 400 invalid_grant')
  })

  it('throws when the response has no access token', async () => {
    const { exchangeCodeForToken } = await loadOidc()
    fetchMock.mockResolvedValue(ok({ token_type: 'Bearer' }))
    await expect(exchangeCodeForToken('c', 'v')).rejects.toThrow('Token response missing access_token')
  })

  it('propagates network errors', async () => {
    const { exchangeCodeForToken } = await loadOidc()
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(exchangeCodeForToken('c', 'v')).rejects.toThrow('Failed to fetch')
  })
})
