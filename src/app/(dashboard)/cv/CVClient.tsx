'use client'

import React, { useState, useEffect, useRef } from 'react'
import { toast } from 'sonner'
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassTabs,
} from '@/components/liquid-glass'
import {
  createConfirm,
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import {
  GlassDropdownMenu,
  GlassDropdownMenuContent,
  GlassDropdownMenuItem,
  GlassDropdownMenuSeparator,
  GlassDropdownMenuTrigger,
} from '@/components/liquid-glass/glass-dropdown-menu'
import { CVData, CVRecord } from './types'
import { TAN_LE_SAMPLE_CV } from './sampleData'
import CVEditor from './CVEditor'
import CVPreview from './CVPreview'
import { saveCV, deleteCV } from './actions'
import { downloadCVPdf } from '@/utils/generateCVPdf'
import {
  DownloadIcon,
  EllipsisIcon,
  PrinterIcon,
  SaveIcon,
  TrashIcon,
} from './icons'

interface CVClientProps {
  initialCVs: CVRecord[]
}

const LOCAL_STORAGE_KEY = 'antigravity_cv_records_cache'

export default function CVClient({ initialCVs }: CVClientProps) {
  const [cvList, setCvList] = useState<CVRecord[]>(initialCVs)
  const [activeId, setActiveId] = useState<string | null>(
    initialCVs.length > 0 ? initialCVs[0].id : null
  )
  const [cvTitle, setCvTitle] = useState<string>(
    initialCVs.length > 0 ? initialCVs[0].title : 'Tan Le - Senior QA'
  )
  const [cvData, setCvData] = useState<CVData>(
    initialCVs.length > 0 ? initialCVs[0].data : TAN_LE_SAMPLE_CV
  )
  const [viewMode, setViewMode] = useState<'split' | 'edit' | 'preview'>('split')
  const [isSaving, setIsSaving] = useState(false)
  const [isExportingPdf, setIsExportingPdf] = useState(false)
  const [isDirty, setIsDirty] = useState(false)
  const [focusExpId, setFocusExpId] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [discardConfirm] = useState(() => createConfirm())
  const [deleteConfirm] = useState(() => createConfirm())
  const [cvPendingDelete, setCvPendingDelete] = useState<{ id: string; title: string } | null>(
    null
  )

  const updateTitle = (val: string) => {
    setCvTitle(val)
    setIsDirty(true)
  }

  const updateData = (next: CVData) => {
    setCvData(next)
    setIsDirty(true)
  }

  // Sync with localStorage on client
  useEffect(() => {
    try {
      if (initialCVs.length === 0) {
        const cached = localStorage.getItem(LOCAL_STORAGE_KEY)
        if (cached) {
          const parsed: CVRecord[] = JSON.parse(cached)
          if (parsed && parsed.length > 0) {
            setCvList(parsed)
            setActiveId(parsed[0].id)
            setCvTitle(parsed[0].title)
            setCvData(parsed[0].data)
          }
        }
      }
    } catch (e) {
      console.error('Failed to load CV cache from localStorage', e)
    }
  }, [initialCVs])

  const confirmDiscardIfDirty = async () => {
    if (!isDirty) return true
    return await discardConfirm()
  }

  const applySelectCV = (record: CVRecord) => {
    setActiveId(record.id)
    setCvTitle(record.title)
    setCvData(record.data)
    setIsDirty(false)
    toast.success(`Loaded "${record.title}"`)
  }

  const handleSelectCV = async (record: CVRecord) => {
    if (record.id === activeId) return
    if (!(await confirmDiscardIfDirty())) return
    applySelectCV(record)
  }

  const handleDuplicateCV = (record?: CVRecord, e?: React.MouseEvent) => {
    e?.stopPropagation()
    const sourceTitle = record ? record.title : cvTitle
    const sourceData = record ? record.data : cvData
    setActiveId(null)
    setCvTitle(`${sourceTitle} (Copy)`)
    setCvData(JSON.parse(JSON.stringify(sourceData)))
    setIsDirty(true)
    toast.info('Duplicated CV — click Save CV to store the new copy')
  }

  const applyNewCV = () => {
    setActiveId(null)
    setCvTitle('New Resume')
    setCvData({
      fullName: '',
      jobTitle: '',
      contact: { email: '', phone: '', address: '' },
      objective: '',
      experiences: [],
      educations: [],
      skills: { primary: [], secondary: [] },
      certifications: [],
    })
    setIsDirty(false)
    setViewMode('edit')
    toast.info('Created a new blank CV')
  }

  const handleNewCV = async () => {
    if (!(await confirmDiscardIfDirty())) return
    applyNewCV()
  }

  const handleLoadSample = async () => {
    if (!(await confirmDiscardIfDirty())) return
    setActiveId(null)
    setCvTitle('Tan Le - Senior QA (Full Template)')
    setCvData(TAN_LE_SAMPLE_CV)
    setIsDirty(true)
    toast.success('Loaded full Tan Le template (16 experiences from 2012 to Present)')
  }

  const handleSave = async () => {
    if (!cvTitle.trim()) {
      toast.error('Please enter a CV name')
      return
    }

    setIsSaving(true)
    try {
      const res = await saveCV(cvTitle, cvData, activeId || undefined)
      const recordId = res.id || activeId || 'local-' + Date.now()

      const newRecord: CVRecord = {
        id: recordId,
        title: cvTitle,
        data: cvData,
        updated_at: new Date().toISOString(),
      }

      const updatedList = [
        newRecord,
        ...cvList.filter((c) => c.id !== recordId && c.id !== activeId),
      ]
      setCvList(updatedList)
      setActiveId(recordId)

      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updatedList))
      } catch (err) {
        console.warn('Storage quota', err)
      }

      setIsDirty(false)
      if (res.success) {
        toast.success('CV saved to database successfully!')
      } else {
        toast.info('Saved to local storage. (Run the migration to sync with Supabase!)')
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to save CV')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (id: string, title: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setCvPendingDelete({ id, title })
    const confirmed = await deleteConfirm()
    if (!confirmed) return

    try {
      await deleteCV(id)
      const updatedList = cvList.filter((c) => c.id !== id)
      setCvList(updatedList)
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updatedList))
      } catch {
        // ignore storage quota errors
      }

      if (activeId === id) {
        if (updatedList.length > 0) {
          applySelectCV(updatedList[0])
        } else {
          applyNewCV()
        }
      }
      toast.success(`Deleted "${title}"`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete')
    }
  }

  // Ctrl+S / Cmd+S shortcut to save
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (!isSaving) handleSave()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const handlePrint = () => {
    window.print()
  }

  const handleDownloadPDF = async () => {
    try {
      setIsExportingPdf(true)
      await downloadCVPdf(cvData, cvTitle)
      toast.success('CV PDF downloaded successfully!')
    } catch (err: unknown) {
      console.error('PDF generation error:', err)
      toast.error(err instanceof Error ? err.message : 'Failed to export PDF')
    } finally {
      setIsExportingPdf(false)
    }
  }

  const handleExportJSON = () => {
    const jsonStr = JSON.stringify({ title: cvTitle, data: cvData }, null, 2)
    const blob = new Blob([jsonStr], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${cvTitle.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_cv.json`
    a.click()
    URL.revokeObjectURL(url)
    toast.success('Exported CV to JSON file')
  }

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string
        const parsed = JSON.parse(content)
        if (parsed.data && parsed.title) {
          setCvTitle(parsed.title)
          setCvData(parsed.data)
          setActiveId(null)
          setIsDirty(true)
          toast.success(`Imported "${parsed.title}" successfully!`)
        } else if (parsed.fullName) {
          setCvData(parsed)
          setActiveId(null)
          setIsDirty(true)
          toast.success('Imported CV data successfully!')
        } else {
          toast.error('Invalid CV JSON format')
        }
      } catch {
        toast.error('Failed to parse JSON file')
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-4 px-4 pb-10 sm:px-6">
      {/* Top Header - Always hidden when printing */}
      <header className="no-print flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              CV Builder &amp; Manager
            </h1>
            {isDirty && (
              <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300">
                Unsaved changes
              </span>
            )}
          </div>
          <p className="text-xs text-white/60 sm:text-sm">
            Create, customize, and export professional CVs.
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <GlassButton
            size="md"
            material="tinted"
            className="bg-indigo-600 !text-white"
            icon={<SaveIcon />}
            iconPosition="start"
            onClick={handleSave}
            disabled={isSaving}
            title="Save CV (Ctrl+S)"
          >
            {isSaving ? 'Saving…' : 'Save CV'}
          </GlassButton>

          <GlassDropdownMenu>
            <GlassButtonGroup
              size="md"
              material="clear"
              aria-label="Export and CV actions"
            >
              <GlassButtonGroupItem
                onClick={handleDownloadPDF}
                disabled={isExportingPdf}
                title="Download PDF file"
              >
                <DownloadIcon />
                <span>{isExportingPdf ? 'Exporting…' : 'Download PDF'}</span>
              </GlassButtonGroupItem>
              <GlassButtonGroupItem onClick={handlePrint} title="Print CV">
                <PrinterIcon />
                <span>Print</span>
              </GlassButtonGroupItem>
              <GlassButtonGroupSeparator />
              <GlassDropdownMenuTrigger asChild>
                <GlassButtonGroupItem aria-label="More CV actions">
                  <EllipsisIcon />
                </GlassButtonGroupItem>
              </GlassDropdownMenuTrigger>
            </GlassButtonGroup>

            <GlassDropdownMenuContent>
              <GlassDropdownMenuItem onSelect={handleNewCV}>
                New Blank CV
              </GlassDropdownMenuItem>
              <GlassDropdownMenuItem onSelect={() => handleDuplicateCV()}>
                Duplicate Current
              </GlassDropdownMenuItem>
              <GlassDropdownMenuItem onSelect={handleLoadSample}>
                Load Sample Template
              </GlassDropdownMenuItem>
              <GlassDropdownMenuSeparator />
              <GlassDropdownMenuItem onSelect={handleExportJSON}>
                Export JSON
              </GlassDropdownMenuItem>
              <GlassDropdownMenuItem onSelect={() => fileInputRef.current?.click()}>
                Import JSON
              </GlassDropdownMenuItem>
            </GlassDropdownMenuContent>
          </GlassDropdownMenu>

          <input
            type="file"
            ref={fileInputRef}
            className="hidden"
            accept=".json"
            onChange={handleImportJSON}
          />
        </div>
      </header>

      {/* Saved CVs Bar */}
      {cvList.length > 0 && (
        <section className="no-print rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold tracking-tight">
              Your Saved CVs ({cvList.length})
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {cvList.map((item) => {
              const isActive = activeId === item.id
              return (
                <div
                  key={item.id}
                  onClick={() => handleSelectCV(item)}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 transition-colors cursor-pointer ${
                    isActive
                      ? 'border-indigo-400/70 bg-indigo-500/15'
                      : 'border-white/10 bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="truncate text-sm font-semibold">{item.title}</div>
                    <div className="truncate text-xs text-white/55">
                      {item.data?.fullName || 'Untitled'} • {item.data?.jobTitle || 'No title'}
                    </div>
                  </div>

                  <div
                    className="mt-3 flex items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <GlassButton
                      size="sm"
                      material="clear"
                      onClick={() => handleSelectCV(item)}
                    >
                      Edit
                    </GlassButton>
                    <GlassButton
                      size="sm"
                      material="clear"
                      onClick={(e) => handleDuplicateCV(item, e)}
                    >
                      Duplicate
                    </GlassButton>
                    <GlassButton
                      size="sm"
                      material="clear"
                      className="ml-auto w-8 !px-0 text-rose-400"
                      aria-label={`Delete ${item.title}`}
                      icon={<TrashIcon />}
                      onClick={(e) => handleDelete(item.id, item.title, e)}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* View Mode Tabs */}
      <div className="no-print flex items-center justify-between">
        <GlassTabs<'split' | 'edit' | 'preview'>
          aria-label="View mode"
          size="md"
          value={viewMode}
          onValueChange={setViewMode}
          options={[
            { value: 'split', label: 'Side-by-Side' },
            { value: 'edit', label: 'Edit Only' },
            { value: 'preview', label: 'Preview Only' },
          ]}
        />
      </div>

      {/* Main Content Area */}
      {viewMode === 'split' && (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(440px,1fr)_minmax(500px,1.15fr)] gap-4 items-start">
          <div className="no-print min-w-0">
            <CVEditor
              cvTitle={cvTitle}
              setCvTitle={updateTitle}
              data={cvData}
              onChange={updateData}
              focusExpId={focusExpId}
              onFocusHandled={() => setFocusExpId(null)}
            />
          </div>
          <div className="min-w-0">
            <CVPreview
              data={cvData}
              onSelectExperience={(id) => setFocusExpId(id)}
            />
          </div>
        </div>
      )}

      {viewMode === 'edit' && (
        <>
          <div className="no-print mx-auto max-w-4xl">
            <CVEditor
              cvTitle={cvTitle}
              setCvTitle={updateTitle}
              data={cvData}
              onChange={updateData}
              focusExpId={focusExpId}
              onFocusHandled={() => setFocusExpId(null)}
            />
          </div>
          {/* Always have printable CV in DOM for window.print() even in Edit mode */}
          <div className="hidden print:block">
            <CVPreview data={cvData} showToolbar={false} />
          </div>
        </>
      )}

      {viewMode === 'preview' && (
        <div className="mx-auto max-w-5xl">
          <CVPreview
            data={cvData}
            onSelectExperience={(id) => {
              setViewMode('split')
              setFocusExpId(id)
            }}
          />
        </div>
      )}

      {/* Unsaved Changes Confirmation */}
      <GlassDialog alert controller={discardConfirm.controller}>
        <GlassDialogContent>
          <GlassDialogTitle>Discard unsaved changes?</GlassDialogTitle>
          <GlassDialogDescription>
            Your current edits have not been saved and will be lost.
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose>Cancel</GlassDialogClose>
            <GlassDialogClose variant="destructive" value="confirm">
              Discard Changes
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Delete CV Confirmation */}
      <GlassDialog alert controller={deleteConfirm.controller}>
        <GlassDialogContent>
          <GlassDialogTitle>
            Delete “{cvPendingDelete?.title ?? 'CV'}”?
          </GlassDialogTitle>
          <GlassDialogDescription>
            This CV will be permanently removed from your saved list.
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose>Cancel</GlassDialogClose>
            <GlassDialogClose variant="solid" value="confirm">
              Delete CV
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  )
}
