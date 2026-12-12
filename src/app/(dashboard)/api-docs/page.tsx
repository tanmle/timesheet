import { redirect } from 'next/navigation'
import { getAuthUser } from '@/utils/getAuthUser'

export const dynamic = 'force-dynamic'

const SCALAR_HTML = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>MyDay API Docs</title>
    <style>
      body { margin: 0; background: #020617; }
    </style>
  </head>
  <body>
    <script
      id="api-reference"
      data-url="/api/openapi.json"
      data-configuration='{"theme":"kepler","darkMode":true}'
    ></script>
    <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
  </body>
</html>`

export default async function ApiDocsPage() {
  const profile = await getAuthUser()
  if (!profile) return null
  if (profile.role !== 'admin') {
    redirect('/')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', paddingBottom: '5rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 700 }}>
            API Reference
          </h1>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.85rem', color: 'var(--on-surface-variant)' }}>
            Interactive OpenAPI 3.1 docs (admin-only)
          </p>
        </div>
        <a
          href="/api/openapi.json"
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-secondary"
          style={{ textDecoration: 'none', fontSize: '0.82rem' }}
        >
          Open openapi.json ↗
        </a>
      </div>

      <iframe
        title="MyDay API Reference"
        srcDoc={SCALAR_HTML}
        style={{
          width: '100%',
          height: 'calc(100vh - 180px)',
          minHeight: '620px',
          border: '1px solid rgba(51, 65, 85, 0.7)',
          borderRadius: '16px',
          background: '#020617',
        }}
      />
    </div>
  )
}
