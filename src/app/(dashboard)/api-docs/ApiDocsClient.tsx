'use client'

import { useMemo, useState } from 'react'
import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import type { getOpenApiSpec } from '@/utils/openapiSpec'

type OpenApiSpec = ReturnType<typeof getOpenApiSpec>
type ViewMode = 'reference' | 'spec'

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

function ExternalLinkIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  )
}

function DownloadIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" x2="12" y1="15" y2="3" />
    </svg>
  )
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  )
}

export default function ApiDocsClient({ spec }: { spec: OpenApiSpec }) {
  const [viewMode, setViewMode] = useState<ViewMode>('reference')
  const [copied, setCopied] = useState(false)

  const formattedJson = useMemo(() => JSON.stringify(spec, null, 2), [spec])
  const pathCount = Object.keys(spec.paths).length

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(formattedJson)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      {/* Header & Controls (40px md row, >=8px gap) */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-bold tracking-tight text-white">API Reference</h1>
          <p className="text-sm text-white/60">
            Interactive OpenAPI {spec.openapi} docs · v{spec.info.version} (admin-only)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <GlassTabs<ViewMode>
            aria-label="API documentation view"
            size="md"
            value={viewMode}
            onValueChange={setViewMode}
            options={[
              { value: 'reference', label: 'Interactive Docs' },
              { value: 'spec', label: 'OpenAPI JSON' },
            ]}
          />

          <GlassButton asChild material="clear" size="md" icon={<ExternalLinkIcon />}>
            <a href="/api/openapi.json" target="_blank" rel="noopener noreferrer">
              Open JSON
            </a>
          </GlassButton>

          <GlassButton
            asChild
            material="tinted"
            size="md"
            className="bg-blue-600 !text-white"
            icon={<DownloadIcon />}
          >
            <a href="/api/openapi.json" download="openapi.json">
              Download
            </a>
          </GlassButton>
        </div>
      </header>

      {/* Spec Summary Strip */}
      <section
        aria-label="API overview"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          {spec.tags.map((tag) => (
            <span
              key={tag.name}
              title={tag.description}
              className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-xs font-medium text-white/80"
            >
              {tag.name}
            </span>
          ))}
        </div>

        <div className="flex items-center gap-4 text-xs text-white/60">
          <span>
            <strong className="font-semibold text-white">{pathCount}</strong> endpoints
          </span>
          <span aria-hidden className="text-white/20">
            ·
          </span>
          <span>BearerAuth</span>
        </div>
      </section>

      {/* Main Viewer Panel */}
      {viewMode === 'reference' ? (
        <section
          aria-label="Interactive API Reference"
          className="overflow-hidden rounded-2xl border border-white/10 bg-[#020617]"
        >
          <iframe
            title="MyDay API Reference"
            srcDoc={SCALAR_HTML}
            className="h-[calc(100vh-220px)] min-h-[620px] w-full border-0 bg-[#020617]"
          />
        </section>
      ) : (
        <section
          aria-label="OpenAPI JSON Specification"
          className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs text-white/60">
              /api/openapi.json · {pathCount} paths
            </span>
            <GlassButton
              material="clear"
              size="md"
              onClick={handleCopy}
              icon={copied ? <CheckIcon /> : <CopyIcon />}
            >
              {copied ? 'Copied' : 'Copy JSON'}
            </GlassButton>
          </div>

          <pre className="max-h-[calc(100vh-290px)] min-h-[520px] overflow-auto rounded-xl border border-white/10 bg-black/40 p-4 font-mono text-xs leading-relaxed text-slate-200">
            <code>{formattedJson}</code>
          </pre>
        </section>
      )}
    </div>
  )
}
