import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiRequestError } from './api'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('api client', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    localStorage.clear()
    // Already on /login so a 401 does not trigger a navigation
    window.history.pushState({}, '', '/login')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('builds the query string from params', async () => {
    fetchMock.mockResolvedValue(jsonResponse([]))
    await api.get('/api/patients', { limit: 10, q: 'a b' })
    const url = fetchMock.mock.calls[0][0] as string
    expect(url).toMatch(/\/api\/patients\?limit=10&q=a\+b$/)
  })

  it('sends the bearer token when one is stored', async () => {
    localStorage.setItem('oidc_token', 'abc')
    fetchMock.mockResolvedValue(jsonResponse({}))
    await api.get('/api/x')
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer abc')
  })

  it('omits the Authorization header without a token', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}))
    await api.get('/api/x')
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined()
  })

  it('serialises the body for POST and PATCH', async () => {
    fetchMock.mockImplementation(async () => jsonResponse({}))
    await api.post('/api/x', { a: 1 })
    await api.patch('/api/x', { b: 2 })
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST', body: '{"a":1}' })
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'PATCH', body: '{"b":2}' })
  })

  it('returns undefined for 204 No Content', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
    await expect(api.delete('/api/x')).resolves.toBeUndefined()
  })

  it('clears the token and throws on 401', async () => {
    localStorage.setItem('oidc_token', 'abc')
    fetchMock.mockResolvedValue(jsonResponse({}, 401))
    await expect(api.get('/api/x')).rejects.toMatchObject({ status: 401, message: 'Unauthorized' })
    expect(localStorage.getItem('oidc_token')).toBeNull()
  })

  it('parses structured error bodies into ApiRequestError', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: 'not_found', message: 'No such patient', details: { id: '1' } }, 404),
    )
    const err = await api.get('/api/x').catch((e) => e)
    expect(err).toBeInstanceOf(ApiRequestError)
    expect(err).toMatchObject({
      status: 404,
      code: 'not_found',
      message: 'No such patient',
      details: { id: '1' },
    })
  })

  it('falls back to FastAPI "detail" messages', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ detail: 'Bad thing' }, 400))
    await expect(api.get('/api/x')).rejects.toMatchObject({
      status: 400,
      code: 'internal_error',
      message: 'Bad thing',
    })
  })

  it('uses a generic message when the error body is not JSON', async () => {
    fetchMock.mockResolvedValue(new Response('boom', { status: 502 }))
    await expect(api.get('/api/x')).rejects.toMatchObject({
      status: 502,
      message: 'Request failed (HTTP 502)',
    })
  })
})
