'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { createClient } from '@/utils/supabase/client'
import { updateOwnProfile } from './actions'
import { VIETQR_BANKS } from '@/utils/vietqr'
import styles from './page.module.css'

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
    <>
      <div className={`${styles.pageHeader} animate-fade-in-up`}>
        <h2 className={styles.pageTitle}>Settings &amp; Profile</h2>
        <p className="text-muted" style={{ fontSize: '0.875rem' }}>
          Manage your personal information, payout bank account, and password.
        </p>
      </div>

      <div className={styles.grid}>
        {/* Profile & Banking Card */}
        <section className={`glass-card ${styles.card} animate-fade-in-up delay-1`}>
          <div className={styles.cardHeader}>
            <div>
              <h3 className={styles.cardTitle}>Personal &amp; Payout Info</h3>
              <p className={styles.cardSubtitle}>
                Used on timesheets, reports, and payroll transfers.
              </p>
            </div>
            <span
              className={`badge ${
                profile.status === 'active' ? 'badge-success' : 'badge-warning'
              }`}
            >
              {profile.status}
            </span>
          </div>

          <form onSubmit={handleProfileSubmit} className={styles.form}>
            <div className={styles.formGroup}>
              <label htmlFor="settings-full-name" className="input-label">
                Full Name
              </label>
              <input
                id="settings-full-name"
                name="full_name"
                type="text"
                className="input-field"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                required
              />
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="settings-email" className="input-label">
                Email
              </label>
              <input
                id="settings-email"
                type="email"
                className={`input-field ${styles.readOnlyInput}`}
                value={profile.email}
                readOnly
                disabled
              />
              <span className={styles.helperText}>
                Contact an admin if you need to change your account email.
              </span>
            </div>

            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label htmlFor="settings-bank-name" className="input-label">
                  Bank Name / VietQR Code
                </label>
                <input
                  id="settings-bank-name"
                  name="bank_name"
                  type="text"
                  list="vietqr-banks"
                  className="input-field"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="e.g. VCB, TCB, MB, TPB"
                />
                <datalist id="vietqr-banks">
                  {VIETQR_BANKS.map((bank) => (
                    <option key={bank.code} value={bank.code}>
                      {bank.name}
                    </option>
                  ))}
                </datalist>
                <span className={styles.helperText}>
                  Use VietQR bank code (e.g. VCB, TCB, MB, TPB) for QR payouts.
                </span>
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="settings-bank-number" className="input-label">
                  Bank Account Number
                </label>
                <input
                  id="settings-bank-number"
                  name="bank_number"
                  type="text"
                  className="input-field"
                  value={bankNumber}
                  onChange={(e) => setBankNumber(e.target.value)}
                  placeholder="e.g. 0123456789"
                />
              </div>
            </div>

            <div className={styles.actions}>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={savingProfile}
              >
                {savingProfile ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </section>

        {/* Security / Password Card */}
        <section className={`glass-card ${styles.card} animate-fade-in-up delay-2`}>
          <div className={styles.cardHeader}>
            <div>
              <h3 className={styles.cardTitle}>Security</h3>
              <p className={styles.cardSubtitle}>
                Update your login password anytime.
              </p>
            </div>
            <span className="badge badge-info">{profile.role}</span>
          </div>

          <form onSubmit={handlePasswordSubmit} className={styles.form}>
            <div className={styles.formGroup}>
              <label htmlFor="settings-new-password" className="input-label">
                New Password
              </label>
              <input
                id="settings-new-password"
                type="password"
                className="input-field"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                minLength={6}
                required
                autoComplete="new-password"
              />
              <span className={styles.helperText}>Minimum 6 characters.</span>
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="settings-confirm-password" className="input-label">
                Confirm New Password
              </label>
              <input
                id="settings-confirm-password"
                type="password"
                className="input-field"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                minLength={6}
                required
                autoComplete="new-password"
              />
            </div>

            <div className={styles.actions}>
              <button
                type="submit"
                className="btn btn-secondary"
                disabled={savingPassword}
              >
                {savingPassword ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        </section>

        {/* Read-only Compensation & Projects Card */}
        <section
          className={`glass-card ${styles.card} ${styles.fullSpan} animate-fade-in-up delay-3`}
        >
          <div className={styles.cardHeader}>
            <div>
              <h3 className={styles.cardTitle}>Work &amp; Compensation</h3>
              <p className={styles.cardSubtitle}>
                Managed by your workspace administrator.
              </p>
            </div>
          </div>

          <div className={styles.infoGrid}>
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Employment</span>
              <span className={styles.infoValue}>{employmentLabel}</span>
            </div>
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Pricing Model</span>
              <span className={styles.infoValue}>
                {isFixed ? 'Fixed Monthly' : 'Hourly Rate'}
              </span>
            </div>
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Rate / Salary</span>
              <span className={styles.infoValue}>{compensationLabel}</span>
            </div>
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Exchange Rate</span>
              <span className={styles.infoValue}>
                {(profile.exchange_rate || 25000).toLocaleString('vi-VN')}đ
              </span>
            </div>
          </div>

          <div className={styles.projectsSection}>
            <span className={styles.infoLabel}>Assigned Projects</span>
            {assignedProjects.length > 0 ? (
              <div className={styles.projectChips}>
                {assignedProjects.map((project) => (
                  <span key={project.id} className={styles.projectChip}>
                    <span
                      className={`${styles.statusDot} ${
                        project.status !== 'active' ? styles.statusDotInactive : ''
                      }`}
                    />
                    {project.name}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-muted" style={{ fontSize: '0.875rem' }}>
                No projects assigned yet.
              </p>
            )}
          </div>
        </section>

        {/* Desktop Apps & Tools Card */}
        <section
          className={`glass-card ${styles.card} ${styles.fullSpan} animate-fade-in-up delay-3`}
        >
          <div className={styles.cardHeader}>
            <div>
              <h3 className={styles.cardTitle}>Desktop Apps</h3>
              <p className={styles.cardSubtitle}>
                Companion Windows applications for your daily workflow.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <a
              href="https://github.com/tanmle/timesheet/releases/latest"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary"
              style={{ textDecoration: 'none' }}
            >
              ⬇ MyDay Vault (Windows)
            </a>
            <a
              href="https://github.com/tanmle/litepost/releases/latest"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-ghost"
              style={{ textDecoration: 'none' }}
            >
              ⬇ LitePost (API Request Tool)
            </a>
            <a
              href="https://github.com/tanmle/capx/releases/latest"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-ghost"
              style={{ textDecoration: 'none' }}
            >
              ⬇ CapX (Screenshot Tool)
            </a>
          </div>
        </section>
      </div>
    </>
  )
}
