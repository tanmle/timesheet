'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { GlassButton } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { createClient } from '@/utils/supabase/client'

function ArrowLeftIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M19 12H5M12 19l-7-7 7-7" />
    </svg>
  )
}

export default function UpdatePasswordPage() {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password !== confirmPassword) {
      toast.error('Passwords do not match')
      return
    }

    setLoading(true)
    const supabase = createClient()
    const { error } = await supabase.auth.updateUser({
      password,
    })

    setLoading(false)
    if (error) {
      toast.error(error.message)
    } else {
      toast.success('Password updated successfully!')
      router.push('/login')
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[420px] flex-col items-center justify-center gap-6 px-4 py-10">
      <div className="flex flex-col items-center gap-2 text-center">
        <div
          className="size-12 rounded-2xl bg-gradient-to-br from-indigo-400 via-indigo-500 to-emerald-400 shadow-[0_8px_32px_rgba(99,102,241,0.35)]"
          aria-hidden="true"
        />
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-50">
          MyDay
        </h1>
        <p className="text-sm text-slate-400">Security &amp; Recovery</p>
      </div>

      <div className="flex w-full flex-col gap-5 rounded-3xl border border-white/10 bg-white/[0.03] p-6 sm:p-8">
        <div className="flex flex-col gap-1.5 text-center">
          <h2 className="text-xl font-bold tracking-tight text-slate-100">
            New Password
          </h2>
          <p className="text-sm text-slate-400">
            Please enter your new password below.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-xs font-semibold tracking-wide text-slate-300">
            <span>New Password</span>
            <GlassInput
              id="password"
              type="password"
              size="lg"
              material="clear"
              clearable={false}
              className="w-full"
              placeholder="••••••••"
              value={password}
              onValueChange={setPassword}
              required
              minLength={6}
              autoComplete="new-password"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-semibold tracking-wide text-slate-300">
            <span>Confirm New Password</span>
            <GlassInput
              id="confirm-password"
              type="password"
              size="lg"
              material="clear"
              clearable={false}
              className="w-full"
              placeholder="••••••••"
              value={confirmPassword}
              onValueChange={setConfirmPassword}
              required
              minLength={6}
              autoComplete="new-password"
            />
          </label>

          <div className="pt-1">
            <GlassButton
              type="submit"
              size="lg"
              material="tinted"
              className="w-full bg-indigo-600 !text-white"
              disabled={loading}
            >
              {loading ? 'Updating...' : 'Update Password'}
            </GlassButton>
          </div>
        </form>

        <div className="flex justify-center pt-1">
          <GlassButton
            asChild
            size="md"
            material="clear"
            icon={<ArrowLeftIcon />}
          >
            <Link href="/login">Back to Sign In</Link>
          </GlassButton>
        </div>
      </div>
    </div>
  )
}
