'use client'

import React, { useState, useEffect, useRef } from 'react'
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
} from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { CVData, CVExperience, CVEducation, CVSubProject } from './types'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  PlusIcon,
  TrashIcon,
} from './icons'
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

const textareaClass =
  'w-full rounded-2xl border border-white/12 bg-white/[0.04] px-3.5 py-2.5 text-sm text-inherit placeholder:text-white/35 focus:border-indigo-400/60 focus:outline-none resize-y'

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
    const raf = requestAnimationFrame(() => {
      setExpandedExpIds((prev) => {
        const next = new Set(prev)
        next.add(focusExpId)
        return next
      })
      expRefs.current[focusExpId]?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      onFocusHandled?.()
    })
    return () => cancelAnimationFrame(raf)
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

  const updateContact = (field: keyof CVData['contact'], value: string) => {
    onChange({
      ...data,
      contact: {
        ...data.contact,
        [field]: value,
      },
    })
  }

  const addExperience = () => {
    const newExp: CVExperience = {
      id: `exp-${crypto.randomUUID()}`,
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
      id: `exp-${crypto.randomUUID()}`,
      role: `${src.role} (Copy)`,
      subProjects: src.subProjects?.map((sp) => ({
        ...sp,
        id: `sp-${crypto.randomUUID()}`,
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
      id: `sp-${crypto.randomUUID()}`,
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

  const addEducation = () => {
    const newEdu: CVEducation = {
      id: `edu-${crypto.randomUUID()}`,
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

  const visibleExpCount = data.experiences.filter((e) => !e.hidden).length

  return (
    <div className="space-y-4">
      {/* Quick-Jump Section Bar */}
      <nav
        aria-label="CV sections"
        className="sticky top-3 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-neutral-950/80 p-2 backdrop-blur-md"
      >
        <GlassButton size="sm" material="clear" onClick={() => scrollToSection('cv-sec-info')}>
          Info
        </GlassButton>
        <GlassButton size="sm" material="clear" onClick={() => scrollToSection('cv-sec-objective')}>
          Objective
        </GlassButton>
        <GlassButton size="sm" material="clear" onClick={() => scrollToSection('cv-sec-experience')}>
          Experience ({visibleExpCount}/{data.experiences.length})
        </GlassButton>
        <GlassButton size="sm" material="clear" onClick={() => scrollToSection('cv-sec-education')}>
          Education
        </GlassButton>
        <GlassButton size="sm" material="clear" onClick={() => scrollToSection('cv-sec-skills')}>
          Skills
        </GlassButton>
        <GlassButton size="sm" material="clear" onClick={() => scrollToSection('cv-sec-certs')}>
          Certs
        </GlassButton>
      </nav>

      {/* Document Settings & Theme */}
      <CVThemePicker
        cvTitle={cvTitle}
        setCvTitle={setCvTitle}
        data={data}
        onChange={onChange}
      />

      {/* 1. Personal & Contact Info */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="text-base font-semibold tracking-tight">Personal &amp; Contact Info</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-white/60">Full Name</label>
            <GlassInput
              size="md"
              material="clear"
              className="w-full"
              value={data.fullName}
              onChange={(e) => onChange({ ...data, fullName: e.target.value })}
              placeholder="e.g. Tan Le"
              aria-label="Full Name"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-white/60">Professional Title</label>
            <GlassInput
              size="md"
              material="clear"
              className="w-full"
              value={data.jobTitle}
              onChange={(e) => onChange({ ...data, jobTitle: e.target.value })}
              placeholder="e.g. Delivery Manager/Automation Lead/Senior QA"
              aria-label="Professional Title"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-white/60">Email</label>
            <GlassInput
              type="email"
              size="md"
              material="clear"
              className="w-full"
              value={data.contact.email}
              onChange={(e) => updateContact('email', e.target.value)}
              placeholder="e.g. mtan9x@gmail.com"
              aria-label="Email"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-white/60">Phone Number</label>
            <GlassInput
              size="md"
              material="clear"
              className="w-full"
              value={data.contact.phone}
              onChange={(e) => updateContact('phone', e.target.value)}
              placeholder="e.g. 0385970622"
              aria-label="Phone Number"
            />
          </div>

          <div className="sm:col-span-2 space-y-1.5">
            <label className="block text-xs font-medium text-white/60">Address / Location</label>
            <GlassInput
              size="md"
              material="clear"
              className="w-full"
              value={data.contact.address}
              onChange={(e) => updateContact('address', e.target.value)}
              placeholder="e.g. Da Nang, Vietnam"
              aria-label="Address or Location"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-white/60">LinkedIn (Optional)</label>
            <GlassInput
              size="md"
              material="clear"
              className="w-full"
              value={data.contact.linkedin || ''}
              onChange={(e) => updateContact('linkedin', e.target.value)}
              placeholder="e.g. linkedin.com/in/username"
              aria-label="LinkedIn"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-white/60">
              Website / GitHub (Optional)
            </label>
            <GlassInput
              size="md"
              material="clear"
              className="w-full"
              value={data.contact.website || ''}
              onChange={(e) => updateContact('website', e.target.value)}
              placeholder="e.g. github.com/username"
              aria-label="Website or GitHub"
            />
          </div>
        </div>
      </section>

      {/* 2. Objective / Summary */}
      <section
        id="cv-sec-objective"
        className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="text-base font-semibold tracking-tight">Objective / Summary</h2>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-white/60">
            Career Statement &amp; Background
          </label>
          <textarea
            className={textareaClass}
            rows={6}
            value={data.objective}
            onChange={(e) => onChange({ ...data, objective: e.target.value })}
            placeholder="Introduce your years of experience, core domains, mindset, and strengths..."
          />
          <p className="text-xs text-white/45">
            Paragraphs are preserved and aligned in the template.
          </p>
        </div>
      </section>

      {/* 3. Work Experience */}
      <section
        id="cv-sec-experience"
        className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <h2 className="text-base font-semibold tracking-tight">
            Work Experience ({visibleExpCount}/{data.experiences.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <GlassButtonGroup
              size="sm"
              material="clear"
              aria-label="Expand or collapse all experiences"
            >
              <GlassButtonGroupItem onClick={expandAllExp}>Expand All</GlassButtonGroupItem>
              <GlassButtonGroupItem onClick={collapseAllExp}>Collapse All</GlassButtonGroupItem>
            </GlassButtonGroup>

            <CVTimesheetImport
              onImport={(exp) => {
                onChange({ ...data, experiences: [exp, ...data.experiences] })
                setExpandedExpIds((prev) => new Set(prev).add(exp.id))
              }}
            />

            <GlassButton
              size="sm"
              material="tinted"
              className="bg-indigo-600 !text-white"
              icon={<PlusIcon />}
              iconPosition="start"
              onClick={addExperience}
            >
              Add Experience
            </GlassButton>
          </div>
        </div>

        <div className="space-y-3">
          {data.experiences.map((exp, index) => {
            const isExpanded = expandedExpIds.has(exp.id)
            return (
              <div
                key={exp.id}
                ref={(el) => {
                  expRefs.current[exp.id] = el
                }}
                className={`rounded-xl border p-4 transition-colors ${
                  exp.hidden
                    ? 'border-dashed border-amber-400/40 bg-white/[0.015] opacity-75'
                    : 'border-white/10 bg-white/[0.02]'
                }`}
              >
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none ${
                    isExpanded ? 'mb-3.5 pb-2.5 border-b border-white/10' : ''
                  }`}
                  onClick={() => toggleExpExpanded(exp.id)}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <ChevronIcon open={isExpanded} />
                    <span className="truncate text-sm font-semibold">
                      #{index + 1}: {exp.role || 'Role'} @ {exp.company || 'Company'}
                    </span>
                    {exp.period && (
                      <span className="hidden sm:inline shrink-0 text-xs text-white/50">
                        ({exp.period})
                      </span>
                    )}
                    {exp.hidden && (
                      <span className="shrink-0 rounded-full border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                        Hidden
                      </span>
                    )}
                  </div>

                  <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                    <GlassButtonGroup
                      size="sm"
                      material="clear"
                      aria-label={`Actions for ${exp.role || 'experience'}`}
                    >
                      <GlassButtonGroupItem
                        aria-label={exp.hidden ? 'Show in CV' : 'Hide from CV'}
                        onClick={() => updateExperience(exp.id, { hidden: !exp.hidden })}
                      >
                        {exp.hidden ? <EyeOffIcon /> : <EyeIcon />}
                      </GlassButtonGroupItem>
                      <GlassButtonGroupItem
                        aria-label="Duplicate Experience"
                        onClick={() => duplicateExperience(index)}
                      >
                        <CopyIcon />
                      </GlassButtonGroupItem>
                      <GlassButtonGroupItem
                        aria-label="Move Up"
                        disabled={index === 0}
                        onClick={() => moveExperience(index, 'up')}
                      >
                        <ArrowUpIcon />
                      </GlassButtonGroupItem>
                      <GlassButtonGroupItem
                        aria-label="Move Down"
                        disabled={index === data.experiences.length - 1}
                        onClick={() => moveExperience(index, 'down')}
                      >
                        <ArrowDownIcon />
                      </GlassButtonGroupItem>
                      <GlassButtonGroupSeparator />
                      <GlassButtonGroupItem
                        aria-label="Delete Experience"
                        className="text-rose-400"
                        onClick={() => deleteExperience(exp.id)}
                      >
                        <TrashIcon />
                      </GlassButtonGroupItem>
                    </GlassButtonGroup>
                  </div>
                </div>

                {isExpanded && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-white/60">Date Period</label>
                      <GlassInput
                        size="md"
                        material="clear"
                        className="w-full"
                        value={exp.period}
                        onChange={(e) => updateExperience(exp.id, { period: e.target.value })}
                        placeholder="e.g. Aug 2024 - Present"
                        aria-label="Date Period"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-white/60">
                        Role / Job Title
                      </label>
                      <GlassInput
                        size="md"
                        material="clear"
                        className="w-full"
                        value={exp.role}
                        onChange={(e) => updateExperience(exp.id, { role: e.target.value })}
                        placeholder="e.g. SDIT"
                        aria-label="Role or Job Title"
                      />
                    </div>

                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="block text-xs font-medium text-white/60">
                        Company Name
                      </label>
                      <GlassInput
                        size="md"
                        material="clear"
                        className="w-full"
                        value={exp.company}
                        onChange={(e) => updateExperience(exp.id, { company: e.target.value })}
                        placeholder="e.g. Talent Edge"
                        aria-label="Company Name"
                      />
                    </div>

                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="block text-xs font-medium text-white/60">
                        Responsibilities &amp; Achievements (1 bullet point per line)
                      </label>
                      <textarea
                        className={textareaClass}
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

                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="block text-xs font-medium text-white/60">
                        Project Details (Optional, 1 bullet point per line)
                      </label>
                      <textarea
                        className={textareaClass}
                        rows={3}
                        value={(exp.projectDetails || []).join('\n')}
                        onChange={(e) =>
                          updateExperience(exp.id, {
                            projectDetails: e.target.value.split('\n'),
                          })
                        }
                        onBlur={() =>
                          updateExperience(exp.id, {
                            projectDetails: (exp.projectDetails || [])
                              .map((l) => l.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="• Implement automated test scripts for both UI and API..."
                      />
                    </div>

                    <div className="sm:col-span-2 space-y-2">
                      <label className="block text-xs font-medium text-white/60">
                        Technical Environment (Optional)
                      </label>
                      <GlassInput
                        size="md"
                        material="clear"
                        className="w-full"
                        value={exp.technicalTools || ''}
                        onChange={(e) =>
                          updateExperience(exp.id, { technicalTools: e.target.value })
                        }
                        placeholder="Technical tools : VisualCode, Gitlab, Jenkins, Cypress..."
                        aria-label="Technical tools"
                      />
                      <GlassInput
                        size="md"
                        material="clear"
                        className="w-full"
                        value={exp.trackingTools || ''}
                        onChange={(e) =>
                          updateExperience(exp.id, { trackingTools: e.target.value })
                        }
                        placeholder="Test case/Issue tracking tool : Jira, ADO..."
                        aria-label="Tracking tools"
                      />
                      <GlassInput
                        size="md"
                        material="clear"
                        className="w-full"
                        value={exp.developmentProcess || ''}
                        onChange={(e) =>
                          updateExperience(exp.id, { developmentProcess: e.target.value })
                        }
                        placeholder="Development process : Scrum, Kanban..."
                        aria-label="Development process"
                      />
                    </div>

                    {/* Sub-projects / Client Accounts */}
                    <div className="sm:col-span-2 mt-2 space-y-3 border-t border-white/10 pt-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-indigo-300">
                          Sub-Projects / Client Accounts ({exp.subProjects?.length || 0})
                        </span>
                        <GlassButton
                          size="sm"
                          material="clear"
                          icon={<PlusIcon />}
                          iconPosition="start"
                          onClick={() => addSubProject(exp.id)}
                        >
                          Add Sub-Project
                        </GlassButton>
                      </div>

                      {exp.subProjects && exp.subProjects.length > 0 && (
                        <div className="space-y-2.5">
                          {exp.subProjects.map((sp, spIdx) => (
                            <div
                              key={sp.id}
                              className={`rounded-xl border p-3 space-y-3 ${
                                sp.hidden
                                  ? 'border-dashed border-amber-400/40 bg-white/[0.02] opacity-60'
                                  : 'border-white/10 bg-white/[0.03]'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <strong className="text-xs font-semibold">
                                  #{spIdx + 1}: {sp.clientOrProject}{' '}
                                  {sp.role ? `(${sp.role})` : ''}
                                </strong>
                                <div className="flex items-center gap-2">
                                  {sp.period && (
                                    <span className="text-xs text-white/50">{sp.period}</span>
                                  )}
                                  <GlassButtonGroup
                                    size="sm"
                                    material="clear"
                                    aria-label={`Sub-project actions for ${sp.clientOrProject}`}
                                  >
                                    <GlassButtonGroupItem
                                      aria-label={sp.hidden ? 'Show sub-project' : 'Hide sub-project'}
                                      onClick={() => {
                                        const newSub = exp.subProjects!.map((s) =>
                                          s.id === sp.id ? { ...s, hidden: !s.hidden } : s
                                        )
                                        updateExperience(exp.id, { subProjects: newSub })
                                      }}
                                    >
                                      {sp.hidden ? <EyeOffIcon /> : <EyeIcon />}
                                    </GlassButtonGroupItem>
                                    <GlassButtonGroupItem
                                      aria-label="Delete sub-project"
                                      className="text-rose-400"
                                      onClick={() => deleteSubProject(exp.id, sp.id)}
                                    >
                                      <TrashIcon />
                                    </GlassButtonGroupItem>
                                  </GlassButtonGroup>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1">
                                  <label className="block text-xs font-medium text-white/60">
                                    Client / Project Name
                                  </label>
                                  <GlassInput
                                    size="md"
                                    material="clear"
                                    className="w-full"
                                    value={sp.clientOrProject}
                                    onChange={(e) => {
                                      const newSub = exp.subProjects!.map((s) =>
                                        s.id === sp.id
                                          ? { ...s, clientOrProject: e.target.value }
                                          : s
                                      )
                                      updateExperience(exp.id, { subProjects: newSub })
                                    }}
                                    aria-label="Client or Project Name"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label className="block text-xs font-medium text-white/60">
                                    Role in Project
                                  </label>
                                  <GlassInput
                                    size="md"
                                    material="clear"
                                    className="w-full"
                                    value={sp.role || ''}
                                    onChange={(e) => {
                                      const newSub = exp.subProjects!.map((s) =>
                                        s.id === sp.id ? { ...s, role: e.target.value } : s
                                      )
                                      updateExperience(exp.id, { subProjects: newSub })
                                    }}
                                    aria-label="Role in Project"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label className="block text-xs font-medium text-white/60">
                                    Period
                                  </label>
                                  <GlassInput
                                    size="md"
                                    material="clear"
                                    className="w-full"
                                    value={sp.period || ''}
                                    onChange={(e) => {
                                      const newSub = exp.subProjects!.map((s) =>
                                        s.id === sp.id ? { ...s, period: e.target.value } : s
                                      )
                                      updateExperience(exp.id, { subProjects: newSub })
                                    }}
                                    aria-label="Sub-project Period"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label className="block text-xs font-medium text-white/60">
                                    Technical Tools
                                  </label>
                                  <GlassInput
                                    size="md"
                                    material="clear"
                                    className="w-full"
                                    value={sp.technicalTools || ''}
                                    onChange={(e) => {
                                      const newSub = exp.subProjects!.map((s) =>
                                        s.id === sp.id
                                          ? { ...s, technicalTools: e.target.value }
                                          : s
                                      )
                                      updateExperience(exp.id, { subProjects: newSub })
                                    }}
                                    aria-label="Sub-project Technical Tools"
                                  />
                                </div>
                                <div className="sm:col-span-2 space-y-1">
                                  <label className="block text-xs font-medium text-white/60">
                                    Highlights (1 per line)
                                  </label>
                                  <textarea
                                    className={textareaClass}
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
                                          ? {
                                              ...s,
                                              highlights: (s.highlights || [])
                                                .map((l) => l.trim())
                                                .filter(Boolean),
                                            }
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
      </section>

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
