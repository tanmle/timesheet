import { describe, expect, it } from 'vitest'
import {
  applyAffiliateTemplate,
  buildAffiliateUrl,
  cleanEcommerceUrl,
  detectAffiliatePlatform,
  extractUrlsFromText,
} from './converter'

describe('affiliate converter', () => {
  it('detects Shopee and Lazada URLs including shorteners', () => {
    expect(detectAffiliatePlatform('https://shopee.vn/product-i.123.456')).toBe(
      'shopee'
    )
    expect(detectAffiliatePlatform('https://s.shopee.vn/abc123')).toBe('shopee')
    expect(detectAffiliatePlatform('https://vn.shp.ee/xyz')).toBe('shopee')
    expect(detectAffiliatePlatform('https://www.lazada.vn/products/p.html')).toBe(
      'lazada'
    )
    expect(detectAffiliatePlatform('https://s.lazada.vn/s.1234')).toBe('lazada')
    expect(detectAffiliatePlatform('https://example.com/item')).toBeNull()
  })

  it('extracts multiple URLs from bulk text cleanly', () => {
    const text =
      'Deal hot https://s.shopee.vn/abc123, va lazada https://s.lazada.vn/s.xyz!'
    expect(extractUrlsFromText(text)).toEqual([
      'https://s.shopee.vn/abc123',
      'https://s.lazada.vn/s.xyz',
    ])
  })

  it('strips tracking parameters and shortens Shopee product slugs', () => {
    expect(
      cleanEcommerceUrl(
        'https://shopee.vn/Ao-thun-i.123.456?sp_atk=abc&xptdk=def&utm_source=old',
        'shopee'
      )
    ).toBe('https://shopee.vn/product/123/456')

    expect(
      cleanEcommerceUrl(
        'https://www.lazada.vn/products/abc-i999.html?spm=a2o4n&exlaz=123&utm_campaign=old',
        'lazada'
      )
    ).toBe('https://www.lazada.vn/products/abc-i999.html?spm=a2o4n')
  })

  it('builds Shopee direct an_redir affiliate links', async () => {
    const res = await buildAffiliateUrl({
      cleanUrl: 'https://shopee.vn/Ao-thun-i.123.456',
      platform: 'shopee',
      subId: 'threads',
      config: {
        platform: 'shopee',
        mode: 'direct',
        affiliate_id: '17399999999',
        custom_template: null,
        default_sub_id: 'myday',
        sub_id_presets: ['threads'],
        api_app_id: null,
        api_secret: null,
      },
    })

    expect(res.warning).toBeUndefined()
    expect(res.affiliateUrl).toContain('https://s.shopee.vn/an_redir?')
    expect(res.affiliateUrl).toContain('affiliate_id=17399999999')
    expect(res.affiliateUrl).toContain('sub_id=threads')
    expect(res.affiliateUrl).toContain(
      encodeURIComponent('https://shopee.vn/Ao-thun-i.123.456')
    )
  })

  it('builds Lazada / Accesstrade / Ecomobi links from custom templates', () => {
    const tpl =
      'https://go.isclix.com/deep_link/12345?url={{encoded_url}}&utm_source={{sub_id}}'
    expect(
      applyAffiliateTemplate(
        tpl,
        'https://www.lazada.vn/products/abc.html',
        'facebook'
      )
    ).toBe(
      'https://go.isclix.com/deep_link/12345?url=https%3A%2F%2Fwww.lazada.vn%2Fproducts%2Fabc.html&utm_source=facebook'
    )
  })
})
