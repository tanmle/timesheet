import type { AuditView } from '../ipc'

export function ActivityModal({ audit, onClose }: { audit: AuditView[]; onClose: () => void }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="glass-card modal-box" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: '1.05rem' }}>Share &amp; Copy Activity</h3>
          <button className="btn btn-ghost" style={{ padding: '4px 8px' }} onClick={onClose}>
            ✕
          </button>
        </div>
        {audit.length === 0 ? (
          <p className="text-muted" style={{ fontSize: '0.84rem' }}>
            No activity recorded yet.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {audit.map((log) => (
              <div
                key={log.id}
                style={{
                  fontSize: '0.8rem',
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.03)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span>
                  <strong>{log.actorName}</strong> {log.action.replace('_', ' ')}{' '}
                  <em>{log.targetTitle}</em>
                </span>
                <span className="text-muted" style={{ fontSize: '0.72rem', flexShrink: 0 }}>
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
