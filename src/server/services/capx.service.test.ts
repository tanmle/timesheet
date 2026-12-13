import { describe, expect, it } from 'vitest'
import {
  buildScreenshotUrls,
  generateShortCode,
  resolvePublicOrigin,
} from './capx.service'

describe('capx.service', () => {
  it('generates URL-safe base62 short codes of requested length', () => {
    const code = generateShortCode(7)
    expect(code).toMatch(/^[0-9A-Za-z]{7}$/)
  })

  it('builds share_url and raw_url cleanly', () => {
    const urls = buildScreenshotUrls('AbC123x', 'https://www.myday.io.vn/')
    expect(urls).toEqual({
      short_code: 'AbC123x',
      share_url: 'https://www.myday.io.vn/c/AbC123x',
      raw_url: 'https://www.myday.io.vn/c/AbC123x/raw',
    })
  })

  it('resolves localhost origin for local dev requests', () => {
    const req = new Request('http://localhost:3000/api/capx/screenshots')
    expect(resolvePublicOrigin(req)).toBe('http://localhost:3000')
  })
})
