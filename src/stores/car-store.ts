import { create } from "zustand"
import { persist } from "zustand/middleware"

export enum CarStyle {
  FERRARI_RED = "FERRARI_RED",
  LAMBORGHINI_BLACK = "LAMBORGHINI_BLACK",
  PORSCHE_YELLOW = "PORSCHE_YELLOW",
  ASTON_MARTIN_GREEN = "ASTON_MARTIN_GREEN",
  MCLAREN_ORANGE = "MCLAREN_ORANGE",
  BUGATTI_BLUE = "BUGATTI_BLUE",
  MERCEDES_SILVER = "MERCEDES_SILVER",
  BMW_WHITE = "BMW_WHITE",
  AUDI_GREY = "AUDI_GREY",
  JAGUAR_PURPLE = "JAGUAR_PURPLE",
  LOTUS_GREEN = "LOTUS_GREEN",
  CORVETTE_RED = "CORVETTE_RED",
  MUSTANG_BLUE = "MUSTANG_BLUE",
  ROLLS_ROYCE_BLACK = "ROLLS_ROYCE_BLACK",
  BENTLEY_CREAM = "BENTLEY_CREAM",
  TESLA_WHITE = "TESLA_WHITE",
  MINI_RED = "MINI_RED",
  VW_BEETLE_YELLOW = "VW_BEETLE_YELLOW",
  LAND_ROVER_GREEN = "LAND_ROVER_GREEN",
  ALFA_ROMEO_RED = "ALFA_ROMEO_RED",
  BUMBLY = "BUMBLY",
}

export interface CarIconOption {
  style: CarStyle
  label: string
  image: string
  color: string
}

export const CAR_ICON_OPTIONS: CarIconOption[] = [
  { style: CarStyle.FERRARI_RED, label: "Ferrari", image: "/cars/ferrari-red.png", color: "#c51520" },
  { style: CarStyle.LAMBORGHINI_BLACK, label: "Lamborghini", image: "/cars/lamborghini-black.png", color: "#ebedef" },
  { style: CarStyle.PORSCHE_YELLOW, label: "Porsche", image: "/cars/porsche-yellow.png", color: "#b20b19" },
  { style: CarStyle.ASTON_MARTIN_GREEN, label: "Aston Martin", image: "/cars/aston-martin-green.png", color: "#454338" },
  { style: CarStyle.MCLAREN_ORANGE, label: "McLaren", image: "/cars/mclaren-orange.png", color: "#e8790b" },
  { style: CarStyle.BUGATTI_BLUE, label: "Bugatti", image: "/cars/bugatti-blue.png", color: "#222e3d" },
  { style: CarStyle.MERCEDES_SILVER, label: "Mercedes", image: "/cars/mercedes-silver.png", color: "#c4c4c0" },
  { style: CarStyle.BMW_WHITE, label: "BMW", image: "/cars/bmw-white.png", color: "#c4c6cb" },
  { style: CarStyle.AUDI_GREY, label: "Audi", image: "/cars/audi-grey.png", color: "#e2e3e4" },
  { style: CarStyle.JAGUAR_PURPLE, label: "Jaguar", image: "/cars/jaguar-purple.png", color: "#a2aab2" },
  { style: CarStyle.LOTUS_GREEN, label: "Lotus", image: "/cars/lotus-green.png", color: "#d80d25" },
  { style: CarStyle.CORVETTE_RED, label: "Corvette", image: "/cars/corvette-red.png", color: "#c41823" },
  { style: CarStyle.MUSTANG_BLUE, label: "Mustang", image: "/cars/mustang-blue.png", color: "#164d86" },
  { style: CarStyle.ROLLS_ROYCE_BLACK, label: "Rolls Royce", image: "/cars/rolls-royce-black.png", color: "#16151b" },
  { style: CarStyle.BENTLEY_CREAM, label: "Bentley", image: "/cars/bentley-cream.svg", color: "#d6bd96" },
  { style: CarStyle.TESLA_WHITE, label: "Tesla", image: "/cars/tesla-white.png", color: "#ededeb" },
  { style: CarStyle.MINI_RED, label: "Mini Cooper", image: "/cars/mini-red.png", color: "#143598" },
  { style: CarStyle.VW_BEETLE_YELLOW, label: "VW Beetle", image: "/cars/vw-beetle-yellow.png", color: "#24262b" },
  { style: CarStyle.LAND_ROVER_GREEN, label: "Land Rover", image: "/cars/land-rover-green.png", color: "#7d807e" },
  { style: CarStyle.ALFA_ROMEO_RED, label: "Alfa Romeo", image: "/cars/alfa-romeo-red.png", color: "#cf3417" },
  { style: CarStyle.BUMBLY, label: "Bumbly", image: "/cars/bumbly.png", color: "#1d4f82" },
]

export const CAR_STYLES = CAR_ICON_OPTIONS.map((option) => option.style)

const DEFAULT_CAR = CAR_ICON_OPTIONS[0]

export function carImageForStyle(style: string): string {
  return CAR_ICON_OPTIONS.find((option) => option.style === style)?.image ?? DEFAULT_CAR.image
}

export function carColorForStyle(style: string): string {
  return CAR_ICON_OPTIONS.find((option) => option.style === style)?.color ?? DEFAULT_CAR.color
}

export function carLabelForStyle(style: string): string {
  return CAR_ICON_OPTIONS.find((option) => option.style === style)?.label ?? DEFAULT_CAR.label
}

export const CAR_SIZE_MIN = 30
export const CAR_SIZE_MAX = 120
export const CAR_SIZE_DEFAULT = 60

interface CarState {
  preferredCar: CarStyle
  carSize: number
  setPreferredCar: (style: CarStyle) => void
  setCarSize: (size: number) => void
}

export const useCarStore = create<CarState>()(
  persist(
    (set) => ({
      preferredCar: CarStyle.FERRARI_RED,
      carSize: CAR_SIZE_DEFAULT,
      setPreferredCar: (preferredCar) => set({ preferredCar }),
      setCarSize: (carSize) => set({ carSize }),
    }),
    {
      name: "oscillation-car",
      partialize: (state) => ({
        preferredCar: state.preferredCar,
        carSize: state.carSize,
      }),
      merge: (persisted, current) => {
        const p = persisted as Partial<CarState> | null
        const carSize = (p?.carSize != null && p.carSize >= CAR_SIZE_MIN && p.carSize <= CAR_SIZE_MAX)
          ? p.carSize
          : CAR_SIZE_DEFAULT
        return { ...current, preferredCar: p?.preferredCar ?? current.preferredCar, carSize }
      },
    }
  )
)
