"use client"

import { usePoiSettingsStore } from "@/stores/poi-settings-store"
import { OBSTRUCTION_ICON_OPTIONS } from "@/stores/poi-icons"
import PoiIconSelector from "./PoiIconSelector"
import { useShallow } from "zustand/react/shallow"

export default function ObstructionIconSelector() {
  const { obstructionIconStyle, setObstructionIconStyle } = usePoiSettingsStore(useShallow((s) => ({ obstructionIconStyle: s.obstructionIconStyle, setObstructionIconStyle: s.setObstructionIconStyle })))

  return (
    <PoiIconSelector
      label="Obstruction Icon"
      colour="#ef4444"
      options={OBSTRUCTION_ICON_OPTIONS}
      selected={obstructionIconStyle}
      onSelect={setObstructionIconStyle}
    />
  )
}
