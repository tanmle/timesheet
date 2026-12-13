import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createAdminClient } from '@/utils/supabase/admin'

interface PageProps {
  params: Promise<{ code: string }>
}

async function getScreenshotByCode(code: string) {
  const supabase = createAdminClient()
  const { data } = await supabase
    .from('project_screenshots')
    .select('id, project_name, project_slug, file_name, width, height, note, created_at, expires_at')
    .eq('short_code', code)
    .single()
  return data
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params
  const shot = await getScreenshotByCode(code)
  if (!shot) return { title: 'Screenshot Not Found | CapX' }

  const title = shot.note
    ? `${shot.note} — ${shot.project_name} | CapX`
    : `${shot.project_name} Screenshot | CapX`

  return {
    title,
    openGraph: {
      title,
      images: [{ url: `/s/${code}/raw` }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      images: [`/s/${code}/raw`],
    },
  }
}

export default async function ScreenshotSharePage({ params }: PageProps) {
  const { code } = await params
  const shot = await getScreenshotByCode(code)
  if (!shot) notFound()

  if (shot.expires_at && new Date(shot.expires_at).getTime() < Date.now()) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-2">
          <h1 className="text-xl font-semibold">Link has expired</h1>
          <p className="text-sm text-slate-400">
            This screenshot link is no longer available.
          </p>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6 gap-4">
      <header className="w-full max-w-5xl flex items-center justify-between gap-4 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-3">
          <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-blue-500/20 text-blue-300 border border-blue-500/30">
            {shot.project_name}
          </span>
          {shot.width && shot.height ? (
            <span className="text-xs text-slate-400">
              {shot.width} × {shot.height}
            </span>
          ) : null}
          {shot.note ? (
            <span className="text-sm text-slate-200">{shot.note}</span>
          ) : null}
        </div>
        <a
          href={`/s/${code}/raw`}
          download={shot.file_name}
          className="px-3 py-1.5 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 transition"
        >
          Download
        </a>
      </header>

      <div className="max-w-5xl w-full flex justify-center bg-slate-900/60 border border-slate-800 rounded-xl p-4 overflow-auto">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/s/${code}/raw`}
          alt={shot.note ?? shot.file_name}
          className="max-w-full max-h-[82vh] rounded-lg shadow-2xl object-contain"
        />
      </div>
    </main>
  )
}
