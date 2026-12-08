'use client'

import styles from '../page.module.css'
import { CVData, CVLayoutId } from '../types'
import { CV_THEMES } from '../themes'

const ACCENT_PRESETS = [
  { label: 'Corporate Blue', color: '#1b4978' },
  { label: 'Navy', color: '#1b365d' },
  { label: 'Charcoal', color: '#0f172a' },
  { label: 'Emerald', color: '#065f46' },
  { label: 'Burgundy', color: '#7c2d12' },
]

function renderThemeWireframe(id: CVLayoutId, accent: string) {
  if (id === 'sidebar') {
    return (
      <div className={styles.themeWireframe} style={{ flexDirection: 'row', padding: 0 }}>
        <div style={{ width: '32%', background: accent, opacity: 0.9, padding: 4, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div style={{ height: 4, width: '80%', background: '#fff', borderRadius: 1 }} />
          <div style={{ height: 2, width: '60%', background: 'rgba(255,255,255,0.6)', borderRadius: 1 }} />
          <div style={{ height: 2, width: '90%', background: 'rgba(255,255,255,0.4)', borderRadius: 1, marginTop: 4 }} />
          <div style={{ height: 2, width: '75%', background: 'rgba(255,255,255,0.4)', borderRadius: 1 }} />
        </div>
        <div style={{ flex: 1, padding: 4, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div style={{ height: 3, width: '45%', background: accent, borderRadius: 1 }} />
          <div style={{ height: 2, width: '100%', background: '#cbd5e1', borderRadius: 1 }} />
          <div style={{ height: 2, width: '85%', background: '#cbd5e1', borderRadius: 1 }} />
          <div style={{ height: 3, width: '40%', background: accent, borderRadius: 1, marginTop: 3 }} />
          <div style={{ height: 2, width: '95%', background: '#cbd5e1', borderRadius: 1 }} />
        </div>
      </div>
    )
  }
  if (id === 'ats-tech') {
    return (
      <div className={styles.themeWireframe}>
        <div style={{ height: 4, width: '40%', background: accent, borderRadius: 1, margin: '0 auto' }} />
        <div style={{ height: 2, width: '70%', background: '#94a3b8', borderRadius: 1, margin: '0 auto' }} />
        <div style={{ height: 1, width: '100%', background: accent, marginTop: 2 }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 2 }}>
          <div style={{ height: 2.5, width: '45%', background: '#0f172a', borderRadius: 1 }} />
          <div style={{ height: 2.5, width: '25%', background: '#64748b', borderRadius: 1 }} />
        </div>
        <div style={{ height: 2, width: '92%', background: '#cbd5e1', borderRadius: 1 }} />
        <div style={{ height: 2, width: '80%', background: '#cbd5e1', borderRadius: 1 }} />
      </div>
    )
  }
  if (id === 'editorial') {
    return (
      <div className={styles.themeWireframe}>
        <div style={{ height: 5, width: '42%', background: '#0f172a', borderRadius: 1 }} />
        <div style={{ height: 2, width: '65%', background: '#64748b', borderRadius: 1 }} />
        <div style={{ height: 1, width: '100%', background: '#0f172a', marginTop: 2 }} />
        <div style={{ height: 2, width: '95%', background: '#cbd5e1', borderRadius: 1, marginTop: 2 }} />
        <div style={{ height: 2, width: '88%', background: '#cbd5e1', borderRadius: 1 }} />
        <div style={{ height: 2, width: '75%', background: '#cbd5e1', borderRadius: 1 }} />
      </div>
    )
  }
  if (id === 'modern') {
    return (
      <div className={styles.themeWireframe}>
        <div style={{ height: 4, width: '38%', background: accent, borderRadius: 1 }} />
        <div style={{ height: 2, width: '80%', background: '#94a3b8', borderRadius: 1 }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 3, marginTop: 2 }}>
          <div style={{ width: 2, height: 4, background: accent }} />
          <div style={{ height: 2.5, width: '30%', background: accent, borderRadius: 1 }} />
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          <div style={{ width: '24%', height: 2, background: '#5e84b8', borderRadius: 1 }} />
          <div style={{ flex: 1, height: 2, background: '#cbd5e1', borderRadius: 1 }} />
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          <div style={{ width: '24%', height: 2, background: 'transparent' }} />
          <div style={{ flex: 1, height: 2, background: '#cbd5e1', borderRadius: 1 }} />
        </div>
      </div>
    )
  }
  return (
    <div className={styles.themeWireframe}>
      <div style={{ height: 4, width: '36%', background: accent, borderRadius: 1 }} />
      <div style={{ height: 1.5, width: '100%', background: accent }} />
      <div style={{ display: 'flex', gap: 4, marginTop: 2 }}>
        <div style={{ width: '24%', height: 3, background: accent, borderRadius: 1 }} />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ height: 2, width: '100%', background: '#cbd5e1', borderRadius: 1 }} />
          <div style={{ height: 2, width: '85%', background: '#cbd5e1', borderRadius: 1 }} />
          <div style={{ height: 2, width: '90%', background: '#cbd5e1', borderRadius: 1 }} />
        </div>
      </div>
    </div>
  )
}

interface CVThemePickerProps {
  cvTitle: string
  setCvTitle: (val: string) => void
  data: CVData
  onChange: (newData: CVData) => void
}

export default function CVThemePicker({
  cvTitle,
  setCvTitle,
  data,
  onChange,
}: CVThemePickerProps) {
  const currentLayout: CVLayoutId = data.theme?.layout || 'classic'
  const currentAccent = data.theme?.accentColor || '#1b4978'
  const currentDensity = data.theme?.density || 'standard'

  return (
    <div className={styles.card} id="cv-sec-info">
      <div className={styles.cardHeader}>
        <h2 className={styles.cardTitle}>Document &amp; Theme</h2>
      </div>
      <div className={styles.formGroup}>
        <label className={styles.formLabel}>CV Name (For your management)</label>
        <input
          type="text"
          className={styles.formInput}
          value={cvTitle}
          onChange={(e) => setCvTitle(e.target.value)}
          placeholder="e.g. Senior Engineer CV"
        />
      </div>
      <div className={styles.themeRow}>
        <div>
          <span className={styles.formLabel} style={{ display: 'block', marginBottom: '6px' }}>
            Accent Color
          </span>
          <div className={styles.themeSwatches}>
            {ACCENT_PRESETS.map((preset) => (
              <button
                key={preset.color}
                type="button"
                title={preset.label}
                aria-label={`Accent ${preset.label}`}
                className={`${styles.swatchBtn} ${currentAccent.toLowerCase() === preset.color ? styles.swatchActive : ''}`}
                style={{ background: preset.color }}
                onClick={() =>
                  onChange({
                    ...data,
                    theme: { ...data.theme, accentColor: preset.color },
                  })
                }
              />
            ))}
          </div>
        </div>

        <div style={{ minWidth: '140px' }}>
          <label className={styles.formLabel} style={{ display: 'block', marginBottom: '6px' }}>
            Spacing Density
          </label>
          <select
            className={styles.formInput}
            style={{ padding: '6px 10px' }}
            value={currentDensity}
            onChange={(e) =>
              onChange({
                ...data,
                theme: {
                  ...data.theme,
                  density: e.target.value as 'compact' | 'standard' | 'relaxed',
                },
              })
            }
          >
            <option value="compact">Compact</option>
            <option value="standard">Standard</option>
            <option value="relaxed">Relaxed</option>
          </select>
        </div>
      </div>

      <div style={{ marginTop: '14px' }}>
        <span className={styles.formLabel} style={{ display: 'block' }}>
          CV Theme (Click to switch instantly)
        </span>
        <div className={styles.themePickerGrid}>
          {CV_THEMES.map((preset) => {
            const isSelected = currentLayout === preset.id
            return (
              <button
                key={preset.id}
                type="button"
                className={`${styles.themeCard} ${isSelected ? styles.themeCardActive : ''}`}
                onClick={() =>
                  onChange({
                    ...data,
                    theme: {
                      ...data.theme,
                      layout: preset.id,
                      accentColor: preset.defaultAccent,
                    },
                  })
                }
                title={preset.description}
              >
                {renderThemeWireframe(preset.id, preset.defaultAccent)}
                <div>
                  <div className={styles.themeCardName}>{preset.name}</div>
                  <div className={styles.themeCardBadge}>{preset.badge}</div>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
