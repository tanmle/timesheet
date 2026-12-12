import { afterEach, describe, expect, it } from 'vitest'
import { verifyBearerSecret } from './apiAuth'

describe('verifyBearerSecret', () => {
  const origEnv = { ...process.env }

  afterEach(() => {
    process.env = { ...origEnv }
  })

  it('fails closed with 500 when no secret env var is configured', () => {
    delete process.env.TEST_SECRET_A
    delete process.env.TEST_SECRET_B

    const req = new Request('https://www.myday.io.vn/api/test', {
      headers: { authorization: 'Bearer anything' },
    })
    const res = verifyBearerSecret(req, ['TEST_SECRET_A', 'TEST_SECRET_B'])
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.response.status).toBe(500)
  })

  it('returns 401 when token is missing or wrong', () => {
    process.env.TEST_SECRET_A = 'super-secret'

    const missing = verifyBearerSecret(
      new Request('https://www.myday.io.vn/api/test'),
      ['TEST_SECRET_A']
    )
    expect(missing.ok).toBe(false)
    if (!missing.ok) expect(missing.response.status).toBe(401)

    const wrong = verifyBearerSecret(
      new Request('https://www.myday.io.vn/api/test', {
        headers: { authorization: 'Bearer wrong' },
      }),
      ['TEST_SECRET_A']
    )
    expect(wrong.ok).toBe(false)
    if (!wrong.ok) expect(wrong.response.status).toBe(401)
  })

  it('succeeds when token matches fallback env key', () => {
    delete process.env.TEST_SECRET_A
    process.env.TEST_SECRET_B = 'fallback-secret'

    const ok = verifyBearerSecret(
      new Request('https://www.myday.io.vn/api/test', {
        headers: { authorization: 'bearer fallback-secret' },
      }),
      ['TEST_SECRET_A', 'TEST_SECRET_B']
    )
    expect(ok).toEqual({ ok: true })
  })
})
