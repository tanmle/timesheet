import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createAdminClient } from '@/utils/supabase/admin'
import ScreenshotViewerClient from './ScreenshotViewerClient'
import styles from './ScreenshotViewer.module.css'

interface PageProps {
  params: Promise<{ code: string }>
}

async function getScreenshotByCode(code: string) {
  const supabase = createAdminClient()
  const { data } = await supabase
    .from('project_screenshots')
    .select(
      'id, project_name, project_slug, file_name, mime_type, width, height, size_bytes, note, created_at, expires_at, annotations_json, base_storage_path, base_image_base64'
    )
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
      images: [{ url: `/c/${code}/raw` }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      images: [`/c/${code}/raw`],
    },
  }
}

export default async function ScreenshotSharePage({ params }: PageProps) {
  const { code } = await params
  const shot = await getScreenshotByCode(code)
  if (!shot) notFound()

  if (shot.expires_at && new Date(shot.expires_at).getTime() < Date.now()) {
    return (
      <main className={styles.emptyState}>
        <div className={styles.emptyCard}>
          <h1 style={{ fontSize: 18, fontWeight: 600, marginBottom: 8 }}>Link has expired</h1>
          <p style={{ fontSize: 14, color: '#94a3b8' }}>
            This screenshot link is no longer available.
          </p>
        </div>
      </main>
    )
  }

  const hasBaseImage = Boolean(shot.base_storage_path || shot.base_image_base64)
  const initialAnnotations = Array.isArray(shot.annotations_json) ? shot.annotations_json : []

  return (
    <ScreenshotViewerClient
      code={code}
      projectName={shot.project_name}
      fileName={shot.file_name}
      mimeType={shot.mime_type || 'image/webp'}
      width={shot.width}
      height={shot.height}
      sizeBytes={shot.size_bytes}
      note={shot.note}
      createdAt={shot.created_at}
      hasBaseImage={hasBaseImage}
      initialAnnotations={initialAnnotations}
    />
  )
}
