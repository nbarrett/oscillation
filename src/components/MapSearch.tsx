"use client"

import { useState, useRef, useCallback, useEffect } from "react"
import { createPortal } from "react-dom"
import { useMap } from "react-leaflet"
import L from "leaflet"
import { Search, X, ChevronLeft, ChevronRight, Plus, Minus, Loader2 } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { useCurrentPlayer } from "@/stores/game-store"
import { log } from "@/lib/utils"

interface SearchResult {
  lat: number
  lng: number
  name: string
  distance: number
}

const UK_BOUNDS = {
  south: 49.5,
  north: 61.0,
  west: -8.5,
  east: 2.0,
}

function haversineDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLng = (lng2 - lng1) * Math.PI / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2)
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export default function MapSearch() {
  const map = useMap()
  const currentPlayer = useCurrentPlayer()
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<SearchResult[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [searching, setSearching] = useState(false)
  const [hasSearched, setHasSearched] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const markerRef = useRef<L.Marker | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const clearMarker = useCallback(() => {
    if (markerRef.current && map) {
      map.removeLayer(markerRef.current)
      markerRef.current = null
    }
  }, [map])

  useEffect(() => {
    return () => {
      if (markerRef.current && map) {
        map.removeLayer(markerRef.current)
      }
    }
  }, [map])

  const showResult = useCallback((result: SearchResult) => {
    if (!map) return
    clearMarker()
    map.flyTo([result.lat, result.lng], Math.min(14, map.getMaxZoom()), { animate: !matchMedia("(prefers-reduced-motion: reduce)").matches })
    markerRef.current = L.marker([result.lat, result.lng])
      .addTo(map)
      .bindPopup(result.name)
      .openPopup()
  }, [map, clearMarker])

  const handleSearch = useCallback(async () => {
    if (!query.trim() || !map) return

    setSearching(true)
    setHasSearched(true)
    try {
      const { south, north, west, east } = UK_BOUNDS
      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query.trim())}&bounded=1&viewbox=${west},${north},${east},${south}&limit=50&countrycodes=gb`
      const response = await fetch(url)
      const data = await response.json()

      const refLat = currentPlayer?.position[0] ?? map.getCenter().lat
      const refLng = currentPlayer?.position[1] ?? map.getCenter().lng

      const sorted: SearchResult[] = data
        .map((item: { lat: string; lon: string; display_name: string }) => {
          const lat = parseFloat(item.lat)
          const lng = parseFloat(item.lon)
          return {
            lat,
            lng,
            name: item.display_name,
            distance: haversineDistance(refLat, refLng, lat, lng),
          }
        })
        .sort((a: SearchResult, b: SearchResult) => a.distance - b.distance)

      setResults(sorted)
      setCurrentIndex(0)

      if (sorted.length > 0) {
        showResult(sorted[0])
      }

      log.debug("MapSearch: found", sorted.length, "results for", query)
    } catch (err) {
      log.error("MapSearch: search failed", err)
    } finally {
      setSearching(false)
    }
  }, [query, map, currentPlayer, showResult])

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter") {
      void handleSearch()
    }
    if (e.key === "Escape") {
      handleClose()
    }
  }

  function handleNext() {
    if (results.length === 0) return
    const next = (currentIndex + 1) % results.length
    setCurrentIndex(next)
    showResult(results[next])
  }

  function handlePrev() {
    if (results.length === 0) return
    const prev = (currentIndex - 1 + results.length) % results.length
    setCurrentIndex(prev)
    showResult(results[prev])
  }

  function handleClose() {
    setExpanded(false)
    setQuery("")
    setResults([])
    setCurrentIndex(0)
    setHasSearched(false)
    clearMarker()
  }

  function handleExpand() {
    setExpanded(true)
    setTimeout(() => inputRef.current?.focus(), 100)
  }

  const host = map.getContainer().parentElement
  if (!host) return null
  const shell = "flex items-center gap-1 rounded-2xl bg-card p-1 text-primary shadow-[0_3px_14px_#17134b32,0_0_0_1px_#221e5414]"

  return createPortal(
    <div className="absolute left-3 top-3 z-1000 max-w-[calc(100%-24px)]">
      {!expanded ? (
        <div className={shell}>
          <Button variant="ghost" size="icon" aria-label="Zoom in" onClick={() => map.zoomIn()}><Plus size={20} /></Button>
          <Button variant="ghost" size="icon" aria-label="Zoom out" onClick={() => map.zoomOut()}><Minus size={20} /></Button>
          <span className="h-5 w-px bg-border" />
          <Button variant="ghost" size="icon" aria-label="Search map" onClick={handleExpand}><Search size={19} /></Button>
        </div>
      ) : (
        <div className="flex w-[min(360px,100%)] flex-col gap-2">
          <div className={shell}>
            <Input ref={inputRef} value={query} onChange={e => setQuery(e.target.value)} onKeyDown={handleKeyDown}
              placeholder="Search the map" aria-label="Place to find" disabled={searching}
              className="min-w-0 flex-1 border-0 bg-transparent text-base text-foreground focus-visible:ring-0 focus-visible:ring-offset-0 sm:text-sm" />
            <Button variant="ghost" size="icon" aria-label="Find place" onClick={handleSearch} disabled={searching || !query.trim()}>
              {searching ? <Loader2 className="animate-spin" size={18} /> : <Search size={18} />}
            </Button>
            <Button variant="ghost" size="icon" aria-label="Close search" onClick={handleClose}><X size={18} /></Button>
          </div>
          {results.length > 0 && (
            <div className={shell}>
              <Button variant="ghost" size="icon" aria-label="Previous result" onClick={handlePrev}><ChevronLeft size={18} /></Button>
              <span className="whitespace-nowrap text-xs font-bold">{currentIndex + 1} / {results.length}</span>
              <Button variant="ghost" size="icon" aria-label="Next result" onClick={handleNext}><ChevronRight size={18} /></Button>
              <span className="min-w-0 truncate pr-2 text-sm text-foreground" title={results[currentIndex].name}>{results[currentIndex].name.split(",")[0]}</span>
            </div>
          )}
          {!results.length && query && !searching && hasSearched && (
            <div className={shell}><span className="p-2 text-sm">No results found</span></div>
          )}
        </div>
      )}
    </div>,
    host
  )
}
