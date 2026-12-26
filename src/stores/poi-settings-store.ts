import { create } from "zustand";
import { persist } from "zustand/middleware";
import { ObstructionIconStyle } from "./poi-icons";
import { Phrasing } from "@/lib/route-pickups";

export type IconDetailMode = "detailed" | "simple";

interface PoiSettingsState {
  routeHints: boolean;
  setRouteHints: (enabled: boolean) => void;
  sounds: boolean;
  setSounds: (enabled: boolean) => void;
  voice: boolean;
  setVoice: (enabled: boolean) => void;
  voiceId: string | null;
  phrasing: Phrasing;
  setPhrasing: (phrasing: Phrasing) => void;
  setVoiceId: (voiceId: string) => void;
  iconDetailMode: IconDetailMode;
  setIconDetailMode: (mode: IconDetailMode) => void;
  obstructionIconStyle: ObstructionIconStyle;
  setObstructionIconStyle: (style: ObstructionIconStyle) => void;
}

export const usePoiSettingsStore = create<PoiSettingsState>()(
  persist(
    (set) => ({
      routeHints: true,
      setRouteHints: (routeHints) => set({ routeHints }),
      sounds: true,
      setSounds: (sounds) => set({ sounds }),
      voice: true,
      setVoice: (voice) => set({ voice }),
      voiceId: null,
      phrasing: Phrasing.BRITISH,
      setPhrasing: (phrasing) => set({ phrasing }),
      setVoiceId: (voiceId) => set({ voiceId }),
      iconDetailMode: "detailed",
      setIconDetailMode: (iconDetailMode) => set({ iconDetailMode }),
      obstructionIconStyle: ObstructionIconStyle.BARRIER,
      setObstructionIconStyle: (obstructionIconStyle) => set({ obstructionIconStyle }),
    }),
    {
      name: "oscillation-poi-settings",
    }
  )
);
