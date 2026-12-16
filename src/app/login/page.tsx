'use client'

import { Suspense } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { GlassButton } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { login } from './actions'

function LoginForm() {
  const searchParams = useSearchParams()
  const message = searchParams.get('message')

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
        <p className="text-sm text-slate-400">Elevate your time tracking.</p>
      </div>

      <div className="flex w-full flex-col gap-5 rounded-3xl border border-white/10 bg-white/[0.03] p-6 sm:p-8">
        <h2 className="text-center text-xl font-bold tracking-tight text-slate-100">
          Welcome Back
        </h2>

        {message && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 px-3.5 py-2.5 text-center text-xs font-medium text-rose-300">
            {message}
          </div>
        )}

        <form action={login} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-xs font-semibold tracking-wide text-slate-300">
            <span>Email</span>
            <GlassInput
              id="email"
              name="email"
              type="email"
              size="lg"
              material="clear"
              className="w-full"
              placeholder="you@email.com"
              required
              autoComplete="email"
              spellCheck={false}
              clearLabel="Clear email"
            />
          </label>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="password"
                className="text-xs font-semibold tracking-wide text-slate-300"
              >
                Password
              </label>
              <Link
                href="/login/forgot-password"
                className="text-xs font-semibold text-indigo-300 hover:text-indigo-200"
              >
                Forgot Password?
              </Link>
            </div>
            <GlassInput
              id="password"
              name="password"
              type="password"
              size="lg"
              material="clear"
              clearable={false}
              className="w-full"
              placeholder="••••••••"
              required
              autoComplete="current-password"
            />
          </div>

          <div className="pt-1">
            <GlassButton
              type="submit"
              size="lg"
              material="tinted"
              className="w-full bg-indigo-600 !text-white"
            >
              Sign In
            </GlassButton>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center text-sm text-slate-400">
          Loading...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  )
}
