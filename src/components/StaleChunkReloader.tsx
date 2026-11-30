"use client"

import { useEffect } from "react"
import { isStaleChunkError, reloadForStaleChunk } from "@/lib/stale-chunk"
import { log } from "@/lib/utils"

export function StaleChunkReloader() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      const target = event.target as HTMLScriptElement | HTMLLinkElement | null
      const source = target && "src" in target ? target.src : target && "href" in target ? target.href : ""
      if (isStaleChunkError(event.error) || isStaleChunkError(event.message) || isStaleChunkError(source)) {
        log.warn("Stale chunk after a deploy, reloading", source || event.message)
        reloadForStaleChunk()
      }
    }
    const onRejection = (event: PromiseRejectionEvent) => {
      if (isStaleChunkError(event.reason)) {
        log.warn("Stale chunk after a deploy, reloading", String(event.reason))
        reloadForStaleChunk()
      }
    }
    window.addEventListener("error", onError, true)
    window.addEventListener("unhandledrejection", onRejection)
    return () => {
      window.removeEventListener("error", onError, true)
      window.removeEventListener("unhandledrejection", onRejection)
    }
  }, [])

  return null
}
