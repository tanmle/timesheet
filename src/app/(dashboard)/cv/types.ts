export type CVContact = {
  email: string
  phone: string
  address: string
  linkedin?: string
  website?: string
}

export type CVSubProject = {
  id: string
  clientOrProject: string
  role?: string
  period?: string
  highlights?: string[]
  technicalTools?: string
  trackingTools?: string
  developmentProcess?: string
  hidden?: boolean
}

export type CVExperience = {
  id: string
  period: string
  role: string
  company: string
  highlights: string[]
  subProjects?: CVSubProject[]
  projectDetails?: string[]
  technicalTools?: string
  trackingTools?: string
  developmentProcess?: string
  hidden?: boolean
}

export type CVEducation = {
  id: string
  period: string
  degree: string
  school: string
}

export type CVSkills = {
  primary: string[]
  secondary: string[]
}

export type CVLayoutId = 'classic' | 'ats-tech' | 'sidebar' | 'modern' | 'editorial'

export type CVTheme = {
  accentColor?: string
  density?: 'compact' | 'standard' | 'relaxed'
  layout?: CVLayoutId
}

export type CVData = {
  fullName: string
  jobTitle: string
  contact: CVContact
  objective: string
  experiences: CVExperience[]
  educations: CVEducation[]
  skills: CVSkills
  certifications: string[]
  theme?: CVTheme
}

export type CVRecord = {
  id: string
  title: string
  data: CVData
  created_at?: string
  updated_at?: string
}
