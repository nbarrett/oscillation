"use client"

import Image from "next/image"
import { useCarStore, CAR_ICON_OPTIONS, CAR_SIZE_MIN, CAR_SIZE_MAX, carImageForStyle, carLabelForStyle } from "@/stores/car-store"
import { Label } from "@/components/ui/label"
import { Slider } from "@/components/ui/slider"
import { cn } from "@/lib/cn"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useShallow } from "zustand/react/shallow"

export default function CarIconSelector({ takenCars = [] }: { takenCars?: string[] }) {
  const { preferredCar, setPreferredCar, carSize, setCarSize } = useCarStore(useShallow((s) => ({ preferredCar: s.preferredCar, setPreferredCar: s.setPreferredCar, carSize: s.carSize, setCarSize: s.setCarSize })))
  const takenSet = new Set(takenCars)

  return (
    <div className="space-y-4">
      <div className="@container space-y-2">
        <Label>Preferred car</Label>
        <div className="grid grid-cols-3 gap-1.5 @min-[380px]:grid-cols-7 @min-[480px]:gap-2">
          {CAR_ICON_OPTIONS.map((option) => {
            const isTaken = takenSet.has(option.style)
            return (
              <Tooltip key={option.style}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-pressed={preferredCar === option.style}
                    onClick={() => setPreferredCar(option.style)}
                    disabled={isTaken}
                    className={cn(
                      "flex items-center justify-center w-full h-11 @min-[480px]:h-14 rounded-xl border-2 transition-colors overflow-hidden p-1",
                      isTaken
                        ? "border-muted bg-muted opacity-30 cursor-not-allowed"
                        : preferredCar === option.style
                          ? "border-primary bg-primary/10 shadow-xs"
                          : "border-muted bg-background hover:border-muted-foreground/30 hover:bg-primary/5"
                    )}
                  >
                    <Image
                      width={120}
                      height={56}
                      src={option.image}
                      alt={option.label}
                      className="w-full h-full object-contain"
                    />
                  </button>
                </TooltipTrigger>
                <TooltipContent>{isTaken ? `${option.label} (taken)` : option.label}</TooltipContent>
              </Tooltip>
            )
          })}
        </div>
      </div>
      <div className="space-y-2">
        <Label className="flex justify-between gap-3">Maximum car size<span className="text-xs font-semibold text-primary">{carLabelForStyle(preferredCar)} · {carSize}px</span></Label>
        <div className="flex items-center gap-3">
          <Slider
            aria-label="Car size"
            value={[carSize]}
            onValueChange={([value]: number[]) => setCarSize(value)}
            min={CAR_SIZE_MIN}
            max={CAR_SIZE_MAX}
            step={10}
            className="flex-1"
          />
          <div className="flex h-16 w-28 shrink-0 items-center justify-center sm:h-20 sm:w-[120px]">
            <Image
              width={carSize}
              height={carSize}
              src={carImageForStyle(preferredCar)}
              alt="Car preview"
              className="max-h-full object-contain"
              style={{ width: `${carSize}px`, height: "auto" }}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
