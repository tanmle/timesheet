const ISSUER_DOMAINS: Record<string, string> = {
  github: 'github.com',
  gitlab: 'gitlab.com',
  bitbucket: 'bitbucket.org',
  google: 'google.com',
  gmail: 'mail.google.com',
  aws: 'aws.amazon.com',
  amazon: 'amazon.com',
  vercel: 'vercel.com',
  cloudflare: 'cloudflare.com',
  supabase: 'supabase.com',
  stripe: 'stripe.com',
  paypal: 'paypal.com',
  binance: 'binance.com',
  coinbase: 'coinbase.com',
  kraken: 'kraken.com',
  okx: 'okx.com',
  bybit: 'bybit.com',
  apple: 'apple.com',
  icloud: 'icloud.com',
  microsoft: 'microsoft.com',
  azure: 'azure.microsoft.com',
  office: 'office.com',
  facebook: 'facebook.com',
  meta: 'meta.com',
  instagram: 'instagram.com',
  discord: 'discord.com',
  slack: 'slack.com',
  notion: 'notion.so',
  linear: 'linear.app',
  figma: 'figma.com',
  digitalocean: 'digitalocean.com',
  hetzner: 'hetzner.com',
  linode: 'linode.com',
  vultr: 'vultr.com',
  namecheap: 'namecheap.com',
  godaddy: 'godaddy.com',
  tailscale: 'tailscale.com',
  '1password': '1password.com',
  bitwarden: 'bitwarden.com',
  npm: 'npmjs.com',
  docker: 'docker.com',
  openai: 'openai.com',
  anthropic: 'anthropic.com',
  claude: 'claude.ai',
  x: 'x.com',
  twitter: 'x.com',
  reddit: 'reddit.com',
  linkedin: 'linkedin.com',
  steam: 'steampowered.com',
  twitch: 'twitch.tv',
  dropbox: 'dropbox.com',
  zoom: 'zoom.us',
  atlassian: 'atlassian.com',
  jira: 'atlassian.com',
  trello: 'trello.com',
  shopify: 'shopify.com',
  proton: 'proton.me',
  protonmail: 'proton.me',
  zoho: 'zoho.com',
  telegram: 'telegram.org',
  sentry: 'sentry.io',
  netlify: 'netlify.com',
  heroku: 'heroku.com',
  render: 'render.com',
  railway: 'railway.app',
}

/** Resolve a probable domain name from an OTP issuer string. */
export function resolveIssuerDomain(issuer: string): string | null {
  const raw = issuer.trim().toLowerCase()
  if (!raw) return null

  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(raw)) {
    return raw
  }

  for (const [key, domain] of Object.entries(ISSUER_DOMAINS)) {
    if (key.length <= 2) {
      if (raw === key) return domain
      continue
    }
    const wordRe = new RegExp(`(^|[^a-z0-9])${key}([^a-z0-9]|$)`)
    if (raw === key || wordRe.test(raw)) {
      return domain
    }
  }

  return null
}

/** Return a CDN-cached logo URL for an issuer, or null if none can be inferred. */
export function getIssuerLogoUrl(issuer: string): string | null {
  const domain = resolveIssuerDomain(issuer)
  if (!domain) return null
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`
}
