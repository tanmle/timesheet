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

export function resolveIssuerDomain(issuer: string): string | null {
  const raw = issuer.trim().toLowerCase()
  if (!raw) return null
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(raw)) return raw
  for (const [key, domain] of Object.entries(ISSUER_DOMAINS)) {
    if (key.length <= 2) {
      if (raw === key) return domain
      continue
    }
    const wordRe = new RegExp(`(^|[^a-z0-9])${key}([^a-z0-9]|$)`)
    if (raw === key || wordRe.test(raw)) return domain
  }
  return null
}

export function hashColor(name: string): string {
  const colors = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6']
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash)
  return colors[Math.abs(hash) % colors.length]
}

export function formatTotpCode(code: string): string {
  if (code.length === 6) return `${code.slice(0, 3)} ${code.slice(3)}`
  if (code.length === 8) return `${code.slice(0, 4)} ${code.slice(4)}`
  return code
}
