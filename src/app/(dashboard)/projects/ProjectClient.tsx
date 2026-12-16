'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassTabs,
} from '@/components/liquid-glass'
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
  createProject,
  deleteProject,
  toggleProjectStatus,
  updateProject,
} from './actions'

type Project = {
  id: string
  name: string
  description: string
  pricing_type: string
  rate: number
  fixed_price: number
  exchange_rate: number
  status: string
  actualHours: number
  totalRevenue: number
  totalPaid: number
  totalProfit: number
}

type GlobalStats = {
  totalRevenue: number
  totalPaid: number
  totalProfit: number
  totalHours: number
}

type StatusFilter = 'all' | 'active' | 'completed'

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  )
}

function MoreHorizontalIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
      <circle cx="5" cy="12" r="1" />
    </svg>
  )
}

function formatVnd(amount: number): string {
  return `₫${Math.round(amount).toLocaleString('vi-VN')}`
}

export default function ProjectClient({
  projects,
  globalStats,
}: {
  projects: Project[]
  globalStats: GlobalStats
}) {
  const [modalMode, setModalMode] = useState<'add' | 'edit' | null>(null)
  const [activeProject, setActiveProject] = useState<Project | null>(null)
  const [pricingType, setPricingType] = useState<'hourly' | 'fixed'>('hourly')
  const [statusValue, setStatusValue] = useState<'active' | 'completed'>('active')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [confirmDelete] = useState(createConfirm)
  const [pendingDeleteProject, setPendingDeleteProject] = useState<Project | null>(null)

  const activeProjects = useMemo(
    () => projects.filter((p) => p.status === 'active'),
    [projects]
  )
  const completedProjects = useMemo(
    () => projects.filter((p) => p.status === 'completed'),
    [projects]
  )

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false
      if (!q) return true
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      )
    })
  }, [projects, statusFilter, searchQuery])

  const openAdd = () => {
    setActiveProject(null)
    setPricingType('hourly')
    setStatusValue('active')
    setModalMode('add')
  }

  const openEdit = (project: Project) => {
    setActiveProject(project)
    setPricingType((project.pricing_type as 'hourly' | 'fixed') || 'hourly')
    setStatusValue(project.status === 'completed' ? 'completed' : 'active')
    setModalMode('edit')
  }

  const closeForm = () => {
    setModalMode(null)
    setActiveProject(null)
    setPricingType('hourly')
    setStatusValue('active')
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (isSaving) return
    const formData = new FormData(e.currentTarget)
    const toastId = toast.loading(
      modalMode === 'add' ? 'Creating project...' : 'Updating project...'
    )
    setIsSaving(true)

    try {
      if (modalMode === 'add') {
        await createProject(formData)
        toast.success('Project created successfully', { id: toastId })
      } else {
        await updateProject(activeProject!.id, formData)
        toast.success('Project updated successfully', { id: toastId })
      }
      closeForm()
    } catch {
      toast.error('Failed to save project', { id: toastId })
    } finally {
      setIsSaving(false)
    }
  }

  const handleDeleteProject = async (project: Project) => {
    setPendingDeleteProject(project)
    const confirmed = await confirmDelete()
    setPendingDeleteProject(null)
    if (!confirmed) return

    const formData = new FormData()
    formData.set('id', project.id)
    const toastId = toast.loading('Deleting project...')

    try {
      await deleteProject(formData)
      toast.success('Project deleted successfully', { id: toastId })
    } catch {
      toast.error('Failed to delete project', { id: toastId })
    }
  }

  const handleToggleStatus = async (project: Project) => {
    const toastId = toast.loading('Updating status...')
    try {
      await toggleProjectStatus(project.id, project.status)
      toast.success(
        `Project marked as ${project.status === 'active' ? 'Done' : 'Active'}`,
        { id: toastId }
      )
    } catch {
      toast.error('Failed to update status', { id: toastId })
    }
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Projects</h1>
          <p className="mt-1 text-sm text-white/60">
            Track progress and profitability across client work.
          </p>
        </div>
        <GlassButton
          type="button"
          material="tinted"
          size="md"
          className="bg-emerald-600 !text-white"
          icon={<PlusIcon />}
          onClick={openAdd}
        >
          New Project
        </GlassButton>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-white/55">
            Active Projects
          </p>
          <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-sky-400">
            {activeProjects.length}
          </p>
          <p className="mt-0.5 text-xs text-white/45">
            {completedProjects.length} completed
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-white/55">
            Total Revenue
          </p>
          <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-emerald-400">
            {formatVnd(globalStats?.totalRevenue || 0)}
          </p>
          <p className="mt-0.5 text-xs text-white/45">
            {(globalStats?.totalHours || 0).toFixed(1)}h logged
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-white/55">
            Total Paid
          </p>
          <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-amber-400">
            {formatVnd(globalStats?.totalPaid || 0)}
          </p>
          <p className="mt-0.5 text-xs text-white/45">Team payouts</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-white/55">
            Net Profit
          </p>
          <p
            className={`mt-1.5 text-2xl font-extrabold tabular-nums ${
              (globalStats?.totalProfit || 0) >= 0
                ? 'text-violet-400'
                : 'text-rose-400'
            }`}
          >
            {formatVnd(globalStats?.totalProfit || 0)}
          </p>
          <p className="mt-0.5 text-xs text-white/45">Revenue minus paid</p>
        </div>
      </div>

      {/* Filter & Search Bar (40px md row) */}
      {projects.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <GlassTabs
            aria-label="Filter projects by status"
            size="md"
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v as StatusFilter)}
            options={[
              { value: 'all', label: `All (${projects.length})` },
              { value: 'active', label: `Active (${activeProjects.length})` },
              { value: 'completed', label: `Done (${completedProjects.length})` },
            ]}
          />
          <GlassInput
            size="md"
            value={searchQuery}
            onValueChange={setSearchQuery}
            placeholder="Search projects..."
            aria-label="Search projects"
            clearLabel="Clear search"
            start={<SearchIcon />}
            className="w-full sm:w-64"
          />
        </div>
      )}

      {/* Projects Grid */}
      {projects.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-10 text-center">
          <p className="text-sm text-white/60">No projects created yet.</p>
          <GlassButton
            type="button"
            material="tinted"
            size="md"
            className="bg-indigo-600 !text-white"
            icon={<PlusIcon />}
            onClick={openAdd}
          >
            Create First Project
          </GlassButton>
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
          <p className="text-sm text-white/60">
            No projects match your current filter.
          </p>
          <GlassButton
            type="button"
            material="clear"
            size="md"
            onClick={() => {
              setStatusFilter('all')
              setSearchQuery('')
            }}
          >
            Reset Filters
          </GlassButton>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredProjects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              onEdit={openEdit}
              onToggleStatus={handleToggleStatus}
              onDelete={handleDeleteProject}
            />
          ))}
        </div>
      )}

      {/* Add / Edit Project Dialog */}
      <GlassDialog
        open={modalMode !== null}
        onOpenChange={(open) => {
          if (!open) closeForm()
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>
            {modalMode === 'add' ? 'New Project' : 'Edit Project'}
          </GlassDialogTitle>
          <GlassDialogDescription>
            {modalMode === 'add'
              ? 'Set up billing rate and currency for client work.'
              : 'Update project details, pricing, and status.'}
          </GlassDialogDescription>

          <form
            key={activeProject?.id || modalMode || 'form'}
            onSubmit={handleSubmit}
            className="flex min-h-0 flex-col gap-3.5"
          >
            <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-0.5 py-0.5">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="project-name"
                  className="text-xs font-medium text-white/70"
                >
                  Project Name
                </label>
                <GlassInput
                  id="project-name"
                  name="name"
                  size="md"
                  defaultValue={activeProject?.name || ''}
                  placeholder="e.g. Website Redesign"
                  required
                  className="w-full"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="project-description"
                  className="text-xs font-medium text-white/70"
                >
                  Description
                </label>
                <GlassInput
                  id="project-description"
                  name="description"
                  size="md"
                  defaultValue={activeProject?.description || ''}
                  placeholder="Short description..."
                  className="w-full"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-white/70">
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
                    { value: 'fixed', label: 'Fixed Price' },
                  ]}
                  className="w-full"
                />
              </div>

              {pricingType === 'hourly' ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="project-rate"
                      className="text-xs font-medium text-white/70"
                    >
                      Hourly Rate
                    </label>
                    <GlassInput
                      id="project-rate"
                      type="number"
                      name="rate"
                      size="md"
                      defaultValue={
                        activeProject?.rate !== undefined
                          ? String(activeProject.rate)
                          : ''
                      }
                      placeholder="50"
                      min="0"
                      step="1"
                      required
                      start="$"
                      end="/h"
                      clearable={false}
                      className="w-full"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="project-xrate"
                      className="text-xs font-medium text-white/70"
                    >
                      Exchange Rate
                    </label>
                    <GlassInput
                      id="project-xrate"
                      type="number"
                      name="exchange_rate"
                      size="md"
                      defaultValue={String(
                        activeProject?.exchange_rate || 25000
                      )}
                      placeholder="25000"
                      min="1"
                      step="1"
                      required
                      end="₫"
                      clearable={false}
                      className="w-full"
                    />
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="project-fixed-price"
                    className="text-xs font-medium text-white/70"
                  >
                    Fixed Price (VND)
                  </label>
                  <CurrencyInput
                    id="project-fixed-price"
                    name="fixed_price"
                    defaultValue={activeProject?.fixed_price || ''}
                    placeholder="5,000,000"
                  />
                </div>
              )}

              <GlassSelect
                label="Status"
                name="status"
                value={statusValue}
                onValueChange={(v) =>
                  setStatusValue((v as 'active' | 'completed') || 'active')
                }
                options={[
                  { value: 'active', label: 'Active' },
                  { value: 'completed', label: 'Completed' },
                ]}
                className="w-full"
              />
            </div>

            <GlassDialogFooter>
              <GlassDialogClose onClick={closeForm}>Cancel</GlassDialogClose>
              <GlassDialogClose
                type="submit"
                variant="solid"
                disabled={isSaving}
              >
                {isSaving ? 'Saving…' : 'Save Project'}
              </GlassDialogClose>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>

      {/* Delete Confirmation Alert Dialog */}
      <GlassDialog alert controller={confirmDelete.controller}>
        <GlassDialogContent>
          <GlassDialogTitle>
            Delete “{pendingDeleteProject?.name || 'Project'}”?
          </GlassDialogTitle>
          <GlassDialogDescription>
            This project will be permanently removed. Existing time entries will
            remain.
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

function ProjectCard({
  project,
  onEdit,
  onToggleStatus,
  onDelete,
}: {
  project: Project
  onEdit: (p: Project) => void
  onToggleStatus: (p: Project) => void
  onDelete: (p: Project) => void
}) {
  const isCompleted = project.status === 'completed'

  return (
    <article className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5 transition-colors hover:border-white/15 hover:bg-white/[0.04]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-lg font-bold text-white">
              {project.name}
            </h2>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                isCompleted
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-sky-500/15 text-sky-300'
              }`}
            >
              {isCompleted ? 'Done' : 'Active'}
            </span>
            {project.pricing_type === 'fixed' ? (
              <span className="inline-flex items-center rounded-full bg-violet-500/15 px-2.5 py-0.5 text-xs font-semibold text-violet-300">
                Fixed · {formatVnd(project.fixed_price || 0)}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full bg-white/[0.06] px-2.5 py-0.5 text-xs font-medium text-white/70">
                ${project.rate || 0}/h
              </span>
            )}
          </div>
          <p className="mt-1 line-clamp-2 text-sm text-white/60">
            {project.description || 'No description'}
          </p>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
            Hours
          </p>
          <p className="mt-0.5 text-base font-bold tabular-nums text-white">
            {(project.actualHours || 0).toFixed(1)}h
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
            Revenue
          </p>
          <p className="mt-0.5 text-base font-bold tabular-nums text-emerald-400">
            {formatVnd(project.totalRevenue)}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
            Paid
          </p>
          <p className="mt-0.5 text-base font-bold tabular-nums text-amber-400">
            {formatVnd(project.totalPaid)}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
            Profit
          </p>
          <p
            className={`mt-0.5 text-base font-bold tabular-nums ${
              project.totalProfit >= 0 ? 'text-violet-400' : 'text-rose-400'
            }`}
          >
            {formatVnd(project.totalProfit)}
          </p>
        </div>
      </div>

      {/* Actions */}
      <div className="mt-auto flex items-center justify-end pt-1">
        <GlassDropdownMenu>
          <GlassButtonGroup
            aria-label={`Actions for ${project.name}`}
            material="clear"
            size="md"
          >
            <GlassButtonGroupItem onClick={() => onEdit(project)}>
              Edit
            </GlassButtonGroupItem>
            <GlassButtonGroupSeparator />
            <GlassButtonGroupItem onClick={() => onToggleStatus(project)}>
              {isCompleted ? 'Reopen' : 'Mark Done'}
            </GlassButtonGroupItem>
            <GlassButtonGroupSeparator />
            <GlassDropdownMenuTrigger asChild>
              <GlassButtonGroupItem aria-label={`More actions for ${project.name}`}>
                <MoreHorizontalIcon />
              </GlassButtonGroupItem>
            </GlassDropdownMenuTrigger>
          </GlassButtonGroup>

          <GlassDropdownMenuContent align="end">
            <GlassDropdownMenuItem
              destructive
              onSelect={() => onDelete(project)}
            >
              Delete Project
            </GlassDropdownMenuItem>
          </GlassDropdownMenuContent>
        </GlassDropdownMenu>
      </div>
    </article>
  )
}

function CurrencyInput({
  id,
  name,
  defaultValue,
  placeholder,
}: {
  id?: string
  name: string
  defaultValue: string | number
  placeholder: string
}) {
  const [val, setVal] = useState(
    defaultValue ? Number(defaultValue).toLocaleString('vi-VN') : ''
  )

  return (
    <>
      <GlassInput
        id={id}
        type="text"
        inputMode="numeric"
        size="md"
        value={val}
        onValueChange={(next) => {
          const raw = next.replace(/\D/g, '')
          setVal(raw ? Number(raw).toLocaleString('vi-VN') : '')
        }}
        placeholder={placeholder}
        required
        end="₫"
        clearable={false}
        className="w-full"
      />
      <input type="hidden" name={name} value={val.replace(/\D/g, '')} />
    </>
  )
}
