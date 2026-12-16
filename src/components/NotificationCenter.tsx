'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { GlassButton } from '@/components/liquid-glass'
import {
  GlassPopover,
  GlassPopoverClose,
  GlassPopoverContent,
  GlassPopoverTitle,
  GlassPopoverTrigger,
} from '@/components/liquid-glass/glass-popover'
import { createClient } from '@/utils/supabase/client'

type Notification = {
  id: string
  user_id: string
  title: string
  message: string
  type: 'info' | 'success' | 'warning' | 'payment' | 'request'
  is_read: boolean
  link?: string
  created_at: string
}

function getTypeGlyph(type: string) {
  switch (type) {
    case 'payment':
      return '💰'
    case 'request':
      return '📩'
    case 'warning':
      return '⏰'
    case 'success':
      return '✅'
    default:
      return '🔔'
  }
}

export default function NotificationCenter({ userId }: { userId?: string }) {
  const [isOpen, setIsOpen] = useState(false)
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const supabase = useMemo(() => createClient(), [])

  const resolveUserId = async () => {
    if (userId) return userId
    const {
      data: { user },
    } = await supabase.auth.getUser()
    return user?.id
  }

  const fetchNotifications = async () => {
    const uid = await resolveUserId()
    if (!uid) return

    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', uid)
      .order('created_at', { ascending: false })
      .limit(30)

    if (error) {
      console.error('Error fetching notifications:', error)
      return
    }

    const now = new Date()
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
    const isEndOfMonth = now.getDate() >= lastDay - 3

    let finalData = data || []

    if (
      isEndOfMonth &&
      !finalData.some((n) => n.title === 'Monthly Submission Reminder')
    ) {
      finalData = [
        {
          id: 'reminder-static',
          user_id: uid,
          title: 'Monthly Submission Reminder',
          message:
            "The month is ending soon. Don't forget to submit your timesheets!",
          type: 'warning',
          is_read: false,
          created_at: new Date().toISOString(),
        },
        ...finalData,
      ]
    }

    setNotifications(finalData)
    setUnreadCount(finalData.filter((n) => !n.is_read).length)
  }

  useEffect(() => {
    fetchNotifications()

    const setupRealtime = async () => {
      const uid = await resolveUserId()
      if (!uid) return

      const channel = supabase
        .channel(`notifications-${uid}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${uid}`,
          },
          async (payload) => {
            const newNotif = payload.new as Notification
            fetchNotifications()

            toast(newNotif.title, {
              description: newNotif.message,
              icon: getTypeGlyph(newNotif.type),
              duration: 5000,
              action: newNotif.link
                ? {
                    label: 'View',
                    onClick: () => {
                      window.location.href = newNotif.link!
                    },
                  }
                : undefined,
            })
          }
        )
        .subscribe()

      return channel
    }

    const channelPromise = setupRealtime()

    return () => {
      channelPromise.then((channel) => {
        if (channel) supabase.removeChannel(channel)
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const markAsRead = async (id: string) => {
    if (id === 'reminder-static') {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      )
      setUnreadCount((prev) => Math.max(0, prev - 1))
      return
    }

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', id)

    if (error) {
      toast.error('Could not mark as read')
    } else {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      )
      setUnreadCount((prev) => Math.max(0, prev - 1))
    }
  }

  const markAllAsRead = async () => {
    const unreadDbItems = notifications.filter(
      (n) => !n.is_read && n.id !== 'reminder-static'
    )

    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
    setUnreadCount(0)

    if (unreadDbItems.length === 0) {
      toast.success('All marked as read')
      return
    }

    const unreadIds = unreadDbItems.map((n) => n.id)
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .in('id', unreadIds)

    if (error) {
      console.error('Error marking all as read:', error)
      toast.error('Could not update all on server')
      fetchNotifications()
    } else {
      toast.success('All marked as read')
    }
  }

  return (
    <GlassPopover from="top" open={isOpen} onOpenChange={setIsOpen}>
      <GlassPopoverTrigger
        className="relative w-12 !px-0"
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : 'Notifications'
        }
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white shadow-sm">
            {unreadCount}
          </span>
        )}
      </GlassPopoverTrigger>

      <GlassPopoverContent
        over="edge"
        side="bottom"
        align="end"
        className="w-[min(380px,calc(100vw-24px))]"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GlassPopoverTitle>Notifications</GlassPopoverTitle>
            {unreadCount > 0 && (
              <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[11px] font-semibold text-indigo-300">
                {unreadCount} new
              </span>
            )}
          </div>

          {unreadCount > 0 && (
            <GlassButton
              type="button"
              size="sm"
              material="clear"
              onClick={markAllAsRead}
            >
              Mark all read
            </GlassButton>
          )}
        </div>

        <div className="flex max-h-[360px] flex-col gap-1.5 overflow-y-auto pr-0.5">
          {notifications.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-400">
              All caught up!
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                role="button"
                tabIndex={0}
                onClick={() => markAsRead(n.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    markAsRead(n.id)
                  }
                }}
                className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3 text-left transition-colors ${
                  n.is_read
                    ? 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.04]'
                    : 'border-indigo-400/25 bg-indigo-500/10 hover:bg-indigo-500/15'
                }`}
              >
                <span className="mt-0.5 text-base leading-none" aria-hidden="true">
                  {getTypeGlyph(n.type)}
                </span>
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm leading-snug ${
                      n.is_read
                        ? 'font-medium text-slate-300'
                        : 'font-semibold text-slate-100'
                    }`}
                  >
                    {n.title}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
                    {n.message}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      {new Date(n.created_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    {n.link && (
                      <a
                        href={n.link}
                        className="text-xs font-semibold text-indigo-300 hover:text-indigo-200"
                        onClick={(e) => {
                          e.stopPropagation()
                          setIsOpen(false)
                        }}
                      >
                        Take Action →
                      </a>
                    )}
                  </div>
                </div>
                {!n.is_read && (
                  <span
                    className="mt-1.5 size-2 shrink-0 rounded-full bg-indigo-400"
                    aria-label="Unread"
                  />
                )}
              </div>
            ))
          )}
        </div>

        <div className="flex justify-end pt-1">
          <GlassPopoverClose>Close</GlassPopoverClose>
        </div>
      </GlassPopoverContent>
    </GlassPopover>
  )
}
