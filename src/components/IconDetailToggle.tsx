"use client"

import { usePoiSettingsStore, type IconDetailMode } from "@/stores/poi-settings-store"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/cn"
import { useShallow } from "zustand/react/shallow"

const OPTIONS: { mode: IconDetailMode; label: string }[] = [
  { mode: "detailed", label: "Detailed" },
  { mode: "simple", label: "Simple" },
]

export default function IconDetailToggle() {
  const { iconDetailMode, setIconDetailMode } = usePoiSettingsStore(useShallow((s) => ({ iconDetailMode: s.iconDetailMode, setIconDetailMode: s.setIconDetailMode })))

  return (
    <div className="space-y-2">
      <Label>Icon Style</Label>
      <div className="flex rounded-md border overflow-hidden">
        {OPTIONS.map((opt) => (
          <button
            key={opt.mode}
            aria-pressed={iconDetailMode === opt.mode}
            onClick={() => setIconDetailMode(opt.mode)}
            className={cn(
              "min-h-11 flex-1 px-3 py-2 text-sm font-semibold transition-colors",
              iconDetailMode === opt.mode
                ? "bg-primary text-primary-foreground"
                : "bg-background hover:bg-muted text-muted-foreground"
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  )
}
