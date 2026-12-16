'use client'

/**
 * Luminous animated aurora & crisp architectural dot-grid backdrop.
 * Gives WebGL2 Liquid Glass surfaces (GlassCard, GlassButton, GlassTabs)
 * rich color, light gradients, and fine geometry to visibly refract.
 */
export function LiquidAtmosphere() {
  return (
    <div
      aria-hidden="true"
      data-liquid-atmosphere=""
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Deep OLED obsidian-indigo base */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 110% 80% at 50% -10%, rgba(30, 41, 82, 0.55) 0%, #030712 62%, #02040a 100%)',
        }}
      />

      {/* Breathing luminous aurora orbs */}
      <div
        className="liquid-orb liquid-orb-1"
        style={{
          position: 'absolute',
          top: '-12%',
          left: '4%',
          width: '44vw',
          height: '44vw',
          minWidth: 380,
          minHeight: 380,
          borderRadius: '9999px',
          background:
            'radial-gradient(circle, rgba(99, 102, 241, 0.42) 0%, rgba(79, 70, 229, 0.16) 45%, transparent 72%)',
          filter: 'blur(48px)',
        }}
      />
      <div
        className="liquid-orb liquid-orb-2"
        style={{
          position: 'absolute',
          top: '6%',
          right: '-6%',
          width: '38vw',
          height: '38vw',
          minWidth: 340,
          minHeight: 340,
          borderRadius: '9999px',
          background:
            'radial-gradient(circle, rgba(56, 189, 248, 0.34) 0%, rgba(14, 165, 233, 0.12) 48%, transparent 72%)',
          filter: 'blur(52px)',
        }}
      />
      <div
        className="liquid-orb liquid-orb-3"
        style={{
          position: 'absolute',
          bottom: '-14%',
          right: '14%',
          width: '42vw',
          height: '42vw',
          minWidth: 360,
          minHeight: 360,
          borderRadius: '9999px',
          background:
            'radial-gradient(circle, rgba(16, 185, 129, 0.28) 0%, rgba(5, 150, 105, 0.10) 48%, transparent 72%)',
          filter: 'blur(56px)',
        }}
      />
      <div
        className="liquid-orb liquid-orb-4"
        style={{
          position: 'absolute',
          bottom: '4%',
          left: '10%',
          width: '34vw',
          height: '34vw',
          minWidth: 300,
          minHeight: 300,
          borderRadius: '9999px',
          background:
            'radial-gradient(circle, rgba(168, 85, 247, 0.26) 0%, rgba(139, 92, 246, 0.08) 50%, transparent 72%)',
          filter: 'blur(50px)',
        }}
      />

      {/* Crisp micro-dot architectural grid so glass bevels visibly bend geometry */}
      <div
        className="absolute inset-0 opacity-[0.26]"
        style={{
          backgroundImage:
            'radial-gradient(rgba(226, 232, 240, 0.45) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
          maskImage:
            'radial-gradient(ellipse 85% 80% at 50% 40%, #000 35%, transparent 100%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 85% 80% at 50% 40%, #000 35%, transparent 100%)',
        }}
      />
    </div>
  )
}
