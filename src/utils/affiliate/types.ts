import type { AffiliateMode, AffiliatePlatform } from './converter'

export interface PublicAffiliateConfig {
  platform: AffiliatePlatform
  mode: AffiliateMode
  affiliate_id: string | null
  custom_template: string | null
  default_sub_id: string | null
  sub_id_presets: string[]
  api_app_id: string | null
  has_api_secret: boolean
  use_short_link: boolean
}

export interface ConvertedAffiliateItem {
  id: string
  platform: AffiliatePlatform
  original_url: string
  clean_url: string
  affiliate_url: string
  sub_id: string | null
  short_code?: string | null
  short_url?: string | null
  click_count?: number
  product_title: string | null
  product_image: string | null
  warning?: string
  created_at: string
}
