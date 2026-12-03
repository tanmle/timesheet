'use client'

import React, { useState, useEffect, useRef } from 'react'
import { toast } from 'sonner'
import styles from './page.module.css'
import { CVData, CVRecord } from './types'
import { TAN_LE_SAMPLE_CV } from './sampleData'
import CVEditor from './CVEditor'
import CVPreview from './CVPreview'
import { saveCV, deleteCV } from './actions'
import { downloadCVPdf } from '@/utils/generateCVPdf'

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
  const [showMoreMenu, setShowMoreMenu] = useState(false)
  const [focusExpId, setFocusExpId] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const moreMenuRef = useRef<HTMLDivElement>(null)

  const updateTitle = (val: string) => {
    setCvTitle(val)
    setIsDirty(true)
  }

  const updateData = (next: CVData) => {
    setCvData(next)
    setIsDirty(true)
  }

  // Close More menu on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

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

  const confirmDiscardIfDirty = () => {
    if (!isDirty) return true
    return confirm('You have unsaved changes. Continue and discard them?')
  }

  const handleSelectCV = (record: CVRecord) => {
    if (record.id === activeId) return
    if (!confirmDiscardIfDirty()) return
    setActiveId(record.id)
    setCvTitle(record.title)
    setCvData(record.data)
    setIsDirty(false)
    toast.success(`Loaded "${record.title}"`)
  }

  const handleDuplicateCV = (record?: CVRecord, e?: React.MouseEvent) => {
    e?.stopPropagation()
    const sourceTitle = record ? record.title : cvTitle
    const sourceData = record ? record.data : cvData
    setActiveId(null)
    setCvTitle(`${sourceTitle} (Copy)`)
    setCvData(JSON.parse(JSON.stringify(sourceData)))
    setIsDirty(true)
    setShowMoreMenu(false)
    toast.info('Duplicated CV — click Save CV to store the new copy')
  }

  const handleNewCV = () => {
    if (!confirmDiscardIfDirty()) return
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
    setShowMoreMenu(false)
    setViewMode('edit')
    toast.info('Created a new blank CV')
  }

  const handleLoadSample = () => {
    if (!confirmDiscardIfDirty()) return
    setActiveId(null)
    setCvTitle('Tan Le - Senior QA (Full Template)')
    setCvData(TAN_LE_SAMPLE_CV)
    setIsDirty(true)
    setShowMoreMenu(false)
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

      // Update state
      const updatedList = [
        newRecord,
        ...cvList.filter((c) => c.id !== recordId && c.id !== activeId),
      ]
      setCvList(updatedList)
      setActiveId(recordId)

      // Cache to local storage
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updatedList))
      } catch (err) {
        console.warn('Storage quota', err)
      }

      setIsDirty(false)
      if (res.success) {
        toast.success('CV saved to database successfully!')
      } else {
        toast.info(
          'Saved to local storage. (Run the migration to sync with Supabase!)'
        )
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to save CV')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (id: string, title: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!confirm(`Are you sure you want to delete "${title}"?`)) return

    try {
      await deleteCV(id)
      const updatedList = cvList.filter((c) => c.id !== id)
      setCvList(updatedList)
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updatedList))
      } catch (err) {}

      if (activeId === id) {
        if (updatedList.length > 0) {
          handleSelectCV(updatedList[0])
        } else {
          handleNewCV()
        }
      }
      toast.success(`Deleted "${title}"`)
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete')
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

  // 1. Separate Print function
  const handlePrint = () => {
    window.print()
  }

  // 2. Separate PDF Export function: Tải file PDF trực tiếp về máy
  const handleDownloadPDF = async () => {
    try {
      setIsExportingPdf(true)
      await downloadCVPdf(cvData, cvTitle)
      toast.success('CV PDF downloaded successfully!')
    } catch (err: any) {
      console.error('PDF generation error:', err)
      toast.error(err?.message || 'Failed to export PDF')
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
          toast.success(`Imported "${parsed.title}" successfully!`)
        } else if (parsed.fullName) {
          setCvData(parsed)
          setActiveId(null)
          toast.success('Imported CV data successfully!')
        } else {
          toast.error('Invalid CV JSON format')
        }
      } catch (err) {
        toast.error('Failed to parse JSON file')
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  return (
    <div className={styles.container}>
      {/* Top Header - Always hidden when printing */}
      <header className={`${styles.header} ${styles.noPrint} no-print animate-fade-in-up`}>
        <div className={styles.headerTop}>
          <div>
            <h1 className={styles.title}>CV Builder &amp; Manager</h1>
            <p className={styles.subtitle}>
              Create, customize, and export professional CVs using the Tan Le template.
            </p>
          </div>

          <div className={`${styles.headerActions} no-print`}>
            {isDirty && <span className={styles.unsavedBadge}>Unsaved changes</span>}

            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSave}
              disabled={isSaving}
              title="Save CV (Ctrl+S)"
            >
              {isSaving ? 'Saving...' : '💾 Save CV'}
            </button>

            <button
              type="button"
              className="btn btn-primary"
              onClick={handleDownloadPDF}
              disabled={isExportingPdf}
              style={{
                background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
                color: '#fff',
              }}
              title="Download PDF file"
            >
              {isExportingPdf ? 'Exporting...' : '📥 Download PDF'}
            </button>

            <button
              type="button"
              className="btn btn-primary"
              onClick={handlePrint}
              style={{
                background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                color: '#fff',
              }}
              title="Print CV"
            >
              🖨️ Print
            </button>

            <div className={styles.moreMenuWrap} ref={moreMenuRef}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setShowMoreMenu((v) => !v)}
                aria-expanded={showMoreMenu}
                title="More actions"
              >
                ⋯ More
              </button>
              {showMoreMenu && (
                <div className={styles.moreMenu}>
                  <button type="button" className={styles.moreMenuItem} onClick={handleNewCV}>
                    + Blank CV
                  </button>
                  <button
                    type="button"
                    className={styles.moreMenuItem}
                    onClick={() => handleDuplicateCV()}
                  >
                    ⧉ Duplicate Current
                  </button>
                  <button type="button" className={styles.moreMenuItem} onClick={handleLoadSample}>
                    📄 Load Sample
                  </button>
                  <button
                    type="button"
                    className={styles.moreMenuItem}
                    onClick={() => {
                      setShowMoreMenu(false)
                      handleExportJSON()
                    }}
                  >
                    ⬇ Export JSON
                  </button>
                  <button
                    type="button"
                    className={styles.moreMenuItem}
                    onClick={() => {
                      setShowMoreMenu(false)
                      fileInputRef.current?.click()
                    }}
                  >
                    ⬆ Import JSON
                  </button>
                </div>
              )}
            </div>

            <input
              type="file"
              ref={fileInputRef}
              style={{ display: 'none' }}
              accept=".json"
              onChange={handleImportJSON}
            />
          </div>
        </div>
      </header>

      {/* Saved CVs Bar (if any saved) */}
      {cvList.length > 0 && (
        <section className={`${styles.cvListSection} ${styles.noPrint} no-print`}>
          <div className={styles.cardHeader}>
            <h3 className={styles.cardTitle}>Your Saved CVs ({cvList.length})</h3>
          </div>
          <div className={styles.cvGrid}>
            {cvList.map((item) => (
              <div
                key={item.id}
                className={`${styles.cvCard} ${activeId === item.id ? styles.cvCardActive : ''}`}
                onClick={() => handleSelectCV(item)}
                style={{ cursor: 'pointer' }}
              >
                <div>
                  <div className={styles.cvCardTitle}>{item.title}</div>
                  <div className={styles.cvCardMeta}>
                    {item.data?.fullName || 'Untitled'} • {item.data?.jobTitle || 'No title'}
                  </div>
                </div>
                <div className={styles.cvCardActions}>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: '0.75rem', padding: '4px 8px' }}
                    onClick={(e) => {
                      e.stopPropagation()
                      handleSelectCV(item)
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: '0.75rem', padding: '4px 8px' }}
                    onClick={(e) => handleDuplicateCV(item, e)}
                    title="Duplicate CV"
                  >
                    Duplicate
                  </button>
                  <button
                    type="button"
                    className={`${styles.btnIconSmall} ${styles.btnDanger}`}
                    style={{ marginLeft: 'auto' }}
                    onClick={(e) => handleDelete(item.id, item.title, e)}
                    title="Delete CV"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* View Mode Tabs (Split / Edit / Preview) */}
      <div className={`${styles.viewTabs} ${styles.noPrint} no-print`}>
        <button
          type="button"
          className={`${styles.viewTab} ${viewMode === 'split' ? styles.active : ''}`}
          onClick={() => setViewMode('split')}
        >
          ◫ Side-by-Side (Split)
        </button>
        <button
          type="button"
          className={`${styles.viewTab} ${viewMode === 'edit' ? styles.active : ''}`}
          onClick={() => setViewMode('edit')}
        >
          ✏️ Edit Only
        </button>
        <button
          type="button"
          className={`${styles.viewTab} ${viewMode === 'preview' ? styles.active : ''}`}
          onClick={() => setViewMode('preview')}
        >
          👁️ Template Preview Only
        </button>
      </div>

      {/* Main Content Area */}
      {viewMode === 'split' && (
        <div className={styles.splitLayout}>
          <div className={`${styles.noPrint} no-print`}>
            <CVEditor
              cvTitle={cvTitle}
              setCvTitle={updateTitle}
              data={cvData}
              onChange={updateData}
              focusExpId={focusExpId}
              onFocusHandled={() => setFocusExpId(null)}
            />
          </div>
          <div className={styles.previewWrapper}>
            <CVPreview
              data={cvData}
              onSelectExperience={(id) => setFocusExpId(id)}
            />
          </div>
        </div>
      )}

      {viewMode === 'edit' && (
        <>
          <div className={`${styles.singleLayout} ${styles.noPrint} no-print`}>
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
          <div className={styles.printableOnly}>
            <CVPreview data={cvData} showToolbar={false} />
          </div>
        </>
      )}

      {viewMode === 'preview' && (
        <div className={styles.singleLayout}>
          <div className={styles.previewWrapper}>
            <CVPreview
              data={cvData}
              onSelectExperience={(id) => {
                setViewMode('split')
                setFocusExpId(id)
              }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
