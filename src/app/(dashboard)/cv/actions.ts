'use server'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { CVData, CVRecord } from './types'

export async function getCVs(): Promise<{ success: boolean; data: CVRecord[]; error?: string }> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return { success: false, data: [], error: 'Unauthorized' }
    }

    const { data, error } = await supabase
      .from('cvs')
      .select('*')
      .order('updated_at', { ascending: false })

    if (error) {
      console.warn('Supabase cvs fetch warning (table may not exist yet):', error.message)
      return { success: false, data: [], error: error.message }
    }

    return { success: true, data: data || [] }
  } catch (err: unknown) {
    console.error('getCVs error:', err)
    return { success: false, data: [], error: err instanceof Error ? err.message : 'Failed to fetch CVs' }
  }
}

export async function saveCV(
  title: string,
  data: CVData,
  id?: string
): Promise<{ success: boolean; id?: string; error?: string }> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return { success: false, error: 'Unauthorized' }
    }

    const now = new Date().toISOString()

    if (id) {
      const { data: updated, error } = await supabase
        .from('cvs')
        .update({
          title,
          data,
          updated_at: now,
        })
        .eq('id', id)
        .select('id')
        .single()

      if (error) {
        return { success: false, error: error.message }
      }
      revalidatePath('/cv')
      return { success: true, id: updated?.id || id }
    } else {
      const { data: inserted, error } = await supabase
        .from('cvs')
        .insert({
          title,
          data,
          created_by: user.id,
          created_at: now,
          updated_at: now,
        })
        .select('id')
        .single()

      if (error) {
        return { success: false, error: error.message }
      }
      revalidatePath('/cv')
      return { success: true, id: inserted?.id }
    }
  } catch (err: unknown) {
    console.error('saveCV error:', err)
    return { success: false, error: err instanceof Error ? err.message : 'Failed to save CV' }
  }
}

export async function deleteCV(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return { success: false, error: 'Unauthorized' }
    }

    const { error } = await supabase
      .from('cvs')
      .delete()
      .eq('id', id)

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath('/cv')
    return { success: true }
  } catch (err: unknown) {
    console.error('deleteCV error:', err)
    return { success: false, error: err instanceof Error ? err.message : 'Failed to delete CV' }
  }
}

export type CVProjectHistoryItem = {
  projectName: string
  description: string
  totalHours: number
  firstDate: string
  lastDate: string
}

/**
 * Aggregate logged hours per project from `time_entries` so the CV builder
 * can populate verified project history ("worked Xh on Project Y").
 */
export async function getProjectHistoryForCV(): Promise<{
  success: boolean
  data: CVProjectHistoryItem[]
  error?: string
}> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, data: [], error: 'Unauthorized' }

    const { data, error } = await supabase
      .from('time_entries')
      .select('date, duration_minutes, projects(name, description)')

    if (error) {
      return { success: false, data: [], error: error.message }
    }

    const map = new Map<string, CVProjectHistoryItem>()
    for (const row of data || []) {
      const proj = (Array.isArray(row.projects) ? row.projects[0] : row.projects) as
        | { name?: string; description?: string | null }
        | null
      const name = proj?.name || 'General'
      const hours = (row.duration_minutes || 0) / 60
      const existing = map.get(name)
      if (!existing) {
        map.set(name, {
          projectName: name,
          description: proj?.description || '',
          totalHours: hours,
          firstDate: row.date,
          lastDate: row.date,
        })
      } else {
        existing.totalHours += hours
        if (row.date < existing.firstDate) existing.firstDate = row.date
        if (row.date > existing.lastDate) existing.lastDate = row.date
      }
    }

    const items = Array.from(map.values())
      .map((item) => ({ ...item, totalHours: Math.round(item.totalHours) }))
      .filter((item) => item.totalHours > 0)
      .sort((a, b) => b.totalHours - a.totalHours)

    return { success: true, data: items }
  } catch (err: unknown) {
    return {
      success: false,
      data: [],
      error: err instanceof Error ? err.message : 'Failed to load project history',
    }
  }
}
