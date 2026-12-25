"use client"

import { useEffect, useRef, useState } from "react"
import { usePathname } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { RefreshCw } from "lucide-react"
import { useChatStore } from "@/stores/chat-store"
import { useGameStore } from "@/stores/game-store"
import { useNotificationStore } from "@/stores/notification-store"
import { isNaturalPause, justUpdated, liveVersion, NO_VERSION, reloadForUpdate, trackVersion } from "@/lib/app-update"

const CHECK_MS = 30_000
const CONFIRM_MS = 8_000
const FADE_MS = 700
const FIELDS = "input:not([type=checkbox], [type=radio], [type=range], [type=file]), textarea, select"

function isOccupied() {
  const { players, pendingServerUpdate } = useGameStore.getState()
  const drafting = Array.from(document.querySelectorAll<HTMLInputElement>(FIELDS)).some(field => field.value && field.tagName !== "SELECT")
  return drafting || pendingServerUpdate || useChatStore.getState().isOpen
    || players.some(player => player.completedRoute)
    || !!document.querySelector("[role=dialog], [role=alertdialog]")
}

function isMyTurn() {
  const { phase, players, pickingPlayerIndex, currentPlayerName, localPlayerName } = useGameStore.getState()
  if (phase === "lobby") return true
  return (phase === "picking" ? players[pickingPlayerIndex]?.name : currentPlayerName) === localPlayerName
}

export function AppUpdater() {
  const playing = usePathname() === "/"
  const queryClient = useQueryClient()
  const [ready, setReady] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const active = useRef(0)

  useEffect(() => {
    if (justUpdated()) useNotificationStore.getState().addNotification("Updated to the latest version", "success")
  }, [])

  useEffect(() => {
    let watch = NO_VERSION
    let timer = 0
    let stopped = false
    async function check() {
      window.clearTimeout(timer)
      const seen = await liveVersion()
      if (stopped) return
      if (seen) watch = trackVersion(watch, seen)
      setReady(watch.ready)
      window.clearTimeout(timer)
      timer = window.setTimeout(check, watch.candidate && !watch.ready ? CONFIRM_MS : CHECK_MS)
    }
    const onVisible = () => { if (!document.hidden) void check() }
    void check()
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      stopped = true
      window.clearTimeout(timer)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [])

  useEffect(() => {
    if (!ready || leaving) return
    const touch = () => { active.current = Date.now() }
    const events = ["pointerdown", "pointermove", "keydown", "wheel", "touchmove"]
    touch()
    events.forEach(event => window.addEventListener(event, touch, { capture: true, passive: true }))
    const timer = window.setInterval(() => {
      const { sessionId, diceValues } = useGameStore.getState()
      const pause = isNaturalPause({
        inGame: playing && !!sessionId, hasForm: !!document.querySelector(FIELDS),
        occupied: queryClient.isMutating() > 0 || isOccupied(),
        myTurn: isMyTurn(), rolled: !!diceValues, hidden: document.hidden, idleMs: Date.now() - active.current,
      })
      if (!pause) return
      if (document.hidden) reloadForUpdate()
      else setLeaving(true)
    }, 1000)
    return () => {
      window.clearInterval(timer)
      events.forEach(event => window.removeEventListener(event, touch, { capture: true }))
    }
  }, [ready, leaving, playing, queryClient])

  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(reloadForUpdate, FADE_MS)
    return () => window.clearTimeout(timer)
  }, [leaving])

  if (leaving) {
    return (
      <div role="status" className="fixed inset-0 z-9999 grid place-items-center bg-background animate-in fade-in-0 fill-mode-forwards duration-500 motion-reduce:animate-none">
        <span className="flex items-center gap-3 text-lg font-extrabold text-primary"><RefreshCw size={22} className="animate-spin motion-reduce:animate-none" />Updating Oscillation…</span>
      </div>
    )
  }
  if (!ready) return null
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-[calc(max(56px,env(safe-area-inset-top))+54px)] z-9997 flex justify-center px-4">
      <div className="pointer-events-auto flex items-center gap-3 rounded-full bg-os-purple py-1.5 pl-4 pr-1.5 text-sm font-semibold text-white shadow-lg animate-in fade-in-0 slide-in-from-top-2 duration-300 motion-reduce:animate-none">
        New version ready
        <button type="button" onClick={() => setLeaving(true)} className="rounded-full bg-white px-3 py-1.5 text-os-purple">Refresh now</button>
      </div>
    </div>
  )
}
