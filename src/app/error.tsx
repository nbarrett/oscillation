"use client"

import { useEffect } from "react"
import { Button } from "@/components/ui/button"
import { isStaleChunkError, reloadForStaleChunk } from "@/lib/stale-chunk"
import { log } from "@/lib/utils"

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const staleChunk = isStaleChunkError(error)

  useEffect(() => {
    log.error(error)
    if (staleChunk) reloadForStaleChunk()
  }, [error, staleChunk])

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4">
      <h2 className="text-xl font-semibold">{staleChunk ? "A new version is available" : "Something went wrong"}</h2>
      <Button onClick={() => (staleChunk ? window.location.reload() : reset())}>{staleChunk ? "Reload" : "Try again"}</Button>
    </div>
  )
}
