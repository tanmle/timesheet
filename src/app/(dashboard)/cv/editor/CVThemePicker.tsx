'use client'

import { GlassInput } from '@/components/liquid-glass/glass-input'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { CVData, CVLayoutId } from '../types'
import { CV_THEMES } from '../themes'

const ACCENT_PRESETS = [
  { label: 'Corporate Blue', color: '#1b4978' },
  { label: 'Navy', color: '#1b365d' },
  { label: 'Charcoal', color: '#0f172a' },
  { label: 'Emerald', color: '#065f46' },
  { label: 'Burgundy', color: '#7c2d12' },
]

const DENSITY_OPTIONS = [
  { value: 'compact', label: 'Compact' },
  { value: 'standard', label: 'Standard' },
  { value: 'relaxed', label: 'Relaxed' },
]

function renderThemeWireframe(id: CVLayoutId, accent: string) {
  const baseClass =
    'w-full h-14 rounded-md bg-white border border-black/10 overflow-hidden flex flex-col gap-1 p-1.5 shadow-sm'

  if (id === 'sidebar') {
    return (
      <div className={`${baseClass} !flex-row !p-0 !gap-0`}>
        <div
          style={{
            width: '32%',
            background: accent,
            opacity: 0.9,
            padding: 4,
            display: 'flex',
            flexDirection: 'column',
            gap: 3,
          }}
        >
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
      <div className={baseClass}>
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
      <div className={baseClass}>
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
      <div className={baseClass}>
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
    <div className={baseClass}>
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
    <section
      id="cv-sec-info"
      className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4"
    >
      <div className="flex items-center justify-between border-b border-white/10 pb-3">
        <h2 className="text-base font-semibold tracking-tight">Document &amp; Theme</h2>
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs font-medium text-white/60">
          CV Name (For your management)
        </label>
        <GlassInput
          size="md"
          material="clear"
          className="w-full"
          value={cvTitle}
          onChange={(e) => setCvTitle(e.target.value)}
          placeholder="e.g. Senior Engineer CV"
          aria-label="CV Name"
        />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <span className="block text-xs font-medium text-white/60">Accent Color</span>
          <div className="flex items-center gap-2.5">
            {ACCENT_PRESETS.map((preset) => {
              const active = currentAccent.toLowerCase() === preset.color
              return (
                <button
                  key={preset.color}
                  type="button"
                  title={preset.label}
                  aria-label={`Accent ${preset.label}`}
                  className={`size-7 rounded-full border-2 transition-transform ${
                    active
                      ? 'scale-110 border-white ring-2 ring-indigo-400/70'
                      : 'border-white/25 hover:scale-105'
                  }`}
                  style={{ background: preset.color }}
                  onClick={() =>
                    onChange({
                      ...data,
                      theme: { ...data.theme, accentColor: preset.color },
                    })
                  }
                />
              )
            })}
          </div>
        </div>

        <GlassSelect
          label="Spacing Density"
          className="w-full sm:w-52"
          options={DENSITY_OPTIONS}
          value={currentDensity}
          onValueChange={(val) => {
            if (!val) return
            onChange({
              ...data,
              theme: {
                ...data.theme,
                density: val as 'compact' | 'standard' | 'relaxed',
              },
            })
          }}
        />
      </div>

      <div className="space-y-2 pt-1">
        <span className="block text-xs font-medium text-white/60">
          CV Theme (Click to switch instantly)
        </span>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {CV_THEMES.map((preset) => {
            const isSelected = currentLayout === preset.id
            return (
              <button
                key={preset.id}
                type="button"
                className={`flex flex-col items-start gap-2 rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-indigo-400/70 bg-indigo-500/15'
                    : 'border-white/10 bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.05]'
                }`}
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
                  <div className="text-xs font-semibold leading-tight">{preset.name}</div>
                  <div className="text-[11px] text-white/55">{preset.badge}</div>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
