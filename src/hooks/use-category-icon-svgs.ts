import { useMemo } from "react"
import { PUB_ICON_OPTIONS, SPIRE_ICON_OPTIONS, TOWER_ICON_OPTIONS, PHONE_ICON_OPTIONS, SCHOOL_ICON_OPTIONS } from "@/stores/poi-icons"
import { usePubStore } from "@/stores/pub-store"
import { useSpireStore, useTowerStore } from "@/stores/church-store"
import { usePhoneStore } from "@/stores/phone-store"
import { useSchoolStore } from "@/stores/school-store"
import { usePoiSettingsStore } from "@/stores/poi-settings-store"
import { type PoiIconOption } from "@/stores/poi-types"
import { type PoiCategory } from "@/lib/poi-categories"

function resolveIcon<T extends string>(options: PoiIconOption<T>[], style: T, detailMode: string): string {
  const option = options.find((o) => o.style === style) ?? options[0]!
  return detailMode === "simple" ? option.simpleSvg : option.svg
}

export function useCategoryIconSvgs(): Record<PoiCategory, string> {
  const pubIconStyle = usePubStore((s) => s.pubIconStyle)
  const spireIconStyle = useSpireStore((s) => s.spireIconStyle)
  const towerIconStyle = useTowerStore((s) => s.towerIconStyle)
  const phoneIconStyle = usePhoneStore((s) => s.phoneIconStyle)
  const schoolIconStyle = useSchoolStore((s) => s.schoolIconStyle)
  const iconDetailMode = usePoiSettingsStore((s) => s.iconDetailMode)

  return useMemo(() => ({
    pub: resolveIcon(PUB_ICON_OPTIONS, pubIconStyle, iconDetailMode),
    spire: resolveIcon(SPIRE_ICON_OPTIONS, spireIconStyle, iconDetailMode),
    tower: resolveIcon(TOWER_ICON_OPTIONS, towerIconStyle, iconDetailMode),
    phone: resolveIcon(PHONE_ICON_OPTIONS, phoneIconStyle, iconDetailMode),
    school: resolveIcon(SCHOOL_ICON_OPTIONS, schoolIconStyle, iconDetailMode),
  }), [pubIconStyle, spireIconStyle, towerIconStyle, phoneIconStyle, schoolIconStyle, iconDetailMode])
}
