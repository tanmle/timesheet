'use client'

import React, { useEffect, useRef, useState } from 'react'
import { GlassTabs } from '@/components/liquid-glass'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import styles from './CVPreview.module.css'
import { CVData } from './types'

interface CVPreviewProps {
  data: CVData
  onSelectExperience?: (expId: string) => void
  showToolbar?: boolean
}

export default function CVPreview({
  data,
  onSelectExperience,
  showToolbar = true,
}: CVPreviewProps) {
  const {
    fullName,
    jobTitle,
    contact,
    objective,
    experiences = [],
    educations = [],
    skills = { primary: [], secondary: [] },
    certifications = [],
    theme,
  } = data

  const [zoomMode, setZoomMode] = useState<'fit' | 0.75 | 0.85 | 1>('fit')
  const [fitScale, setFitScale] = useState(1)
  const [showPageGuides, setShowPageGuides] = useState(true)
  const [pageBreakOffsets, setPageBreakOffsets] = useState<number[]>([])
  const [estimatedPages, setEstimatedPages] = useState(1)
  const containerRef = useRef<HTMLDivElement>(null)
  const paperRef = useRef<HTMLElement>(null)

  const visibleExperiences = experiences.filter((e) => !e.hidden)
  const accentColor = theme?.accentColor || '#1b4978'
  const layout = theme?.layout || 'classic'
  const isModern = layout === 'modern'
  const isAtsOrEditorial = layout === 'ats-tech' || layout === 'editorial'
  const isSidebar = layout === 'sidebar'
  const isSingleColExp = isAtsOrEditorial || isSidebar
  const layoutClass =
    layout === 'modern'
      ? styles.layoutModern
      : layout === 'ats-tech'
        ? styles.layoutAtsTech
        : layout === 'sidebar'
          ? styles.layoutSidebar
          : layout === 'editorial'
            ? styles.layoutEditorial
            : ''
  const densityClass =
    theme?.density === 'compact'
      ? styles.densityCompact
      : theme?.density === 'relaxed'
        ? styles.densityRelaxed
        : ''

  const renderSkillLine = (text: string) => {
    const colonIdx = text.indexOf(':')
    if (colonIdx > 0 && colonIdx <= 40) {
      return (
        <>
          <strong style={{ color: '#0f172a' }}>{text.slice(0, colonIdx + 1)}</strong>
          {text.slice(colonIdx + 1)}
        </>
      )
    }
    return text
  }

  const renderSection = (title: string, children: React.ReactNode) => {
    if (isModern) {
      return (
        <section className={styles.modernSection}>
          <div className={styles.modernSectionTitle}>{title}</div>
          <div>{children}</div>
        </section>
      )
    }
    if (isAtsOrEditorial || isSidebar) {
      return (
        <section className={styles.modernSection}>
          <div className={isSidebar ? styles.modernSectionTitle : styles.atsSectionTitle}>{title}</div>
          <div>{children}</div>
        </section>
      )
    }
    return (
      <div className={styles.sectionRow}>
        <div className={styles.sectionTitle}>{title}</div>
        <div className={styles.sectionContent}>{children}</div>
      </div>
    )
  }

  useEffect(() => {
    const containerEl = containerRef.current
    const paperEl = paperRef.current
    if (!containerEl || !paperEl) return

    const updateLayout = () => {
      const availableWidth = containerEl.clientWidth || 794
      setFitScale(Math.min(1, Math.max(0.45, (availableWidth - 8) / 794)))

      const height = paperEl.scrollHeight
      const a4PageHeight = 794 * (297 / 210)
      const count = Math.max(1, Math.ceil(height / a4PageHeight))
      const offsets: number[] = []
      for (let i = 1; i < count; i++) {
        offsets.push(Math.round(i * a4PageHeight))
      }
      setEstimatedPages(count)
      setPageBreakOffsets(offsets)
    }

    updateLayout()
    const observer = new ResizeObserver(updateLayout)
    observer.observe(containerEl)
    observer.observe(paperEl)
    return () => observer.disconnect()
  }, [data, zoomMode])

  const effectiveZoom = zoomMode === 'fit' ? fitScale : zoomMode

  return (
    <div className={styles.previewOuter}>
      {showToolbar && (
        <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-xs font-medium text-white/70">
              Est. {estimatedPages} A4 {estimatedPages === 1 ? 'page' : 'pages'}
            </span>
            <Switch
              size="sm"
              checked={showPageGuides}
              onChange={setShowPageGuides}
              label="Page Guides"
            />
          </div>

          <GlassTabs<'fit' | '0.75' | '0.85' | '1'>
            aria-label="Preview zoom"
            size="sm"
            value={String(zoomMode) as 'fit' | '0.75' | '0.85' | '1'}
            onValueChange={(v) =>
              setZoomMode(v === 'fit' ? 'fit' : (Number(v) as 0.75 | 0.85 | 1))
            }
            options={[
              { value: 'fit', label: `Fit (${Math.round(fitScale * 100)}%)` },
              { value: '0.75', label: '75%' },
              { value: '0.85', label: '85%' },
              { value: '1', label: '100%' },
            ]}
          />
        </div>
      )}

      <div className={styles.previewContainer} ref={containerRef}>
        <article
          ref={paperRef}
          className={`${styles.cvPaper} ${densityClass} ${layoutClass}`}
          id="cv-printable-area"
          style={{
            ['--cv-accent' as string]: accentColor,
            position: 'relative',
            zoom: effectiveZoom,
          }}
        >
          {showPageGuides &&
            pageBreakOffsets.map((topPx, idx) => (
              <div
                key={topPx}
                className={styles.pageBreakLine}
                style={{ top: `${topPx}px` }}
              >
                <span className={styles.pageBreakBadge}>Page {idx + 2}</span>
              </div>
            ))}
          {/* Sidebar Layout (32% Left + 68% Right) */}
          {isSidebar ? (
            <>
              <aside className={styles.sidebarLeft}>
                <h1 className={styles.sidebarName}>{fullName || 'Your Full Name'}</h1>
                <div className={styles.sidebarRole}>{jobTitle || 'Your Professional Title'}</div>

                <div className={styles.sidebarSecTitle}>Contact</div>
                {contact.email && <div className={styles.sidebarItem}>{contact.email}</div>}
                {contact.phone && <div className={styles.sidebarItem}>{contact.phone}</div>}
                {contact.address && <div className={styles.sidebarItem}>{contact.address}</div>}
                {contact.linkedin && <div className={styles.sidebarItem}>{contact.linkedin}</div>}
                {contact.website && <div className={styles.sidebarItem}>{contact.website}</div>}

                {skills.primary && skills.primary.length > 0 && (
                  <>
                    <div className={styles.sidebarSecTitle}>Primary Skills</div>
                    <ul className={styles.sidebarList}>
                      {skills.primary.filter(Boolean).map((sk, i) => (
                        <li key={i}>{sk}</li>
                      ))}
                    </ul>
                  </>
                )}

                {skills.secondary && skills.secondary.length > 0 && (
                  <>
                    <div className={styles.sidebarSecTitle}>Secondary Skills</div>
                    <ul className={styles.sidebarList}>
                      {skills.secondary.filter(Boolean).map((sk, i) => (
                        <li key={i}>{sk}</li>
                      ))}
                    </ul>
                  </>
                )}

                {certifications && certifications.length > 0 && (
                  <>
                    <div className={styles.sidebarSecTitle}>Certifications</div>
                    <ul className={styles.sidebarList}>
                      {certifications.filter(Boolean).map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </>
                )}
              </aside>

              <div className={styles.sidebarRight}>
                {objective && renderSection('OBJECTIVE', <p className={styles.objectiveText}>{objective}</p>)}

                {visibleExperiences.length > 0 &&
                  renderSection(
                    'EXPERIENCE',
                    <div className={styles.experienceList}>
                      {visibleExperiences.map((exp) => {
                        const visibleSubProjects = (exp.subProjects || []).filter((sp) => !sp.hidden)
                        return (
                          <div
                            key={exp.id}
                            className={`${styles.experienceItem} ${onSelectExperience ? styles.clickableExp : ''}`}
                            onClick={() => onSelectExperience?.(exp.id)}
                          >
                            <div className={styles.atsExpTop}>
                              <div className={styles.expRole}>{exp.role}</div>
                              <div className={styles.atsExpPeriod}>{exp.period}</div>
                            </div>
                            <div className={styles.expCompany}>{exp.company}</div>
                            {exp.highlights && exp.highlights.length > 0 && (
                              <ul className={styles.bulletList}>
                                {exp.highlights.filter(Boolean).map((hl, i) => (
                                  <li key={i} className={styles.bulletItem}>{hl}</li>
                                ))}
                              </ul>
                            )}
                            {visibleSubProjects.length > 0 && (
                              <div style={{ marginTop: '10px' }}>
                                <div className={styles.subProjectsLabel}>Client Projects &amp; Engagements:</div>
                                <div className={styles.subProjectsContainer}>
                                  {visibleSubProjects.map((sp) => (
                                    <div key={sp.id} className={styles.subProjectItem}>
                                      <div className={styles.subProjectTitle}>
                                        <strong>{sp.clientOrProject}</strong>
                                        {sp.role && <span className={styles.subProjectRole}> — {sp.role}</span>}
                                        {sp.period && <span className={styles.subProjectPeriod}> ({sp.period})</span>}
                                      </div>
                                      {sp.highlights && sp.highlights.length > 0 && (
                                        <ul className={styles.bulletList}>
                                          {sp.highlights.filter(Boolean).map((hl, idx) => (
                                            <li key={idx} className={styles.bulletItem}>{hl}</li>
                                          ))}
                                        </ul>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}

                {educations.length > 0 &&
                  renderSection(
                    'EDUCATION',
                    <div className={styles.educationList}>
                      {educations.map((edu) => (
                        <div key={edu.id} className={styles.educationItem}>
                          <div className={styles.atsExpTop}>
                            <div className={styles.eduDegree}>{edu.degree}</div>
                            <div className={styles.atsExpPeriod}>{edu.period}</div>
                          </div>
                          <div className={styles.eduSchool}>{edu.school}</div>
                        </div>
                      ))}
                    </div>
                  )}
              </div>
            </>
          ) : (
          <>
        {/* Header */}
        <header className={styles.header}>
          <h1 className={styles.fullName}>{fullName || 'Your Full Name'}</h1>
          <div className={styles.jobTitle}>{jobTitle || 'Your Professional Title'}</div>
          {(isModern || isAtsOrEditorial) && (
            <div className={styles.contactBar}>
              {contact.email && (
                <span className={styles.contactChip}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <rect x="2" y="4" width="20" height="16" rx="2" />
                    <path d="m22 7-10 6L2 7" />
                  </svg>
                  {contact.email}
                </span>
              )}
              {contact.phone && (
                <span className={styles.contactChip}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
                  </svg>
                  {contact.phone}
                </span>
              )}
              {contact.address && (
                <span className={styles.contactChip}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                    <circle cx="12" cy="10" r="3" />
                  </svg>
                  {contact.address}
                </span>
              )}
              {contact.linkedin && (
                <span className={styles.contactChip}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6z" />
                    <rect x="2" y="9" width="4" height="12" />
                    <circle cx="4" cy="4" r="2" />
                  </svg>
                  {contact.linkedin}
                </span>
              )}
              {contact.website && (
                <span className={styles.contactChip}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="2" y1="12" x2="22" y2="12" />
                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                  </svg>
                  {contact.website}
                </span>
              )}
            </div>
          )}
          <hr className={styles.divider} />
        </header>

        {/* Contact Information (Classic mode only) */}
        {layout === 'classic' && (
        <div className={styles.sectionRow}>
          <div className={styles.sectionTitle}>CONTACT INFORMATION</div>
          <div className={styles.sectionContent}>
            <div className={styles.contactGrid}>
              {contact.email && (
                <div className={styles.contactLine}>
                  <span className={styles.contactLabel}>Email:</span>
                  <span className={styles.contactValue}>{contact.email}</span>
                </div>
              )}
              {contact.address && (
                <div className={styles.contactLine}>
                  <span className={styles.contactLabel}>Address:</span>
                  <span className={styles.contactValue}>{contact.address}</span>
                </div>
              )}
              {contact.phone && (
                <div className={styles.contactLine}>
                  <span className={styles.contactLabel}>Phone:</span>
                  <span className={styles.contactValue}>{contact.phone}</span>
                </div>
              )}
              {contact.linkedin && (
                <div className={styles.contactLine}>
                  <span className={styles.contactLabel}>LinkedIn:</span>
                  <span className={styles.contactValue}>{contact.linkedin}</span>
                </div>
              )}
              {contact.website && (
                <div className={styles.contactLine}>
                  <span className={styles.contactLabel}>Website:</span>
                  <span className={styles.contactValue}>{contact.website}</span>
                </div>
              )}
            </div>
          </div>
        </div>
        )}

        {/* Objective */}
        {objective && renderSection('OBJECTIVE', <p className={styles.objectiveText}>{objective}</p>)}

        {/* Experience */}
        {visibleExperiences.length > 0 &&
          renderSection(
            'EXPERIENCE',
            <div className={styles.experienceList}>
              {visibleExperiences.map((exp) => {
                const visibleSubProjects = (exp.subProjects || []).filter((sp) => !sp.hidden)
                return (
                  <div
                    key={exp.id}
                    className={`${styles.experienceItem} ${onSelectExperience ? styles.clickableExp : ''}`}
                    onClick={() => onSelectExperience?.(exp.id)}
                    title={onSelectExperience ? 'Click to edit in Editor' : undefined}
                  >
                    {!isSingleColExp && <div className={styles.expPeriod}>{exp.period}</div>}
                    <div className={styles.expDetails}>
                      {isSingleColExp ? (
                        <>
                          <div className={styles.atsExpTop}>
                            <div className={styles.expRole}>{exp.role}</div>
                            <div className={styles.atsExpPeriod}>{exp.period}</div>
                          </div>
                          <div className={styles.expCompany}>{exp.company}</div>
                        </>
                      ) : (
                        <div className={styles.expHeader}>
                          <div className={styles.expRole}>{exp.role}</div>
                          <div className={styles.expCompany}>{exp.company}</div>
                        </div>
                      )}

                      {exp.highlights && exp.highlights.length > 0 && (
                        <ul className={styles.bulletList}>
                          {exp.highlights.map((hl, i) => (
                            <li key={i} className={styles.bulletItem}>
                              {hl}
                            </li>
                          ))}
                        </ul>
                      )}

                      {/* Sub-projects / Client Engagements inside Company */}
                      {visibleSubProjects.length > 0 && (
                        <div style={{ marginTop: '12px' }}>
                          <div className={styles.subProjectsLabel}>
                            Client Projects &amp; Engagements:
                          </div>
                          <div className={styles.subProjectsContainer}>
                            {visibleSubProjects.map((sp) => (
                              <div key={sp.id} className={styles.subProjectItem}>
                                <div className={styles.subProjectHeader}>
                                  <div className={styles.subProjectTitle}>
                                    <strong>{sp.clientOrProject}</strong>
                                    {sp.role && (
                                      <span className={styles.subProjectRole}> — {sp.role}</span>
                                    )}
                                    {sp.period && (
                                      <span className={styles.subProjectPeriod}> ({sp.period})</span>
                                    )}
                                  </div>
                                </div>

                              {sp.highlights && sp.highlights.length > 0 && (
                                <ul className={styles.bulletList}>
                                  {sp.highlights.map((hl, idx) => (
                                    <li key={idx} className={styles.bulletItem}>
                                      {hl}
                                    </li>
                                  ))}
                                </ul>
                              )}

                              {(sp.technicalTools || sp.trackingTools || sp.developmentProcess) && (
                                <ul className={styles.envList}>
                                  {sp.technicalTools && (
                                    <li className={styles.bulletItem}>
                                      <strong>Technical tools:</strong> {sp.technicalTools}
                                    </li>
                                  )}
                                  {sp.trackingTools && (
                                    <li className={styles.bulletItem}>
                                      <strong>Tracking:</strong> {sp.trackingTools}
                                    </li>
                                  )}
                                  {sp.developmentProcess && (
                                    <li className={styles.bulletItem}>
                                      <strong>Process:</strong> {sp.developmentProcess}
                                    </li>
                                  )}
                                </ul>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                      {exp.projectDetails && exp.projectDetails.length > 0 && (
                        <div>
                          <div className={styles.subHeading}>Project Details:</div>
                          <ul className={styles.bulletList}>
                            {exp.projectDetails.map((pd, i) => (
                              <li key={i} className={styles.bulletItem}>
                                {pd}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {(exp.technicalTools || exp.trackingTools || exp.developmentProcess) && (
                        <div>
                          <div className={styles.subHeading}>Technical Environment :</div>
                          <ul className={styles.envList}>
                            {exp.technicalTools && (
                              <li className={styles.bulletItem}>
                                <strong>Technical tools:</strong> {exp.technicalTools}
                              </li>
                            )}
                            {exp.trackingTools && (
                              <li className={styles.bulletItem}>
                                <strong>Test case/Issue tracking tool:</strong> {exp.trackingTools}
                              </li>
                            )}
                            {exp.developmentProcess && (
                              <li className={styles.bulletItem}>
                                <strong>Development process:</strong> {exp.developmentProcess}
                              </li>
                            )}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

        {/* Education */}
        {educations.length > 0 &&
          renderSection(
            'EDUCATION',
            <div className={styles.educationList}>
              {educations.map((edu) => (
                <div key={edu.id} className={styles.educationItem}>
                  {isSingleColExp ? (
                    <div className={styles.eduDetails}>
                      <div className={styles.atsExpTop}>
                        <div className={styles.eduDegree}>{edu.degree}</div>
                        <div className={styles.atsExpPeriod}>{edu.period}</div>
                      </div>
                      <div className={styles.eduSchool}>{edu.school}</div>
                    </div>
                  ) : (
                    <>
                      <div className={styles.eduPeriod}>{edu.period}</div>
                      <div className={styles.eduDetails}>
                        <div className={styles.eduDegree}>{edu.degree}</div>
                        <div className={styles.eduSchool}>{edu.school}</div>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}

        {/* Achievements / Skills */}
        {((skills.primary && skills.primary.length > 0) || (skills.secondary && skills.secondary.length > 0)) &&
          renderSection(
            'ACHIEVEMENTS & SKILLS',
            <>
              {skills.primary && skills.primary.length > 0 && (
                <div className={styles.skillBlock}>
                  <div className={styles.skillTitle}>Primary Skills:</div>
                  <ul className={styles.bulletList}>
                    {skills.primary.filter(Boolean).map((sk, i) => (
                      <li key={i} className={styles.bulletItem}>
                        {renderSkillLine(sk)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {skills.secondary && skills.secondary.length > 0 && (
                <div className={styles.skillBlock}>
                  <div className={styles.skillTitle}>Secondary Skills:</div>
                  <ul className={styles.bulletList}>
                    {skills.secondary.filter(Boolean).map((sk, i) => (
                      <li key={i} className={styles.bulletItem}>
                        {renderSkillLine(sk)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}

        {/* Certifications & Courses */}
        {certifications &&
          certifications.length > 0 &&
          renderSection(
            'CERTIFICATIONS & COURSES',
            <ul className={styles.bulletList}>
              {certifications.filter(Boolean).map((cert, i) => (
                <li key={i} className={styles.bulletItem}>
                  {cert}
                </li>
              ))}
            </ul>
          )}
          </>
          )}
      </article>
      </div>
    </div>
  )
}
