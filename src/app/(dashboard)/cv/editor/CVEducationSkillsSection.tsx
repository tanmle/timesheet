'use client'

import { GlassButton } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { PlusIcon, TrashIcon } from '../icons'
import { CVData, CVEducation } from '../types'

interface CVEducationSkillsSectionProps {
  data: CVData
  onChange: (newData: CVData) => void
  onAddEducation: () => void
  onUpdateEducation: (id: string, updates: Partial<CVEducation>) => void
  onDeleteEducation: (id: string) => void
}

const textareaClass =
  'w-full rounded-2xl border border-white/12 bg-white/[0.04] px-3.5 py-2.5 text-sm text-inherit placeholder:text-white/35 focus:border-indigo-400/60 focus:outline-none resize-y'

export default function CVEducationSkillsSection({
  data,
  onChange,
  onAddEducation,
  onUpdateEducation,
  onDeleteEducation,
}: CVEducationSkillsSectionProps) {
  return (
    <>
      {/* 4. Education */}
      <section
        id="cv-sec-education"
        className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <h2 className="text-base font-semibold tracking-tight">Education</h2>
          <GlassButton
            size="sm"
            material="tinted"
            className="bg-indigo-600 !text-white"
            icon={<PlusIcon />}
            iconPosition="start"
            onClick={onAddEducation}
          >
            Add Education
          </GlassButton>
        </div>

        <div className="space-y-3">
          {data.educations.map((edu, index) => (
            <div
              key={edu.id}
              className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">
                  #{index + 1}: {edu.degree || 'Degree'}
                </span>
                <GlassButton
                  size="sm"
                  material="clear"
                  className="w-8 !px-0 text-rose-400"
                  aria-label={`Delete education ${edu.degree || index + 1}`}
                  icon={<TrashIcon />}
                  onClick={() => onDeleteEducation(edu.id)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-white/60">
                    Date Period
                  </label>
                  <GlassInput
                    size="md"
                    material="clear"
                    className="w-full"
                    value={edu.period}
                    onChange={(e) => onUpdateEducation(edu.id, { period: e.target.value })}
                    placeholder="e.g. Jan 2012 - Dec 2014"
                    aria-label="Education Date Period"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-white/60">
                    Degree / Major
                  </label>
                  <GlassInput
                    size="md"
                    material="clear"
                    className="w-full"
                    value={edu.degree}
                    onChange={(e) => onUpdateEducation(edu.id, { degree: e.target.value })}
                    placeholder="e.g. Bachelor of Science in Computer Science"
                    aria-label="Degree or Major"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-xs font-medium text-white/60">
                    School / University
                  </label>
                  <GlassInput
                    size="md"
                    material="clear"
                    className="w-full"
                    value={edu.school}
                    onChange={(e) => onUpdateEducation(edu.id, { school: e.target.value })}
                    placeholder="e.g. Duy Tan University"
                    aria-label="School or University"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 5. Achievements / Skills */}
      <section
        id="cv-sec-skills"
        className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="text-base font-semibold tracking-tight">Achievements &amp; Skills</h2>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-white/60">
            Primary Skills (1 bullet point per line)
          </label>
          <textarea
            className={textareaClass}
            rows={7}
            value={data.skills.primary.join('\n')}
            onChange={(e) =>
              onChange({
                ...data,
                skills: { ...data.skills, primary: e.target.value.split('\n') },
              })
            }
            onBlur={() =>
              onChange({
                ...data,
                skills: {
                  ...data.skills,
                  primary: data.skills.primary.map((l) => l.trim()).filter(Boolean),
                },
              })
            }
            placeholder="OS: Windows, Mac OSX, and Linux.&#10;Programming languages: C#, Python, Java..."
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-white/60">
            Secondary Skills (1 bullet point per line)
          </label>
          <textarea
            className={textareaClass}
            rows={5}
            value={data.skills.secondary.join('\n')}
            onChange={(e) =>
              onChange({
                ...data,
                skills: { ...data.skills, secondary: e.target.value.split('\n') },
              })
            }
            onBlur={() =>
              onChange({
                ...data,
                skills: {
                  ...data.skills,
                  secondary: data.skills.secondary.map((l) => l.trim()).filter(Boolean),
                },
              })
            }
            placeholder="Process and guideline creation&#10;Technical leadership..."
          />
        </div>
      </section>

      {/* 6. Certifications & Courses */}
      <section
        id="cv-sec-certs"
        className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="text-base font-semibold tracking-tight">Certifications &amp; Courses</h2>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-white/60">
            Certificates (1 item per line)
          </label>
          <textarea
            className={textareaClass}
            rows={5}
            value={data.certifications.join('\n')}
            onChange={(e) =>
              onChange({ ...data, certifications: e.target.value.split('\n') })
            }
            onBlur={() =>
              onChange({
                ...data,
                certifications: data.certifications.map((l) => l.trim()).filter(Boolean),
              })
            }
            placeholder="Certified SAFe 5 Practitioner..."
          />
        </div>
      </section>
    </>
  )
}
