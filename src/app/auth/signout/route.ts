import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/utils/supabase/server'

/**
 * Clears the Supabase auth session cookies on GET and redirects to /login.
 * Used when a Server Component (like dashboard layout) detects a deactivated
 * or invalid session and needs to break any middleware /login <-> / redirect loop.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  await supabase.auth.signOut()

  const loginUrl = new URL('/login', request.url)
  const msg = request.nextUrl.searchParams.get('message')
  if (msg) loginUrl.searchParams.set('message', msg)

  return NextResponse.redirect(loginUrl)
}
