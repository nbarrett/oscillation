"use client"

import { usePubStore } from "@/stores/pub-store"
import { PUB_ICON_OPTIONS, POI_COLOURS } from "@/stores/poi-icons"
import PoiIconSelector from "./PoiIconSelector"
import { useShallow } from "zustand/react/shallow"

export default function PubIconSelector() {
  const { pubIconStyle, setPubIconStyle } = usePubStore(useShallow((s) => ({ pubIconStyle: s.pubIconStyle, setPubIconStyle: s.setPubIconStyle })))

  return (
    <PoiIconSelector
      label="Pub Icon"
      colour={POI_COLOURS.pub}
      options={PUB_ICON_OPTIONS}
      selected={pubIconStyle}
      onSelect={setPubIconStyle}
    />
  )
}
