"use client"

import { usePhoneStore } from "@/stores/phone-store"
import { PHONE_ICON_OPTIONS, POI_COLOURS } from "@/stores/poi-icons"
import PoiIconSelector from "./PoiIconSelector"
import { useShallow } from "zustand/react/shallow"

export default function PhoneIconSelector() {
  const { phoneIconStyle, setPhoneIconStyle } = usePhoneStore(useShallow((s) => ({ phoneIconStyle: s.phoneIconStyle, setPhoneIconStyle: s.setPhoneIconStyle })))

  return (
    <PoiIconSelector
      label="Phone Icon"
      colour={POI_COLOURS.phone}
      options={PHONE_ICON_OPTIONS}
      selected={phoneIconStyle}
      onSelect={setPhoneIconStyle}
    />
  )
}
