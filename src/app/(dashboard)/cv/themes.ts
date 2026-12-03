import { CVLayoutId } from './types'

export interface CVThemePreset {
  id: CVLayoutId
  name: string
  badge: string
  description: string
  defaultAccent: string
}

export const CV_THEMES: CVThemePreset[] = [
  {
    id: 'classic',
    name: 'Classic Corporate',
    badge: '2-Col Labels',
    description: 'Left section labels + clean timeline',
    defaultAccent: '#1b4978',
  },
  {
    id: 'ats-tech',
    name: "Jake's Tech",
    badge: 'ATS Gold',
    description: '100% ATS-safe single column, compact',
    defaultAccent: '#1b365d',
  },
  {
    id: 'sidebar',
    name: 'Executive Sidebar',
    badge: 'Sidebar 32/68',
    description: 'Tinted left sidebar + main narrative',
    defaultAccent: '#1e3a5f',
  },
  {
    id: 'modern',
    name: 'Modern Accent',
    badge: 'Full-Width',
    description: 'Icon contact bar + accent section bars',
    defaultAccent: '#1b4978',
  },
  {
    id: 'editorial',
    name: 'Minimalist Editorial',
    badge: 'Executive',
    description: 'Clean monochrome & serif headings',
    defaultAccent: '#0f172a',
  },
]
