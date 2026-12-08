'use client'

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import styles from './page.module.css'
import {
  createMember,
  deleteMember,
  generateMemberInviteLink,
  toggleUserStatus,
  updateMember,
} from './actions'
import ModalOverlay from '@/components/ModalOverlay'

type Project = { id: string, name: string }
type Member = { id: string, full_name: string, email?: string, pricing_type?: string, hourly_rate: number, fixed_salary?: number, employment_type?: string, exchange_rate?: number, bank_name?: string, bank_number?: string, status: string, projects?: string[], role?: string }

function StatusToggleForm({ id, currentStatus }: { id: string; currentStatus: string }) {
  const active = currentStatus === 'active'

  const handleToggle = async (e: React.FormEvent) => {
    e.preventDefault()
    const toastId = toast.loading('Updating status...')
    try {
      await toggleUserStatus(id, currentStatus)
      toast.success(`User set to ${active ? 'Inactive' : 'Active'}`, { id: toastId })
    } catch (error) {
      toast.error('Failed to update status', { id: toastId })
    }
  }

  return (
    <form onSubmit={handleToggle} style={{ margin: 0 }}>
      <div className={styles.statusControl} style={{ margin: 0, gap: '6px' }}>
        <span className={styles.statusLabel}>
          {active ? 'Active' : 'Inactive'}
        </span>
        <button
          type="submit"
          role="switch"
          aria-checked={active}
          className={`${styles.toggle} ${active ? styles.toggleOn : ''}`}
          id={`toggle-status-${id}`}
        >
          <span className={styles.toggleKnob} />
        </button>
      </div>
    </form>
  )
}

function MemberCard({ member, projectsList, onEdit, onResetLink, AVATAR_COLORS, index }: { member: Member, projectsList: Project[], onEdit: (m: Member, assignedNames: string) => void, onResetLink: (m: Member) => void, AVATAR_COLORS: string[], index: number }) {
  const initials = (member.full_name || 'U').split(' ').map((n: string) => n[0]).join('').substring(0, 2)
  const assignedProjects = projectsList.filter(p => (member.projects || []).includes(p.id))
  const assignedNames = assignedProjects.map(p => p.name).join(', ')

  const handleDelete = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!confirm(`Delete team member "${member.full_name}"?`)) return
    
    const formData = new FormData(e.currentTarget)
    const toastId = toast.loading('Deleting member...')
    
    try {
      await deleteMember(formData)
      toast.success('Member removed from team', { id: toastId })
    } catch (error) {
      toast.error('Failed to remove member', { id: toastId })
    }
  }

  return (
    <div className={`glass-card ${styles.memberCard}`} id={`member-${member.id}`}>
      {/* Card Header: Avatar + Info */}
      <div className={styles.cardHeader} style={{ position: 'relative' }}>
        <div
          className={styles.avatar}
          style={{ background: AVATAR_COLORS[index % AVATAR_COLORS.length] }}
        >
          <span>{initials}</span>
        </div>
        <div className={styles.memberInfo}>
          <h3 className={styles.memberName} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {member.full_name || 'Unknown User'}
            <span style={{ 
              fontSize: '0.65rem', padding: '2px 8px', borderRadius: '100px', 
              background: member.role === 'admin' ? 'rgba(59, 130, 246, 0.15)' : 'rgba(255, 255, 255, 0.1)', 
              color: member.role === 'admin' ? '#60A5FA' : '#cbd5e1', 
              fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase' 
            }}>
              {member.role || 'user'}
            </span>
            {member.employment_type === 'part_time' && (
              <span style={{ 
                fontSize: '0.65rem', padding: '2px 8px', borderRadius: '100px', 
                background: 'rgba(234, 179, 8, 0.15)', 
                color: '#FACC15', 
                fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase' 
              }}>
                Part-Time
              </span>
            )}
            {member.employment_type === 'full_time' && (
              <span style={{ 
                fontSize: '0.65rem', padding: '2px 8px', borderRadius: '100px', 
                background: 'rgba(52, 211, 153, 0.15)', 
                color: '#34D399', 
                fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase' 
              }}>
                Full-Time
              </span>
            )}
          </h3>
          <p className={styles.memberRole} style={{ margin: '2px 0 0 0' }}>{member.email || 'No email associated'}</p>
        </div>
        {member.role !== 'admin' && (
          <div style={{ marginLeft: 'auto' }}>
            <StatusToggleForm id={member.id} currentStatus={member.status} />
          </div>
        )}
      </div>

      {/* Rate & Projects Setup */}
      {member.role !== 'admin' && (
        <div className={styles.cardDetails} style={{ marginBottom: 'auto' }}>
          <div style={{ display: 'flex', gap: 'var(--space-4)' }}>
            <div className={styles.detailItem} style={{ flex: 1, flexDirection: 'column', alignItems: 'flex-start', gap: '4px' }}>
              <span className={styles.detailLabel}>{member.pricing_type === 'fixed' ? 'Fixed Salary' : 'Hourly Rate'}</span>
              <span className={styles.detailRate}>
                {member.pricing_type === 'fixed'
                  ? `₫${(member.fixed_salary || 0).toLocaleString('vi-VN')}/mo`
                  : `$${member.hourly_rate || 0}/hr`}
              </span>
            </div>
            <div className={styles.detailItem} style={{ flex: 1, flexDirection: 'column', alignItems: 'flex-start', gap: '4px' }}>
              <span className={styles.detailLabel}>Exchange Rate</span>
              <span className={styles.detailValue} style={{ fontSize: '0.85rem' }}>
                {new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(member.exchange_rate || 25000)}
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 'var(--space-4)', marginTop: 'var(--space-2)' }}>
            <div className={styles.detailItem} style={{ flex: 1, flexDirection: 'column', alignItems: 'flex-start', gap: '4px' }}>
              <span className={styles.detailLabel}>Bank Name</span>
              <span className={styles.detailValue} style={{ fontSize: '0.85rem' }}>{member.bank_name || 'Not set'}</span>
            </div>
            <div className={styles.detailItem} style={{ flex: 1, flexDirection: 'column', alignItems: 'flex-start', gap: '4px' }}>
              <span className={styles.detailLabel}>Bank Number</span>
              <span className={styles.detailValue} style={{ fontSize: '0.85rem' }}>{member.bank_number || 'Not set'}</span>
            </div>
          </div>
          <div className={styles.detailItem} style={{ marginTop: 'var(--space-2)', flexDirection: 'column', alignItems: 'flex-start', gap: '8px' }}>
            <span className={styles.detailLabel}>Assigned Projects</span>
            {assignedProjects.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {assignedProjects.map(p => (
                  <span key={p.id} style={{
                    fontSize: '0.7rem',
                    padding: '2px 8px',
                    borderRadius: '100px',
                    background: 'rgba(255,255,255,0.05)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    color: '#e2e8f0',
                    whiteSpace: 'nowrap'
                  }}>
                    {p.name}
                  </span>
                ))}
              </div>
            ) : (
              <span className={styles.detailValue} style={{ fontSize: '0.85rem', color: 'var(--on-surface-variant)' }}>None</span>
            )}
          </div>
        </div>
      )}

      {/* Status Toggle & Actions */}
      <div className={styles.cardFooter} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)', marginTop: 'var(--space-5)' }}>
        <div style={{ display: 'flex', gap: '8px', width: '100%' }}>
            <button onClick={() => onEdit(member, assignedNames)} className="btn btn-ghost btn-sm" style={{ flex: 1, minHeight: '36px', background: 'rgba(255,255,255,0.05)' }}>Edit</button>
            {member.email && (
              <button
                type="button"
                onClick={() => onResetLink(member)}
                className="btn btn-ghost btn-sm"
                style={{ flex: 1, minHeight: '36px', background: 'rgba(129, 140, 248, 0.1)', color: 'var(--primary)' }}
                title="Generate invite / password reset link"
              >
                Reset Link
              </button>
            )}
            <form onSubmit={handleDelete} style={{ flex: 1, margin: 0 }}>
                <input type="hidden" name="id" value={member.id} />
                <button type="submit" className="btn btn-ghost btn-sm" style={{ width: '100%', minHeight: '36px', background: 'rgba(239, 68, 68, 0.1)', color: '#EF4444' }}>
                    Delete
                </button>
            </form>
        </div>
      </div>
    </div>
  )
}

export default function TeamClient({ teamMembers, projects }: { teamMembers: Member[], projects: Project[] }) {
  const [modalMode, setModalMode] = useState<'add' | 'edit' | null>(null)
  const [activeMember, setActiveMember] = useState<Member | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [pricingType, setPricingType] = useState<'hourly' | 'fixed'>('hourly')
  const [inviteModal, setInviteModal] = useState<{ title: string; link: string } | null>(null)
  const [banks, setBanks] = useState<{ id: number, name: string, code: string, bin: string, shortName: string }[]>([])

  useEffect(() => {
    fetch('https://api.vietqr.io/v2/banks')
      .then(res => res.json())
      .then(data => {
        if (data && data.data) {
          setBanks(data.data)
        }
      })
      .catch(console.error)
  }, [])

  const filteredMembers = teamMembers.filter(m => 
    (m.full_name || '').toLowerCase().includes(searchQuery.toLowerCase()) || 
    (m.email || '').toLowerCase().includes(searchQuery.toLowerCase())
  )

  const activeCount = teamMembers.filter(m => m.status === 'active').length

  const AVATAR_COLORS = [
    'linear-gradient(135deg, var(--primary) 0%, #6366f1 100%)',
    'linear-gradient(135deg, var(--secondary) 0%, #8b5cf6 100%)',
    'linear-gradient(135deg, var(--tertiary) 0%, #16a34a 100%)',
    'linear-gradient(135deg, var(--error) 0%, #e11d48 100%)',
    'linear-gradient(135deg, var(--warning) 0%, #d97706 100%)',
  ]

  const closeForm = () => {
    setModalMode(null)
    setActiveMember(null)
    setPricingType('hourly')
  }

  const openEdit = (member: Member) => {
    setActiveMember(member)
    setModalMode('edit')
    setPricingType((member.pricing_type as 'hourly' | 'fixed') || 'hourly')
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    const toastId = toast.loading(modalMode === 'add' ? 'Adding team member...' : 'Updating member...')
    
    try {
      if (modalMode === 'add') {
        const result = await createMember(formData)
        if (result?.emailSent) {
          toast.success('Member added & invite email sent!', { id: toastId })
        } else {
          toast.success('Member added (copy invite link below)', { id: toastId })
        }
        if (result?.inviteLink) {
          setInviteModal({
            title: `Invite Link for ${String(formData.get('full_name') || 'New Member')}`,
            link: result.inviteLink,
          })
        }
      } else {
        await updateMember(activeMember!.id, formData)
        toast.success('Member updated successfully', { id: toastId })
      }
      closeForm()
    } catch (error: any) {
      toast.error(error.message || 'Failed to save member', { id: toastId })
    }
  }

  const handleGenerateResetLink = async (member: Member) => {
    if (!member.email) return
    const toastId = toast.loading(`Generating reset link for ${member.full_name}...`)
    try {
      const { inviteLink } = await generateMemberInviteLink(member.email)
      toast.dismiss(toastId)
      setInviteModal({
        title: `Password Reset Link for ${member.full_name}`,
        link: inviteLink,
      })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate link', { id: toastId })
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)', paddingBottom: '100px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-6)' }} className="animate-fade-in-up">
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0 }}>Management</h2>
          <p className="text-muted" style={{ fontSize: '0.875rem', margin: '2px 0 0 0' }}>Oversee your team and payroll permissions.</p>
        </div>
        <button onClick={() => setModalMode('add')} className="btn btn-primary" style={{ display: 'flex', gap: '8px', minHeight: '40px', padding: '0 16px' }} id="add-user-btn">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          Add User
        </button>
      </div>

      {/* Summary Stats */}
      <div className={`${styles.statsRow} animate-fade-in-up delay-1`}>
        <div className={`glass-card ${styles.miniStat}`}>
          <p className="stat-label">Team Size</p>
          <p className="stat-value accent">{teamMembers.length}</p>
        </div>
        <div className={`glass-card ${styles.miniStat}`}>
          <p className="stat-label">Active</p>
          <p className="stat-value" style={{ color: 'var(--tertiary)' }}>{activeCount}</p>
        </div>
      </div>

      {/* Search */}
      <div className={`${styles.searchWrapper} animate-fade-in-up delay-2`}>
        <svg className={styles.searchIcon} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          id="search-users"
          type="text"
          className={`input-field ${styles.searchInput}`}
          placeholder="Search team members by name or email..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      {/* Team Members List */}
      <div className={`${styles.membersList} animate-fade-in-up delay-3`}>
        {filteredMembers.length === 0 ? (
          <div className="glass-card" style={{ padding: 'var(--space-8)', textAlign: 'center', gridColumn: '1 / -1' }}>
            <p className="text-muted" style={{ marginBottom: 'var(--space-4)' }}>No team members found.</p>
            {!searchQuery && <button onClick={() => setModalMode('add')} className="btn btn-primary">Add Team Member</button>}
          </div>
        ) : (
          filteredMembers.map((member, index) => (
            <MemberCard
              key={member.id}
              member={member}
              projectsList={projects}
              onEdit={openEdit}
              onResetLink={handleGenerateResetLink}
              AVATAR_COLORS={AVATAR_COLORS}
              index={index}
            />
          ))
        )}
      </div>

      {/* Editor Modal */}
      {modalMode && (
        <ModalOverlay onClose={closeForm}>
          <div style={{
            background: '#0F172A',
            width: '100%',
            maxWidth: '480px',
            borderRadius: '24px',
            padding: 'var(--space-6)',
            boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
            maxHeight: '85vh',
            overflowY: 'auto',
          }} className="animate-fade-in-up">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-5)' }}>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 700 }}>{modalMode === 'add' ? 'Add Team Member' : 'Edit Team Member'}</h3>
              <button type="button" onClick={closeForm} className="btn-icon">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
              </button>
            </div>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
              <div>
                <label className="input-label" style={{ marginBottom: '8px', display: 'block' }}>FULL NAME</label>
                <input type="text" name="full_name" defaultValue={activeMember?.full_name || ''} className="input-field" placeholder="Jane Doe" required style={{ width: '100%', background: 'rgba(255,255,255,0.05)', padding: '12px 16px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)' }} />
              </div>
              
              <div>
                <label className="input-label" style={{ marginBottom: '8px', display: 'block' }}>EMAIL {modalMode === 'edit' && <span style={{ opacity: 0.5}}>(Optional)</span>}</label>
                <input type="email" name="email" className="input-field" placeholder="jane@example.com" required={modalMode === 'add'} style={{ width: '100%', background: 'rgba(255,255,255,0.05)', padding: '12px 16px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)' }} />
              </div>
              
              {activeMember?.role !== 'admin' && (
                <>
                  <div>
                    <label className="input-label" style={{ marginBottom: '8px', display: 'block' }}>PRICING TYPE</label>
                    <input type="hidden" name="pricing_type" value={pricingType} />
                    <div style={{ display: 'flex', gap: '4px', background: 'rgba(255,255,255,0.05)', borderRadius: '12px', padding: '4px' }}>
                      <button type="button" onClick={() => setPricingType('hourly')} style={{ flex: 1, padding: '8px 16px', borderRadius: '10px', border: 'none', background: pricingType === 'hourly' ? 'var(--primary-container)' : 'transparent', color: '#fff', fontWeight: 600, fontSize: '0.9rem', cursor: 'pointer', transition: 'all 0.2s' }}>Hourly</button>
                      <button type="button" onClick={() => setPricingType('fixed')} style={{ flex: 1, padding: '8px 16px', borderRadius: '10px', border: 'none', background: pricingType === 'fixed' ? 'var(--primary-container)' : 'transparent', color: '#fff', fontWeight: 600, fontSize: '0.9rem', cursor: 'pointer', transition: 'all 0.2s' }}>Fixed Salary</button>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 'var(--space-4)' }}>
                    <div style={{ flex: 1 }}>
                      {pricingType === 'hourly' ? (
                        <>
                          <label className="input-label" style={{ marginBottom: '8px', display: 'block' }}>HOURLY RATE ($)</label>
                          <input type="number" name="hourly_rate" defaultValue={activeMember?.hourly_rate || ''} className="input-field" placeholder="30" min="0" step="1" required style={{ width: '100%', background: 'rgba(255,255,255,0.05)', padding: '12px 16px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)' }} />
                        </>
                      ) : (
                        <>
                          <label className="input-label" style={{ marginBottom: '8px', display: 'block' }}>FIXED SALARY (VND/mo)</label>
                          <CurrencyInput key={activeMember?.id || 'new'} name="fixed_salary" defaultValue={activeMember?.fixed_salary || ''} placeholder="2,000,000" />
                        </>
                      )}
                    </div>
                    {pricingType === 'hourly' && (
                      <div style={{ flex: 1 }}>
                        <label className="input-label" style={{ marginBottom: '8px', display: 'block' }}>EXCHANGE RATE (VND)</label>
                        <input type="number" name="exchange_rate" defaultValue={activeMember?.exchange_rate || 25000} className="input-field" placeholder="25000" min="0" step="1" required style={{ width: '100%', background: 'rgba(255,255,255,0.05)', padding: '12px 16px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)' }} />
                      </div>
                    )}
                  </div>
                  
                  <div>
                    <label className="input-label" style={{ marginBottom: '8px', display: 'block' }}>EMPLOYMENT TYPE</label>
                    <select name="employment_type" defaultValue={activeMember?.employment_type || 'full_time'} className="input-field" style={{ width: '100%', background: 'rgba(255,255,255,0.05)', padding: '12px 16px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', appearance: 'none' }}>
                      <option value="full_time">Full-time</option>
                      <option value="part_time">Part-time</option>
                    </select>
                  </div>
                </>
              )}

              <div style={{ display: 'flex', gap: 'var(--space-4)' }}>
                <div style={{ flex: 1 }}>
                  <label className="input-label" style={{ marginBottom: '8px', display: 'block' }}>BANK NAME</label>
                  <select name="bank_name" defaultValue={activeMember?.bank_name || ''} className="input-field" style={{ width: '100%', background: 'rgba(255,255,255,0.05)', padding: '12px 16px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)', color: '#fff' }}>
                    <option value="" style={{ color: '#000' }}>Select Bank (Optional)</option>
                    {banks.map(b => (
                      <option key={b.bin} value={b.shortName} style={{ color: '#000' }}>{b.shortName} - {b.name}</option>
                    ))}
                  </select>
                </div>
                <div style={{ flex: 1 }}>
                  <label className="input-label" style={{ marginBottom: '8px', display: 'block' }}>BANK NUMBER</label>
                  <input type="text" name="bank_number" defaultValue={activeMember?.bank_number || ''} className="input-field" placeholder="0123456789" style={{ width: '100%', background: 'rgba(255,255,255,0.05)', padding: '12px 16px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)' }} />
                </div>
              </div>
              
              {modalMode === 'edit' && activeMember?.role !== 'admin' && (
                <div>
                  <label className="input-label" style={{ marginBottom: '8px', display: 'block' }}>STATUS</label>
                  <select name="status" defaultValue={activeMember?.status || 'active'} className="input-field" style={{ width: '100%', background: 'rgba(255,255,255,0.05)', padding: '12px 16px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', appearance: 'none' }}>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              )}

              {activeMember?.role !== 'admin' && (
                <div>
                  <label className="input-label" style={{ marginBottom: '8px', display: 'block' }}>ASSIGNED PROJECTS (Multi-select)</label>
                  <select 
                     name="projects" 
                     multiple 
                     defaultValue={activeMember?.projects || []} 
                     className="input-field" 
                     style={{ width: '100%', background: 'rgba(255,255,255,0.05)', padding: '12px 16px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', minHeight: '120px' }}>
                    {projects.map((p) => (
                        <option key={p.id} value={p.id} style={{ padding: '8px' }}>{p.name}</option>
                    ))}
                  </select>
                  <p className="text-muted" style={{ fontSize: '0.75rem', marginTop: '6px' }}>Hold Ctrl (Cmd on Mac) to select multiple</p>
                </div>
              )}

              <div style={{ display: 'flex', gap: 'var(--space-3)', marginTop: 'var(--space-2)' }}>
                <button type="button" onClick={closeForm} className="btn btn-secondary" style={{ flex: 1 }}>Cancel</button>
                <button type="submit" className="btn btn-primary" style={{ flex: 2 }}>{modalMode === 'add' ? 'Add Member' : 'Save Changes'}</button>
              </div>
            </form>
          </div>
        </ModalOverlay>
      )}

      {inviteModal && (
        <ModalOverlay onClose={() => setInviteModal(null)}>
          <div
            style={{
              background: '#0F172A',
              width: '100%',
              maxWidth: '480px',
              borderRadius: '20px',
              padding: 'var(--space-6)',
              boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>{inviteModal.title}</h3>
            <p className="text-muted" style={{ margin: 0, fontSize: '0.82rem' }}>
              Copy and send this one-time link to the member so they can set their password.
            </p>
            <input
              type="text"
              readOnly
              value={inviteModal.link}
              onFocus={(e) => e.currentTarget.select()}
              style={{
                width: '100%',
                background: 'rgba(255,255,255,0.05)',
                padding: '10px 12px',
                borderRadius: '10px',
                border: '1px solid rgba(255,255,255,0.12)',
                color: '#f1f5f9',
                fontSize: '0.78rem',
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setInviteModal(null)}>
                Close
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  await navigator.clipboard.writeText(inviteModal.link)
                  toast.success('Invite link copied!')
                }}
              >
                Copy Invite Link
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}
    </div>
  )
}

function CurrencyInput({ name, defaultValue, placeholder }: { name: string, defaultValue: string | number, placeholder: string }) {
  // Use React.useState since we might not have useState imported natively if not at top
  const [val, setVal] = useState(defaultValue ? Number(defaultValue).toLocaleString('vi-VN') : '')
  
  return (
    <>
      <input 
        type="text" 
        value={val} 
        onChange={(e) => {
          const raw = e.target.value.replace(/\D/g, '')
          setVal(raw ? Number(raw).toLocaleString('vi-VN') : '')
        }} 
        className="input-field" 
        placeholder={placeholder} 
        required 
        style={{ width: '100%', background: 'rgba(255,255,255,0.05)', padding: '12px 16px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)' }} 
      />
      <input type="hidden" name={name} value={val.replace(/\D/g, '')} />
    </>
  )
}
