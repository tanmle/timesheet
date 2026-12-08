'use client'

import styles from '../page.module.css'
import { CVData, CVEducation } from '../types'

interface CVEducationSkillsSectionProps {
  data: CVData
  onChange: (newData: CVData) => void
  onAddEducation: () => void
  onUpdateEducation: (id: string, updates: Partial<CVEducation>) => void
  onDeleteEducation: (id: string) => void
}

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
      <div className={styles.card} id="cv-sec-education">
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>Education</h2>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onAddEducation}
            style={{ fontSize: '0.8rem', padding: '6px 12px' }}
          >
            + Add Education
          </button>
        </div>

        {data.educations.map((edu, index) => (
          <div key={edu.id} className={styles.itemCard}>
            <div className={styles.itemCardHeader}>
              <span className={styles.itemCardTitle}>
                #{index + 1}: {edu.degree || 'Degree'}
              </span>
              <button
                type="button"
                className={`${styles.btnIconSmall} ${styles.btnDanger}`}
                onClick={() => onDeleteEducation(edu.id)}
              >
                ✕
              </button>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Date Period</label>
                <input
                  type="text"
                  className={styles.formInput}
                  value={edu.period}
                  onChange={(e) => onUpdateEducation(edu.id, { period: e.target.value })}
                  placeholder="e.g. Jan 2012 - Dec 2014"
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Degree / Major</label>
                <input
                  type="text"
                  className={styles.formInput}
                  value={edu.degree}
                  onChange={(e) => onUpdateEducation(edu.id, { degree: e.target.value })}
                  placeholder="e.g. Bachelor of Science in Computer Science"
                />
              </div>

              <div className={styles.formGroupFull}>
                <label className={styles.formLabel}>School / University</label>
                <input
                  type="text"
                  className={styles.formInput}
                  value={edu.school}
                  onChange={(e) => onUpdateEducation(edu.id, { school: e.target.value })}
                  placeholder="e.g. Duy Tan University"
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* 5. Achievements / Skills */}
      <div className={styles.card} id="cv-sec-skills">
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>Achievements &amp; Skills</h2>
        </div>

        <div className={styles.formGroup}>
          <label className={styles.formLabel}>
            Primary Skills (1 bullet point per line)
          </label>
          <textarea
            className={styles.formTextarea}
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

        <div className={styles.formGroup}>
          <label className={styles.formLabel}>
            Secondary Skills (1 bullet point per line)
          </label>
          <textarea
            className={styles.formTextarea}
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
      </div>

      {/* 6. Certifications & Courses */}
      <div className={styles.card} id="cv-sec-certs">
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>Certifications &amp; Courses</h2>
        </div>

        <div className={styles.formGroup}>
          <label className={styles.formLabel}>
            Certificates (1 item per line)
          </label>
          <textarea
            className={styles.formTextarea}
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
      </div>
    </>
  )
}
