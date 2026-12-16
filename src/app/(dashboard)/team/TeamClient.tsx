'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassTabs,
} from '@/components/liquid-glass'
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import {
  createConfirm,
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import {
  GlassDropdownMenu,
  GlassDropdownMenuContent,
  GlassDropdownMenuItem,
  GlassDropdownMenuTrigger,
} from '@/components/liquid-glass/glass-dropdown-menu'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import {
  createMember,
  deleteMember,
  generateMemberInviteLink,
  toggleUserStatus,
  updateMember,
} from './actions'

type Project = { id: string; name: string }
type Member = {
  id: string
  full_name: string
  email?: string
  pricing_type?: string
  hourly_rate: number
  fixed_salary?: number
  employment_type?: string
  exchange_rate?: number
  bank_name?: string
  bank_number?: string
  status: string
  projects?: string[]
  role?: string
}

type BankOption = {
  id: number
  name: string
  code: string
  bin: string
  shortName: string
}

type StatusFilter = 'all' | 'active' | 'inactive'

const AVATAR_GRADIENTS = [
  'from-indigo-500 to-violet-500',
  'from-sky-500 to-indigo-500',
  'from-emerald-500 to-teal-500',
  'from-rose-500 to-pink-500',
  'from-amber-500 to-orange-500',
]

function PlusIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  )
}

function MoreHorizontalIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
      <circle cx="5" cy="12" r="1" />
    </svg>
  )
}

function UsersEmptyIcon() {
  return (
    <svg
      aria-hidden
      className="mx-auto size-10 text-slate-500"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  )
}

function getEmploymentBadge(type?: string) {
  if (type === 'part_time') {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-400/20 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
        Part-Time
      </span>
    )
  }
  if (type === 'full_time') {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
        Full-Time
      </span>
    )
  }
  if (type === 'contractor') {
    return (
      <span className="inline-flex items-center rounded-full border border-sky-400/20 bg-sky-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
        Contractor
      </span>
    )
  }
  return null
}

function MemberCard({
  member,
  projectsList,
  index,
  onEdit,
  onResetLink,
  onRequestDelete,
}: {
  member: Member
  projectsList: Project[]
  index: number
  onEdit: (m: Member) => void
  onResetLink: (m: Member) => void
  onRequestDelete: (m: Member) => void
}) {
  const [isToggling, setIsToggling] = useState(false)
  const active = member.status === 'active'
  const initials = (member.full_name || 'U')
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase()

  const assignedProjects = projectsList.filter((p) =>
    (member.projects || []).includes(p.id),
  )

  const handleStatusChange = async (nextActive: boolean) => {
    if (isToggling) return
    setIsToggling(true)
    const toastId = toast.loading('Updating status...')
    try {
      await toggleUserStatus(member.id, member.status)
      toast.success(`User set to ${nextActive ? 'Active' : 'Inactive'}`, {
        id: toastId,
      })
    } catch {
      toast.error('Failed to update status', { id: toastId })
    } finally {
      setIsToggling(false)
    }
  }

  return (
    <article
      id={`member-${member.id}`}
      className="flex h-full flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5"
    >
      {/* Header */}
      <div className="flex items-start gap-3.5">
        <div
          className={`flex size-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${AVATAR_GRADIENTS[index % AVATAR_GRADIENTS.length]} text-sm font-extrabold tracking-tight text-white`}
        >
          {initials}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="truncate text-base font-bold text-slate-100">
              {member.full_name || 'Unknown User'}
            </h3>
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                member.role === 'admin'
                  ? 'border border-indigo-400/20 bg-indigo-400/15 text-indigo-300'
                  : 'border border-white/10 bg-white/10 text-slate-300'
              }`}
            >
              {member.role || 'user'}
            </span>
            {getEmploymentBadge(member.employment_type)}
          </div>
          <p className="mt-0.5 truncate text-xs text-slate-400">
            {member.email || 'No email associated'}
          </p>
        </div>

        {member.role !== 'admin' && (
          <div className="shrink-0 pt-0.5">
            <Switch
              size="sm"
              checked={active}
              disabled={isToggling}
              onChange={handleStatusChange}
              label={active ? 'Active' : 'Inactive'}
              labelSide="left"
            />
          </div>
        )}
      </div>

      {/* Compensation & Details */}
      {member.role !== 'admin' && (
        <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] font-medium text-slate-400">
                {member.pricing_type === 'fixed' ? 'Fixed Salary' : 'Hourly Rate'}
              </span>
              <span className="text-sm font-bold tabular-nums text-indigo-300">
                {member.pricing_type === 'fixed'
                  ? `₫${(member.fixed_salary || 0).toLocaleString('vi-VN')}/mo`
                  : `$${member.hourly_rate || 0}/hr`}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] font-medium text-slate-400">
                Exchange Rate
              </span>
              <span className="text-sm font-semibold tabular-nums text-slate-200">
                {new Intl.NumberFormat('vi-VN', {
                  style: 'currency',
                  currency: 'VND',
                }).format(member.exchange_rate || 25000)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] font-medium text-slate-400">
                Bank Name
              </span>
              <span className="truncate text-xs font-medium text-slate-200">
                {member.bank_name || 'Not set'}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] font-medium text-slate-400">
                Bank Number
              </span>
              <span className="truncate text-xs font-medium tabular-nums text-slate-200">
                {member.bank_number || 'Not set'}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-slate-400">
              Assigned Projects
            </span>
            {assignedProjects.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {assignedProjects.map((p) => (
                  <span
                    key={p.id}
                    className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[11px] font-medium text-slate-200"
                  >
                    {p.name}
                  </span>
                ))}
              </div>
            ) : (
              <span className="text-xs text-slate-500">None</span>
            )}
          </div>
        </div>
      )}

      {/* Card Footer */}
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-white/10 pt-3.5">
        <GlassDropdownMenu>
          <GlassButtonGroup
            material="clear"
            size="md"
            className="w-full"
            aria-label={`Actions for ${member.full_name || 'member'}`}
          >
            <GlassButtonGroupItem
              className="flex-1"
              onClick={() => onEdit(member)}
            >
              Edit
            </GlassButtonGroupItem>
            {member.email && (
              <>
                <GlassButtonGroupSeparator />
                <GlassButtonGroupItem
                  className="flex-1"
                  onClick={() => onResetLink(member)}
                >
                  Reset Link
                </GlassButtonGroupItem>
              </>
            )}
            <GlassButtonGroupSeparator />
            <GlassDropdownMenuTrigger asChild>
              <GlassButtonGroupItem aria-label={`More actions for ${member.full_name || 'member'}`}>
                <MoreHorizontalIcon />
              </GlassButtonGroupItem>
            </GlassDropdownMenuTrigger>
          </GlassButtonGroup>
          <GlassDropdownMenuContent align="end">
            <GlassDropdownMenuItem
              destructive
              onSelect={() => onRequestDelete(member)}
            >
              Delete Member
            </GlassDropdownMenuItem>
          </GlassDropdownMenuContent>
        </GlassDropdownMenu>
      </div>
    </article>
  )
}

export default function TeamClient({
  teamMembers,
  projects,
}: {
  teamMembers: Member[]
  projects: Project[]
}) {
  const [modalMode, setModalMode] = useState<'add' | 'edit' | null>(null)
  const [activeMember, setActiveMember] = useState<Member | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [inviteModal, setInviteModal] = useState<{
    title: string
    link: string
  } | null>(null)
  const [banks, setBanks] = useState<BankOption[]>([])
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Controlled form state for Add/Edit dialog
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [pricingType, setPricingType] = useState<'hourly' | 'fixed'>('hourly')
  const [hourlyRate, setHourlyRate] = useState('')
  const [exchangeRate, setExchangeRate] = useState('25000')
  const [fixedSalaryDisplay, setFixedSalaryDisplay] = useState('')
  const [employmentType, setEmploymentType] = useState('full_time')
  const [bankName, setBankName] = useState('__none__')
  const [bankNumber, setBankNumber] = useState('')
  const [memberStatus, setMemberStatus] = useState('active')
  const [selectedProjects, setSelectedProjects] = useState<string[]>([])

  // Delete confirmation dialog
  const [confirmDelete] = useState(() => createConfirm())
  const [memberPendingDelete, setMemberPendingDelete] =
    useState<Member | null>(null)

  useEffect(() => {
    fetch('https://api.vietqr.io/v2/banks')
      .then((res) => res.json())
      .then((data) => {
        if (data && Array.isArray(data.data)) {
          setBanks(data.data)
        }
      })
      .catch(console.error)
  }, [])

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return teamMembers.filter((m) => {
      if (statusFilter === 'active' && m.status !== 'active') return false
      if (statusFilter === 'inactive' && m.status !== 'inactive') return false
      if (!q) return true
      return (
        (m.full_name || '').toLowerCase().includes(q) ||
        (m.email || '').toLowerCase().includes(q)
      )
    })
  }, [teamMembers, searchQuery, statusFilter])

  const activeCount = useMemo(
    () => teamMembers.filter((m) => m.status === 'active').length,
    [teamMembers],
  )
  const inactiveCount = teamMembers.length - activeCount

  const bankOptions = useMemo(() => {
    const opts = [
      { value: '__none__', label: 'None (Optional)' },
      ...banks.map((b) => ({
        value: b.shortName,
        label: `${b.shortName} — ${b.name}`,
      })),
    ]
    if (
      bankName !== '__none__' &&
      !opts.some((o) => o.value === bankName)
    ) {
      opts.push({ value: bankName, label: bankName })
    }
    return opts
  }, [banks, bankName])

  const openAdd = () => {
    setActiveMember(null)
    setFullName('')
    setEmail('')
    setPricingType('hourly')
    setHourlyRate('')
    setExchangeRate('25000')
    setFixedSalaryDisplay('')
    setEmploymentType('full_time')
    setBankName('__none__')
    setBankNumber('')
    setMemberStatus('active')
    setSelectedProjects([])
    setModalMode('add')
  }

  const openEdit = (member: Member) => {
    setActiveMember(member)
    setFullName(member.full_name || '')
    setEmail('')
    setPricingType(
      member.pricing_type === 'fixed' ? 'fixed' : 'hourly',
    )
    setHourlyRate(member.hourly_rate ? String(member.hourly_rate) : '')
    setExchangeRate(String(member.exchange_rate || 25000))
    setFixedSalaryDisplay(
      member.fixed_salary
        ? Number(member.fixed_salary).toLocaleString('vi-VN')
        : '',
    )
    setEmploymentType(member.employment_type || 'full_time')
    setBankName(member.bank_name || '__none__')
    setBankNumber(member.bank_number || '')
    setMemberStatus(member.status || 'active')
    setSelectedProjects(member.projects || [])
    setModalMode('edit')
  }

  const closeForm = () => {
    setModalMode(null)
    setActiveMember(null)
  }

  const handleFixedSalaryChange = (next: string) => {
    const raw = next.replace(/\D/g, '')
    setFixedSalaryDisplay(raw ? Number(raw).toLocaleString('vi-VN') : '')
  }

  const toggleProject = (projectId: string, checked: boolean) => {
    setSelectedProjects((prev) =>
      checked
        ? prev.includes(projectId)
          ? prev
          : [...prev, projectId]
        : prev.filter((id) => id !== projectId),
    )
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (isSubmitting) return

    const formData = new FormData(e.currentTarget)
    setIsSubmitting(true)
    const toastId = toast.loading(
      modalMode === 'add' ? 'Adding team member...' : 'Updating member...',
    )

    try {
      if (modalMode === 'add') {
        const result = await createMember(formData)
        if (result?.emailSent) {
          toast.success('Member added & invite email sent!', { id: toastId })
        } else {
          toast.success('Member added (copy invite link below)', {
            id: toastId,
          })
        }
        if (result?.inviteLink) {
          setInviteModal({
            title: `Invite Link for ${fullName.trim() || 'New Member'}`,
            link: result.inviteLink,
          })
        }
      } else if (activeMember) {
        await updateMember(activeMember.id, formData)
        toast.success('Member updated successfully', { id: toastId })
      }
      closeForm()
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to save member',
        { id: toastId },
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleGenerateResetLink = async (member: Member) => {
    if (!member.email) return
    const toastId = toast.loading(
      `Generating reset link for ${member.full_name}...`,
    )
    try {
      const { inviteLink } = await generateMemberInviteLink(member.email)
      toast.dismiss(toastId)
      setInviteModal({
        title: `Password Reset Link for ${member.full_name}`,
        link: inviteLink,
      })
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to generate link',
        { id: toastId },
      )
    }
  }

  const handleRequestDelete = async (member: Member) => {
    setMemberPendingDelete(member)
    const confirmed = await confirmDelete()
    if (!confirmed) return

    const formData = new FormData()
    formData.set('id', member.id)
    const toastId = toast.loading('Deleting member...')
    try {
      await deleteMember(formData)
      toast.success('Member removed from team', { id: toastId })
    } catch {
      toast.error('Failed to remove member', { id: toastId })
    } finally {
      setMemberPendingDelete(null)
    }
  }

  const handleCopyInviteLink = async () => {
    if (!inviteModal) return
    await navigator.clipboard.writeText(inviteModal.link)
    toast.success('Invite link copied!')
  }

  return (
    <div className="flex flex-col gap-6 pb-28">
      {/* Page Header */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-100">
            Team Management
          </h2>
          <p className="mt-0.5 text-sm text-slate-400">
            Oversee your team, rates, and payroll permissions.
          </p>
        </div>
        <GlassButton
          id="add-user-btn"
          type="button"
          material="tinted"
          size="md"
          icon={<PlusIcon />}
          className="bg-emerald-600 !text-white"
          onClick={openAdd}
        >
          Add Member
        </GlassButton>
      </header>

      {/* Summary Stats */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Team Size
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-100">
            {teamMembers.length}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Active
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-400">
            {activeCount}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Inactive
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-400">
            {inactiveCount}
          </p>
        </div>
      </section>

      {/* Filter & Search Row (40px md row) */}
      <div className="flex flex-wrap items-center gap-3">
        <GlassTabs
          aria-label="Filter team members by status"
          size="md"
          value={statusFilter}
          onValueChange={(v) => setStatusFilter(v as StatusFilter)}
          options={[
            { value: 'all', label: `All (${teamMembers.length})` },
            { value: 'active', label: `Active (${activeCount})` },
            { value: 'inactive', label: `Inactive (${inactiveCount})` },
          ]}
        />
        <GlassInput
          id="search-users"
          size="md"
          material="clear"
          start={<SearchIcon />}
          clearable
          clearLabel="Clear search"
          placeholder="Search by name or email..."
          value={searchQuery}
          onValueChange={setSearchQuery}
          className="min-w-[240px] flex-1"
        />
      </div>

      {/* Team Members Grid */}
      {filteredMembers.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-12 text-center">
          <UsersEmptyIcon />
          <div>
            <p className="text-sm font-medium text-slate-200">
              No team members found
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {searchQuery || statusFilter !== 'all'
                ? 'Try adjusting your search or status filter.'
                : 'Add your first team member to start tracking time and payroll.'}
            </p>
          </div>
          {!searchQuery && statusFilter === 'all' && (
            <GlassButton
              type="button"
              material="tinted"
              size="md"
              icon={<PlusIcon />}
              className="mt-1 bg-emerald-600 !text-white"
              onClick={openAdd}
            >
              Add Team Member
            </GlassButton>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredMembers.map((member, index) => (
            <MemberCard
              key={member.id}
              member={member}
              projectsList={projects}
              index={index}
              onEdit={openEdit}
              onResetLink={handleGenerateResetLink}
              onRequestDelete={handleRequestDelete}
            />
          ))}
        </div>
      )}

      {/* Add / Edit Member Dialog */}
      <GlassDialog
        open={modalMode !== null}
        onOpenChange={(open) => {
          if (!open) closeForm()
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>
            {modalMode === 'add' ? 'Add Team Member' : 'Edit Team Member'}
          </GlassDialogTitle>
          <GlassDialogDescription>
            {modalMode === 'add'
              ? 'Create a member account, compensation rate, and project access.'
              : 'Update member details, compensation rate, and project access.'}
          </GlassDialogDescription>

          <form
            onSubmit={handleSubmit}
            className="flex min-h-0 flex-col gap-3"
          >
            <div className="flex min-h-0 max-h-[58dvh] flex-col gap-3.5 overflow-y-auto pr-1">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="member-full-name"
                  className="text-xs font-semibold uppercase tracking-wider text-slate-400"
                >
                  Full Name
                </label>
                <GlassInput
                  id="member-full-name"
                  name="full_name"
                  size="md"
                  material="clear"
                  placeholder="Jane Doe"
                  value={fullName}
                  onValueChange={setFullName}
                  required
                  className="w-full"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="member-email"
                  className="text-xs font-semibold uppercase tracking-wider text-slate-400"
                >
                  Email{' '}
                  {modalMode === 'edit' && (
                    <span className="font-normal lowercase text-slate-500">
                      (optional)
                    </span>
                  )}
                </label>
                <GlassInput
                  id="member-email"
                  name="email"
                  type="email"
                  size="md"
                  material="clear"
                  placeholder={
                    modalMode === 'edit' && activeMember?.email
                      ? activeMember.email
                      : 'jane@example.com'
                  }
                  value={email}
                  onValueChange={setEmail}
                  required={modalMode === 'add'}
                  className="w-full"
                />
              </div>

              {activeMember?.role !== 'admin' && (
                <>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Pricing Type
                    </span>
                    <input type="hidden" name="pricing_type" value={pricingType} />
                    <GlassTabs
                      aria-label="Pricing type"
                      size="md"
                      value={pricingType}
                      onValueChange={(v) =>
                        setPricingType(v as 'hourly' | 'fixed')
                      }
                      options={[
                        { value: 'hourly', label: 'Hourly' },
                        { value: 'fixed', label: 'Fixed Salary' },
                      ]}
                    />
                  </div>

                  {pricingType === 'hourly' ? (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="member-hourly-rate"
                          className="text-xs font-semibold uppercase tracking-wider text-slate-400"
                        >
                          Hourly Rate ($)
                        </label>
                        <GlassInput
                          id="member-hourly-rate"
                          name="hourly_rate"
                          type="number"
                          size="md"
                          material="clear"
                          placeholder="30"
                          min="0"
                          step="1"
                          value={hourlyRate}
                          onValueChange={setHourlyRate}
                          required
                          className="w-full"
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="member-exchange-rate"
                          className="text-xs font-semibold uppercase tracking-wider text-slate-400"
                        >
                          Exchange Rate (VND)
                        </label>
                        <GlassInput
                          id="member-exchange-rate"
                          name="exchange_rate"
                          type="number"
                          size="md"
                          material="clear"
                          placeholder="25000"
                          min="0"
                          step="1"
                          value={exchangeRate}
                          onValueChange={setExchangeRate}
                          required
                          className="w-full"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="member-fixed-salary"
                        className="text-xs font-semibold uppercase tracking-wider text-slate-400"
                      >
                        Fixed Salary (VND/mo)
                      </label>
                      <GlassInput
                        id="member-fixed-salary"
                        type="text"
                        size="md"
                        material="clear"
                        placeholder="2,000,000"
                        value={fixedSalaryDisplay}
                        onValueChange={handleFixedSalaryChange}
                        required
                        className="w-full"
                      />
                      <input
                        type="hidden"
                        name="fixed_salary"
                        value={fixedSalaryDisplay.replace(/\D/g, '')}
                      />
                    </div>
                  )}

                  <GlassSelect
                    label="Employment Type"
                    name="employment_type"
                    value={employmentType}
                    onValueChange={(v) => setEmploymentType(v || 'full_time')}
                    options={[
                      { value: 'full_time', label: 'Full-time' },
                      { value: 'part_time', label: 'Part-time' },
                      { value: 'contractor', label: 'Contractor' },
                    ]}
                    className="w-full"
                  />
                </>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <input
                    type="hidden"
                    name="bank_name"
                    value={bankName === '__none__' ? '' : bankName}
                  />
                  <GlassSelect
                    label="Bank Name"
                    value={bankName}
                    onValueChange={(v) => setBankName(v || '__none__')}
                    placeholder="Select Bank (Optional)"
                    options={bankOptions}
                    className="w-full"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="member-bank-number"
                    className="text-sm font-medium text-neutral-900 dark:text-white"
                  >
                    Bank Number
                  </label>
                  <GlassInput
                    id="member-bank-number"
                    name="bank_number"
                    size="lg"
                    material="clear"
                    placeholder="0123456789"
                    value={bankNumber}
                    onValueChange={setBankNumber}
                    className="w-full"
                  />
                </div>
              </div>

              {modalMode === 'edit' && activeMember?.role !== 'admin' && (
                <GlassSelect
                  label="Status"
                  name="status"
                  value={memberStatus}
                  onValueChange={(v) => setMemberStatus(v || 'active')}
                  options={[
                    { value: 'active', label: 'Active' },
                    { value: 'inactive', label: 'Inactive' },
                  ]}
                  className="w-full"
                />
              )}

              {activeMember?.role !== 'admin' && (
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Assigned Projects
                  </span>
                  {selectedProjects.map((pid) => (
                    <input key={pid} type="hidden" name="projects" value={pid} />
                  ))}
                  {projects.length === 0 ? (
                    <p className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs text-slate-400">
                      No projects available.
                    </p>
                  ) : (
                    <div className="flex max-h-40 flex-col gap-2.5 overflow-y-auto rounded-xl border border-white/10 bg-white/[0.02] p-3">
                      {projects.map((p) => (
                        <Checkbox
                          key={p.id}
                          size="sm"
                          checked={selectedProjects.includes(p.id)}
                          onChange={(checked) => toggleProject(p.id, checked)}
                          label={p.name}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <GlassDialogFooter>
              <GlassDialogClose onClick={closeForm}>Cancel</GlassDialogClose>
              <GlassDialogClose
                variant="solid"
                type="submit"
                disabled={isSubmitting}
              >
                {isSubmitting
                  ? 'Saving...'
                  : modalMode === 'add'
                    ? 'Add Member'
                    : 'Save Changes'}
              </GlassDialogClose>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>

      {/* Invite / Reset Link Dialog */}
      <GlassDialog
        open={inviteModal !== null}
        onOpenChange={(open) => {
          if (!open) setInviteModal(null)
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>{inviteModal?.title}</GlassDialogTitle>
          <GlassDialogDescription>
            Copy and send this one-time link to the member so they can set their
            password.
          </GlassDialogDescription>
          <GlassInput
            size="md"
            material="clear"
            readOnly
            clearable={false}
            value={inviteModal?.link || ''}
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Invite link"
            className="w-full"
          />
          <GlassDialogFooter>
            <GlassDialogClose onClick={() => setInviteModal(null)}>
              Close
            </GlassDialogClose>
            <GlassDialogClose variant="solid" onClick={handleCopyInviteLink}>
              Copy Invite Link
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Delete Member Confirmation Alert */}
      <GlassDialog alert controller={confirmDelete.controller}>
        <GlassDialogContent>
          <GlassDialogTitle>Delete Team Member?</GlassDialogTitle>
          <GlassDialogDescription>
            Remove {memberPendingDelete?.full_name || 'this member'} from the
            team? Their account and profile will be permanently deleted.
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose>Cancel</GlassDialogClose>
            <GlassDialogClose variant="solid" value="confirm">
              Delete
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  )
}
