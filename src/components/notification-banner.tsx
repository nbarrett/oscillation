"use client"

import { useEffect } from "react"
import { X, Info, CheckCircle2, AlertTriangle } from "lucide-react"
import { useNotificationStore } from "@/stores/notification-store"
import { cn } from "@/lib/cn"
import { useShallow } from "zustand/react/shallow"

const AUTO_DISMISS_MS = 2750
const ERROR_DISMISS_MS = 8000

export function NotificationBanner() {
  const { notifications, removeNotification } = useNotificationStore(useShallow((s) => ({ notifications: s.notifications, removeNotification: s.removeNotification })))

  useEffect(() => {
    if (notifications.length === 0) return

    const timers = notifications.map((notification) => {
      const dismissMs = notification.type === "error" ? ERROR_DISMISS_MS : AUTO_DISMISS_MS
      const elapsed = Date.now() - notification.timestamp
      const remaining = Math.max(dismissMs - elapsed, 0)

      return setTimeout(() => {
        removeNotification(notification.id)
      }, remaining)
    })

    return () => {
      timers.forEach(clearTimeout)
    }
  }, [notifications, removeNotification])

  if (notifications.length === 0) return null

  return (
    <div className="fixed top-[max(56px,env(safe-area-inset-top))] pointer-events-none left-1/2 -translate-x-1/2 z-9998 flex flex-col gap-2 w-full max-w-sm px-4">
      {notifications.slice(-1).map((notification) => (
        <div
          role="status"
          key={notification.id}
          className={cn(
            "flex items-center gap-2 rounded-xl border px-3 py-2 shadow-lg backdrop-blur-xs",
            "animate-in slide-in-from-bottom-2 fade-in-0 duration-200",
            notification.type === "error"
              ? "border-os-pink bg-white text-os-pink"
              : "border-os-purple/30 bg-white text-os-purple"
          )}
        >
          {notification.type === "error" ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : notification.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <Info className="h-4 w-4 shrink-0" />
          )}
          <p className="flex-1 text-xs font-semibold sm:text-sm">
            {notification.message}
          </p>
          <button
            onClick={() => removeNotification(notification.id)}
            className="pointer-events-auto rounded-sm opacity-70 transition-opacity hover:opacity-100"
            title="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}
