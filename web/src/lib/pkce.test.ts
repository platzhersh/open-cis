import { describe, expect, it } from 'vitest'
import { generateCodeChallenge, generateCodeVerifier } from './pkce'

const BASE64URL = /^[A-Za-z0-9_-]+$/

describe('pkce', () => {
  it('generates a URL-safe verifier of 43 characters (32 bytes)', () => {
    const verifier = generateCodeVerifier()
    expect(verifier).toMatch(BASE64URL)
    expect(verifier).toHaveLength(43)
  })

  it('generates a different verifier each time', () => {
    expect(generateCodeVerifier()).not.toBe(generateCodeVerifier())
  })

  it('derives the RFC 7636 S256 challenge (test vector from Appendix B)', async () => {
    const challenge = await generateCodeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')
    expect(challenge).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  })
})
