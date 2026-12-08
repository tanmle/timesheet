'use client'

import React, { useState, useEffect, useRef } from 'react'
import styles from './page.module.css'
import { CVData, CVExperience, CVEducation, CVSubProject } from './types'
import CVThemePicker from './editor/CVThemePicker'
import CVTimesheetImport from './editor/CVTimesheetImport'
import CVEducationSkillsSection from './editor/CVEducationSkillsSection'

interface CVEditorProps {
  cvTitle: string
  setCvTitle: (val: string) => void
  data: CVData
  onChange: (newData: CVData) => void
  focusExpId?: string | null
  onFocusHandled?: () => void
}

export default function CVEditor({
  cvTitle,
  setCvTitle,
  data,
  onChange,
  focusExpId,
  onFocusHandled,
}: CVEditorProps) {
  const [expandedExpIds, setExpandedExpIds] = useState<Set<string>>(() =>
    data.experiences[0]?.id ? new Set([data.experiences[0].id]) : new Set()
  )
  const expRefs = useRef<Record<string, HTMLDivElement | null>>({})

  // When user clicks an experience in CVPreview, expand & scroll to it
  useEffect(() => {
    if (!focusExpId) return
    setExpandedExpIds((prev) => {
      const next = new Set(prev)
      next.add(focusExpId)
      return next
    })
    requestAnimationFrame(() => {
      expRefs.current[focusExpId]?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      onFocusHandled?.()
    })
  }, [focusExpId, onFocusHandled])

  const scrollToSection = (sectionId: string) => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const toggleExpExpanded = (id: string) => {
    setExpandedExpIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const expandAllExp = () => setExpandedExpIds(new Set(data.experiences.map((e) => e.id)))
  const collapseAllExp = () => setExpandedExpIds(new Set())

  // Field updates
  const updateContact = (field: keyof CVData['contact'], value: string) => {
    onChange({
      ...data,
      contact: {
        ...data.contact,
        [field]: value,
      },
    })
  }

  // Experience handlers
  const addExperience = () => {
    const newExp: CVExperience = {
      id: 'exp-' + Date.now(),
      period: 'Year - Present',
      role: 'Job Title',
      company: 'Company Name',
      highlights: ['Key responsibility or achievement'],
    }
    onChange({
      ...data,
      experiences: [newExp, ...data.experiences],
    })
    setExpandedExpIds((prev) => new Set(prev).add(newExp.id))
  }

  const duplicateExperience = (index: number) => {
    const src = data.experiences[index]
    const copy: CVExperience = {
      ...src,
      id: 'exp-' + Date.now(),
      role: `${src.role} (Copy)`,
      subProjects: src.subProjects?.map((sp, i) => ({
        ...sp,
        id: `sp-${Date.now()}-${i}`,
      })),
    }
    const next = [...data.experiences]
    next.splice(index + 1, 0, copy)
    onChange({ ...data, experiences: next })
    setExpandedExpIds((prev) => new Set(prev).add(copy.id))
  }

  const addSubProject = (expId: string) => {
    const exp = data.experiences.find((e) => e.id === expId)
    if (!exp) return
    const newSub: CVSubProject = {
      id: 'sp-' + Date.now(),
      clientOrProject: 'Client / Project Name',
      role: 'Role',
      period: 'Period',
      highlights: [],
    }
    updateExperience(expId, { subProjects: [...(exp.subProjects || []), newSub] })
  }

  const deleteSubProject = (expId: string, subId: string) => {
    const exp = data.experiences.find((e) => e.id === expId)
    if (!exp) return
    updateExperience(expId, {
      subProjects: (exp.subProjects || []).filter((s) => s.id !== subId),
    })
  }

  const updateExperience = (id: string, updates: Partial<CVExperience>) => {
    onChange({
      ...data,
      experiences: data.experiences.map((exp) =>
        exp.id === id ? { ...exp, ...updates } : exp
      ),
    })
  }

  const deleteExperience = (id: string) => {
    onChange({
      ...data,
      experiences: data.experiences.filter((exp) => exp.id !== id),
    })
  }

  const moveExperience = (index: number, direction: 'up' | 'down') => {
    const newArr = [...data.experiences]
    const targetIndex = direction === 'up' ? index - 1 : index + 1
    if (targetIndex < 0 || targetIndex >= newArr.length) return
    const temp = newArr[index]
    newArr[index] = newArr[targetIndex]
    newArr[targetIndex] = temp
    onChange({ ...data, experiences: newArr })
  }

  // Education handlers
  const addEducation = () => {
    const newEdu: CVEducation = {
      id: 'edu-' + Date.now(),
      period: '2020 - 2024',
      degree: 'Bachelor of Science',
      school: 'University Name',
    }
    onChange({
      ...data,
      educations: [...data.educations, newEdu],
    })
  }

  const updateEducation = (id: string, updates: Partial<CVEducation>) => {
    onChange({
      ...data,
      educations: data.educations.map((edu) =>
        edu.id === id ? { ...edu, ...updates } : edu
      ),
    })
  }

  const deleteEducation = (id: string) => {
    onChange({
      ...data,
      educations: data.educations.filter((edu) => edu.id !== id),
    })
  }

  return (
    <div className={styles.editorWrap}>
      {/* Quick-Jump Section Bar */}
      <nav className={styles.quickNav} aria-label="CV sections">
        <button type="button" className={styles.quickNavBtn} onClick={() => scrollToSection('cv-sec-info')}>
          Info
        </button>
        <button type="button" className={styles.quickNavBtn} onClick={() => scrollToSection('cv-sec-objective')}>
          Objective
        </button>
        <button type="button" className={styles.quickNavBtn} onClick={() => scrollToSection('cv-sec-experience')}>
          Experience ({data.experiences.filter((e) => !e.hidden).length}/{data.experiences.length})
        </button>
        <button type="button" className={styles.quickNavBtn} onClick={() => scrollToSection('cv-sec-education')}>
          Education
        </button>
        <button type="button" className={styles.quickNavBtn} onClick={() => scrollToSection('cv-sec-skills')}>
          Skills
        </button>
        <button type="button" className={styles.quickNavBtn} onClick={() => scrollToSection('cv-sec-certs')}>
          Certs
        </button>
      </nav>

      {/* Document Settings */}
      <CVThemePicker
        cvTitle={cvTitle}
        setCvTitle={setCvTitle}
        data={data}
        onChange={onChange}
      />

      {/* 1. Personal & Contact Info */}
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>Personal &amp; Contact Info</h2>
        </div>

        <div className={styles.formGrid}>
          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Full Name</label>
            <input
              type="text"
              className={styles.formInput}
              value={data.fullName}
              onChange={(e) => onChange({ ...data, fullName: e.target.value })}
              placeholder="e.g. Tan Le"
            />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Professional Title</label>
            <input
              type="text"
              className={styles.formInput}
              value={data.jobTitle}
              onChange={(e) => onChange({ ...data, jobTitle: e.target.value })}
              placeholder="e.g. Delivery Manager/Automation Lead/Senior QA"
            />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Email</label>
            <input
              type="email"
              className={styles.formInput}
              value={data.contact.email}
              onChange={(e) => updateContact('email', e.target.value)}
              placeholder="e.g. mtan9x@gmail.com"
            />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Phone Number</label>
            <input
              type="text"
              className={styles.formInput}
              value={data.contact.phone}
              onChange={(e) => updateContact('phone', e.target.value)}
              placeholder="e.g. 0385970622"
            />
          </div>

          <div className={styles.formGroupFull}>
            <label className={styles.formLabel}>Address / Location</label>
            <input
              type="text"
              className={styles.formInput}
              value={data.contact.address}
              onChange={(e) => updateContact('address', e.target.value)}
              placeholder="e.g. Da Nang, Vietnam"
            />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.formLabel}>LinkedIn (Optional)</label>
            <input
              type="text"
              className={styles.formInput}
              value={data.contact.linkedin || ''}
              onChange={(e) => updateContact('linkedin', e.target.value)}
              placeholder="e.g. linkedin.com/in/username"
            />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Website / GitHub (Optional)</label>
            <input
              type="text"
              className={styles.formInput}
              value={data.contact.website || ''}
              onChange={(e) => updateContact('website', e.target.value)}
              placeholder="e.g. github.com/username"
            />
          </div>
        </div>
      </div>

      {/* 2. Objective / Summary */}
      <div className={styles.card} id="cv-sec-objective">
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>Objective / Summary</h2>
        </div>
        <div className={styles.formGroup}>
          <label className={styles.formLabel}>Career Statement &amp; Background</label>
          <textarea
            className={styles.formTextarea}
            rows={6}
            value={data.objective}
            onChange={(e) => onChange({ ...data, objective: e.target.value })}
            placeholder="Introduce your years of experience, core domains, mindset, and strengths..."
          />
          <span className={styles.fieldHint}>
            Paragraphs are preserved and aligned in the template.
          </span>
        </div>
      </div>

      {/* 3. Work Experience */}
      <div className={styles.card} id="cv-sec-experience">
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>
            Work Experience ({data.experiences.filter((e) => !e.hidden).length}/{data.experiences.length})
          </h2>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={expandAllExp}
              style={{ fontSize: '0.75rem', padding: '5px 8px' }}
            >
              Expand All
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={collapseAllExp}
              style={{ fontSize: '0.75rem', padding: '5px 8px' }}
            >
              Collapse All
            </button>
            <CVTimesheetImport
              onImport={(exp) => {
                onChange({ ...data, experiences: [exp, ...data.experiences] })
                setExpandedExpIds((prev) => new Set(prev).add(exp.id))
              }}
            />
            <button
              type="button"
              className="btn btn-primary"
              onClick={addExperience}
              style={{ fontSize: '0.8rem', padding: '6px 12px' }}
            >
              + Add Experience
            </button>
          </div>
        </div>

        {data.experiences.map((exp, index) => {
          const isExpanded = expandedExpIds.has(exp.id)
          return (
          <div
            key={exp.id}
            ref={(el) => { expRefs.current[exp.id] = el }}
            className={`${styles.itemCard} ${exp.hidden ? styles.itemCardHidden : ''}`}
          >
            <div
              className={styles.itemCardCollapsedHeader}
              style={{ marginBottom: isExpanded ? 'var(--space-3)' : 0 }}
              onClick={() => toggleExpExpanded(exp.id)}
            >
              <div className={styles.itemCardSummary}>
                <span style={{ fontSize: '0.8rem', color: 'var(--outline)', width: '14px' }}>
                  {isExpanded ? '▾' : '▸'}
                </span>
                <span className={styles.itemCardTitle} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  #{index + 1}: {exp.role || 'Role'} @ {exp.company || 'Company'}
                </span>
                {exp.period && <span className={styles.itemCardMeta}>({exp.period})</span>}
                {exp.hidden && <span className={styles.badgeHidden}>Hidden</span>}
              </div>
              <div className={styles.itemCardActions} onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  title={exp.hidden ? 'Show in CV' : 'Hide from CV'}
                  className={styles.btnIconSmall}
                  onClick={() => updateExperience(exp.id, { hidden: !exp.hidden })}
                >
                  {exp.hidden ? '🙈' : '👁'}
                </button>
                <button
                  type="button"
                  title="Duplicate Experience"
                  className={styles.btnIconSmall}
                  onClick={() => duplicateExperience(index)}
                >
                  ⧉
                </button>
                <button
                  type="button"
                  title="Move Up"
                  className={styles.btnIconSmall}
                  disabled={index === 0}
                  onClick={() => moveExperience(index, 'up')}
                >
                  ↑
                </button>
                <button
                  type="button"
                  title="Move Down"
                  className={styles.btnIconSmall}
                  disabled={index === data.experiences.length - 1}
                  onClick={() => moveExperience(index, 'down')}
                >
                  ↓
                </button>
                <button
                  type="button"
                  title="Delete Item"
                  className={`${styles.btnIconSmall} ${styles.btnDanger}`}
                  onClick={() => deleteExperience(exp.id)}
                >
                  ✕
                </button>
              </div>
            </div>

            {isExpanded && (
            <div className={styles.formGrid}>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Date Period</label>
                <input
                  type="text"
                  className={styles.formInput}
                  value={exp.period}
                  onChange={(e) => updateExperience(exp.id, { period: e.target.value })}
                  placeholder="e.g. Aug 2024 - Present"
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Role / Job Title</label>
                <input
                  type="text"
                  className={styles.formInput}
                  value={exp.role}
                  onChange={(e) => updateExperience(exp.id, { role: e.target.value })}
                  placeholder="e.g. SDIT"
                />
              </div>

              <div className={styles.formGroupFull}>
                <label className={styles.formLabel}>Company Name</label>
                <input
                  type="text"
                  className={styles.formInput}
                  value={exp.company}
                  onChange={(e) => updateExperience(exp.id, { company: e.target.value })}
                  placeholder="e.g. Talent Edge"
                />
              </div>

              <div className={styles.formGroupFull}>
                <label className={styles.formLabel}>
                  Responsibilities &amp; Achievements (1 bullet point per line)
                </label>
                <textarea
                  className={styles.formTextarea}
                  rows={4}
                  value={exp.highlights.join('\n')}
                  onChange={(e) =>
                    updateExperience(exp.id, {
                      highlights: e.target.value.split('\n'),
                    })
                  }
                  onBlur={() =>
                    updateExperience(exp.id, {
                      highlights: exp.highlights.map((l) => l.trim()).filter(Boolean),
                    })
                  }
                  placeholder="• Developed test automation framework...&#10;• Implemented CI/CD pipelines..."
                />
              </div>

              <div className={styles.formGroupFull}>
                <label className={styles.formLabel}>
                  Project Details (Optional, 1 bullet point per line)
                </label>
                <textarea
                  className={styles.formTextarea}
                  rows={3}
                  value={(exp.projectDetails || []).join('\n')}
                  onChange={(e) =>
                    updateExperience(exp.id, {
                      projectDetails: e.target.value.split('\n'),
                    })
                  }
                  onBlur={() =>
                    updateExperience(exp.id, {
                      projectDetails: (exp.projectDetails || []).map((l) => l.trim()).filter(Boolean),
                    })
                  }
                  placeholder="• Implement automated test scripts for both UI and API..."
                />
              </div>

              <div className={styles.formGroupFull}>
                <label className={styles.formLabel}>Technical Environment (Optional)</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <input
                    type="text"
                    className={styles.formInput}
                    value={exp.technicalTools || ''}
                    onChange={(e) => updateExperience(exp.id, { technicalTools: e.target.value })}
                    placeholder="Technical tools : VisualCode, Gitlab, Jenkins, Cypress..."
                  />
                  <input
                    type="text"
                    className={styles.formInput}
                    value={exp.trackingTools || ''}
                    onChange={(e) => updateExperience(exp.id, { trackingTools: e.target.value })}
                    placeholder="Test case/Issue tracking tool : Jira, ADO..."
                  />
                  <input
                    type="text"
                    className={styles.formInput}
                    value={exp.developmentProcess || ''}
                    onChange={(e) => updateExperience(exp.id, { developmentProcess: e.target.value })}
                    placeholder="Development process : Scrum, Kanban..."
                  />
                </div>
              </div>

              {/* Sub-projects / Client Accounts (e.g. LogiGear) */}
              <div className={styles.formGroupFull} style={{ marginTop: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label className={styles.formLabel} style={{ color: 'var(--primary)', fontWeight: 700, margin: 0 }}>
                    Sub-Projects / Client Accounts ({exp.subProjects?.length || 0})
                  </label>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: '0.75rem', padding: '4px 8px' }}
                    onClick={() => addSubProject(exp.id)}
                  >
                    + Add Sub-Project
                  </button>
                </div>

                {exp.subProjects && exp.subProjects.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {exp.subProjects.map((sp, spIdx) => (
                      <div
                        key={sp.id}
                        style={{
                          background: 'rgba(255,255,255,0.03)',
                          border: sp.hidden ? '1px dashed rgba(245,158,11,0.4)' : '1px solid rgba(255,255,255,0.08)',
                          borderRadius: '8px',
                          padding: '12px',
                          opacity: sp.hidden ? 0.55 : 1,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '8px' }}>
                          <strong style={{ fontSize: '0.85rem', color: 'var(--on-surface)' }}>
                            #{spIdx + 1}: {sp.clientOrProject} {sp.role ? `(${sp.role})` : ''}
                          </strong>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '0.75rem', color: 'var(--outline)' }}>{sp.period}</span>
                            <button
                              type="button"
                              title={sp.hidden ? 'Show in CV' : 'Hide from CV'}
                              className={styles.btnIconSmall}
                              onClick={() => {
                                const newSub = exp.subProjects!.map((s) =>
                                  s.id === sp.id ? { ...s, hidden: !s.hidden } : s
                                )
                                updateExperience(exp.id, { subProjects: newSub })
                              }}
                            >
                              {sp.hidden ? '🙈' : '👁'}
                            </button>
                            <button
                              type="button"
                              title="Delete Sub-Project"
                              className={`${styles.btnIconSmall} ${styles.btnDanger}`}
                              onClick={() => deleteSubProject(exp.id, sp.id)}
                            >
                              ✕
                            </button>
                          </div>
                        </div>

                        <div className={styles.formGrid}>
                          <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Client / Project Name</label>
                            <input
                              type="text"
                              className={styles.formInput}
                              value={sp.clientOrProject}
                              onChange={(e) => {
                                const newSub = exp.subProjects!.map((s) =>
                                  s.id === sp.id ? { ...s, clientOrProject: e.target.value } : s
                                )
                                updateExperience(exp.id, { subProjects: newSub })
                              }}
                            />
                          </div>
                          <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Role in Project</label>
                            <input
                              type="text"
                              className={styles.formInput}
                              value={sp.role || ''}
                              onChange={(e) => {
                                const newSub = exp.subProjects!.map((s) =>
                                  s.id === sp.id ? { ...s, role: e.target.value } : s
                                )
                                updateExperience(exp.id, { subProjects: newSub })
                              }}
                            />
                          </div>
                          <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Period</label>
                            <input
                              type="text"
                              className={styles.formInput}
                              value={sp.period || ''}
                              onChange={(e) => {
                                const newSub = exp.subProjects!.map((s) =>
                                  s.id === sp.id ? { ...s, period: e.target.value } : s
                                )
                                updateExperience(exp.id, { subProjects: newSub })
                              }}
                            />
                          </div>
                          <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Technical Tools</label>
                            <input
                              type="text"
                              className={styles.formInput}
                              value={sp.technicalTools || ''}
                              onChange={(e) => {
                                const newSub = exp.subProjects!.map((s) =>
                                  s.id === sp.id ? { ...s, technicalTools: e.target.value } : s
                                )
                                updateExperience(exp.id, { subProjects: newSub })
                              }}
                            />
                          </div>
                          <div className={styles.formGroupFull}>
                            <label className={styles.formLabel}>Highlights (1 per line)</label>
                            <textarea
                              className={styles.formTextarea}
                              rows={2}
                              value={(sp.highlights || []).join('\n')}
                              onChange={(e) => {
                                const newSub = exp.subProjects!.map((s) =>
                                  s.id === sp.id
                                    ? { ...s, highlights: e.target.value.split('\n') }
                                    : s
                                )
                                updateExperience(exp.id, { subProjects: newSub })
                              }}
                              onBlur={() => {
                                const newSub = exp.subProjects!.map((s) =>
                                  s.id === sp.id
                                    ? { ...s, highlights: (s.highlights || []).map((l) => l.trim()).filter(Boolean) }
                                    : s
                                )
                                updateExperience(exp.id, { subProjects: newSub })
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            )}
          </div>
          )
        })}
      </div>

      <CVEducationSkillsSection
        data={data}
        onChange={onChange}
        onAddEducation={addEducation}
        onUpdateEducation={updateEducation}
        onDeleteEducation={deleteEducation}
      />
    </div>
  )
}
