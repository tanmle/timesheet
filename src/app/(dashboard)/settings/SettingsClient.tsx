'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { createClient } from '@/utils/supabase/client'
import { updateOwnProfile } from './actions'
import { VIETQR_BANKS } from '@/utils/vietqr'
import { GlassButton } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'

type SettingsProfile = {
  id: string
  full_name: string
  email: string
  role: string
  hourly_rate: number
  exchange_rate: number
  pricing_type: string
  fixed_salary: number
  employment_type: string
  bank_name: string
  bank_number: string
  status: string
}

type AssignedProject = {
  id: string
  name: string
  status: string
}

// Inline SVG icons (stroke-current, sized by liquid-glass controls)
function SaveIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
      <path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" />
      <path d="M7 3v4a1 1 0 0 0 1 1h7" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  )
}

function DownloadIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" x2="12" y1="15" y2="3" />
    </svg>
  )
}

function ExternalLinkIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  )
}

export default function SettingsClient({
  profile,
  assignedProjects,
}: {
  profile: SettingsProfile
  assignedProjects: AssignedProject[]
}) {
  const router = useRouter()

  const [fullName, setFullName] = useState(profile.full_name)
  const [bankName, setBankName] = useState(profile.bank_name)
  const [bankNumber, setBankNumber] = useState(profile.bank_number)
  const [savingProfile, setSavingProfile] = useState(false)

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)

  const handleProfileSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!fullName.trim()) {
      toast.error('Full name is required')
      return
    }

    setSavingProfile(true)
    const toastId = toast.loading('Saving profile...')

    try {
      const formData = new FormData()
      formData.set('full_name', fullName.trim())
      formData.set('bank_name', bankName.trim())
      formData.set('bank_number', bankNumber.trim())

      await updateOwnProfile(formData)
      toast.success('Profile updated successfully', { id: toastId })
      router.refresh()
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to update profile'
      toast.error(msg, { id: toastId })
    } finally {
      setSavingProfile(false)
    }
  }

  const handlePasswordSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    if (newPassword.length < 6) {
      toast.error('Password must be at least 6 characters')
      return
    }

    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match')
      return
    }

    setSavingPassword(true)
    const toastId = toast.loading('Updating password...')

    try {
      const supabase = createClient()
      const { error } = await supabase.auth.updateUser({ password: newPassword })

      if (error) {
        toast.error(error.message, { id: toastId })
      } else {
        toast.success('Password updated successfully', { id: toastId })
        setNewPassword('')
        setConfirmPassword('')
      }
    } catch {
      toast.error('Could not update password', { id: toastId })
    } finally {
      setSavingPassword(false)
    }
  }

  const isFixed = profile.pricing_type === 'fixed'
  const compensationLabel = isFixed
    ? `${(profile.fixed_salary || 0).toLocaleString('vi-VN')}đ / mo`
    : `$${profile.hourly_rate || 0} / hr`

  const employmentLabel =
    profile.employment_type === 'part_time' ? 'Part-time' : 'Full-time'

  return (
    <div className="flex flex-col gap-6 pb-24">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-bold tracking-tight text-white">Settings &amp; Profile</h1>
        <p className="text-sm text-white/60">
          Manage your personal information, payout bank account, and password.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-start">
        {/* Profile & Banking Card */}
        <section className="flex flex-col gap-5 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">Personal &amp; Payout Info</h2>
              <p className="text-xs text-white/60">
                Used on timesheets, reports, and payroll transfers.
              </p>
            </div>
            <span
              className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                profile.status === 'active'
                  ? 'border-emerald-400/25 bg-emerald-500/15 text-emerald-300'
                  : 'border-amber-400/25 bg-amber-500/15 text-amber-300'
              }`}
            >
              {profile.status}
            </span>
          </div>

          <form onSubmit={handleProfileSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="settings-full-name" className="text-xs font-medium text-white/80">
                Full Name
              </label>
              <GlassInput
                id="settings-full-name"
                name="full_name"
                type="text"
                size="md"
                className="w-full"
                value={fullName}
                onValueChange={setFullName}
                placeholder="Your full name"
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="settings-email" className="text-xs font-medium text-white/80">
                Email
              </label>
              <GlassInput
                id="settings-email"
                type="email"
                size="md"
                className="w-full opacity-70"
                value={profile.email}
                readOnly
                disabled
                clearable={false}
              />
              <span className="text-xs text-white/45">
                Contact an admin if you need to change your account email.
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="settings-bank-name" className="text-xs font-medium text-white/80">
                  Bank Name / VietQR Code
                </label>
                <GlassInput
                  id="settings-bank-name"
                  name="bank_name"
                  type="text"
                  list="vietqr-banks"
                  size="md"
                  className="w-full"
                  value={bankName}
                  onValueChange={setBankName}
                  placeholder="e.g. VCB, TCB, MB, TPB"
                />
                <datalist id="vietqr-banks">
                  {VIETQR_BANKS.map((bank) => (
                    <option key={bank.code} value={bank.code}>
                      {bank.name}
                    </option>
                  ))}
                </datalist>
                <span className="text-xs text-white/45">
                  Use VietQR bank code (e.g. VCB, TCB, MB, TPB) for QR payouts.
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="settings-bank-number" className="text-xs font-medium text-white/80">
                  Bank Account Number
                </label>
                <GlassInput
                  id="settings-bank-number"
                  name="bank_number"
                  type="text"
                  size="md"
                  className="w-full"
                  value={bankNumber}
                  onValueChange={setBankNumber}
                  placeholder="e.g. 0123456789"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <GlassButton
                type="submit"
                material="tinted"
                size="md"
                className="bg-emerald-600 !text-white"
                disabled={savingProfile}
                icon={<SaveIcon />}
              >
                {savingProfile ? 'Saving...' : 'Save Changes'}
              </GlassButton>
            </div>
          </form>
        </section>

        {/* Security / Password Card */}
        <section className="flex flex-col gap-5 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">Security</h2>
              <p className="text-xs text-white/60">
                Update your login password anytime.
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-sky-400/25 bg-sky-500/15 px-2.5 py-0.5 text-xs font-semibold capitalize text-sky-300">
              {profile.role}
            </span>
          </div>

          <form onSubmit={handlePasswordSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="settings-new-password" className="text-xs font-medium text-white/80">
                New Password
              </label>
              <GlassInput
                id="settings-new-password"
                type="password"
                size="md"
                className="w-full"
                value={newPassword}
                onValueChange={setNewPassword}
                placeholder="••••••••"
                minLength={6}
                required
                autoComplete="new-password"
                clearable={false}
              />
              <span className="text-xs text-white/45">Minimum 6 characters.</span>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="settings-confirm-password" className="text-xs font-medium text-white/80">
                Confirm New Password
              </label>
              <GlassInput
                id="settings-confirm-password"
                type="password"
                size="md"
                className="w-full"
                value={confirmPassword}
                onValueChange={setConfirmPassword}
                placeholder="••••••••"
                minLength={6}
                required
                autoComplete="new-password"
                clearable={false}
              />
            </div>

            <div className="flex justify-end pt-2">
              <GlassButton
                type="submit"
                material="tinted"
                size="md"
                className="bg-indigo-600 !text-white"
                disabled={savingPassword}
                icon={<LockIcon />}
              >
                {savingPassword ? 'Updating...' : 'Update Password'}
              </GlassButton>
            </div>
          </form>
        </section>

        {/* Read-only Compensation & Projects Card */}
        <section className="flex flex-col gap-5 rounded-2xl border border-white/10 bg-white/[0.03] p-6 md:col-span-2">
          <div>
            <h2 className="text-base font-bold text-white">Work &amp; Compensation</h2>
            <p className="text-xs text-white/60">
              Managed by your workspace administrator.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 rounded-xl border border-white/10 bg-white/[0.02] p-4 sm:grid-cols-4">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-white/50">Employment</span>
              <span className="text-sm font-semibold text-white">{employmentLabel}</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-white/50">Pricing Model</span>
              <span className="text-sm font-semibold text-white">
                {isFixed ? 'Fixed Monthly' : 'Hourly Rate'}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-white/50">Rate / Salary</span>
              <span className="tabular-nums text-sm font-semibold text-white">
                {compensationLabel}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-white/50">Exchange Rate</span>
              <span className="tabular-nums text-sm font-semibold text-white">
                {(profile.exchange_rate || 25000).toLocaleString('vi-VN')}đ
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-white/50">Assigned Projects</span>
            {assignedProjects.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {assignedProjects.map((project) => (
                  <span
                    key={project.id}
                    className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-white/90"
                  >
                    <span
                      className={`size-1.5 rounded-full ${
                        project.status === 'active' ? 'bg-emerald-400' : 'bg-white/30'
                      }`}
                    />
                    {project.name}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm text-white/50">No projects assigned yet.</p>
            )}
          </div>
        </section>

        {/* Desktop Apps & Tools Card */}
        <section className="flex flex-col gap-5 rounded-2xl border border-white/10 bg-white/[0.03] p-6 md:col-span-2">
          <div>
            <h2 className="text-base font-bold text-white">Desktop Apps</h2>
            <p className="text-xs text-white/60">
              Companion Windows &amp; macOS applications for your daily workflow.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <GlassButton
              asChild
              material="tinted"
              size="md"
              className="bg-emerald-600 !text-white"
              icon={<DownloadIcon />}
            >
              <a
                href="https://github.com/tanmle/timesheet/releases/latest"
                target="_blank"
                rel="noopener noreferrer"
              >
                MyDay Vault (Windows)
              </a>
            </GlassButton>
            <GlassButton
              asChild
              material="clear"
              size="md"
              icon={<ExternalLinkIcon />}
            >
              <a
                href="https://github.com/tanmle/litepost/releases/latest"
                target="_blank"
                rel="noopener noreferrer"
              >
                LitePost (API Request Tool)
              </a>
            </GlassButton>
            <GlassButton
              asChild
              material="tinted"
              size="md"
              className="bg-indigo-600 !text-white"
              icon={<ExternalLinkIcon />}
            >
              <a
                href="https://github.com/tanmle/capx/releases/latest"
                target="_blank"
                rel="noopener noreferrer"
              >
                CapX (Screenshot &amp; Drop)
              </a>
            </GlassButton>
          </div>
        </section>
      </div>
    </div>
  )
}
