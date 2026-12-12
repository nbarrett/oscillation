"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import L from "leaflet"
import { Marker, Popup } from "react-leaflet"
import { useGameStore, Player } from "@/stores/game-store"
import { nearestRoadPosition } from "@/lib/road-data"
import { carImageForStyle, useCarStore } from "@/stores/car-store"
import PlayerMoveRoute from "./PlayerMoveRoute"
import { useShallow } from "zustand/react/shallow"

function createCarIcon(iconType: string, isActive: boolean, carWidth: number): L.DivIcon {
  const carHeight = Math.round(carWidth * 0.65)
  const imagePath = carImageForStyle(iconType)
  const shadowOffset = isActive ? 8 : 4
  const liftAmount = isActive ? -6 : -2
  const scale = isActive ? 1.15 : 1

  return new L.DivIcon({
    className: "car-3d-icon",
    iconSize: [carWidth, carHeight + 20],
    iconAnchor: [carWidth / 2, carHeight + 10],
    html: `
      <div class="car-3d-container" style="
        position: relative;
        width: ${carWidth}px;
        height: ${carHeight + 20}px;
        transform: scale(${scale});
        transition: transform 0.2s ease;
      ">
        <div style="
          position: absolute;
          bottom: 0;
          left: 50%;
          transform: translateX(-50%);
          width: ${carWidth * 0.8}px;
          height: ${shadowOffset * 2}px;
          background: radial-gradient(ellipse, rgba(0,0,0,0.4) 0%, transparent 70%);
          border-radius: 50%;
          filter: blur(2px);
        "></div>
        <div style="
          position: absolute;
          bottom: ${10 + liftAmount}px;
          left: 0;
          width: ${carWidth}px;
          height: ${carHeight}px;
        ">
          <img
            src="${imagePath}"
            alt="car"
            style="
              width: 100%;
              height: 100%;
              object-fit: contain;
              filter: drop-shadow(2px 4px 3px rgba(0,0,0,0.3));
            "
          />
        </div>
        ${isActive ? `
        <div style="
          position: absolute;
          bottom: 0;
          left: 50%;
          transform: translateX(-50%);
          width: ${carWidth}px;
          height: 6px;
          background: radial-gradient(ellipse, rgba(255,215,0,0.6) 0%, transparent 70%);
          border-radius: 50%;
          animation: player-car-pulse 1.5s ease-in-out infinite;
        "></div>
        ` : ""}
      </div>
      <style>
        @keyframes player-car-pulse {
          0%, 100% { opacity: 0.6; transform: translateX(-50%) scale(1); }
          50% { opacity: 1; transform: translateX(-50%) scale(1.2); }
        }
      </style>
    `,
  })
}

interface PlayerCarProps {
  player: Player
}


export default function PlayerCar({ player }: PlayerCarProps) {
  const markerRef = useRef<L.Marker>(null)
  const currentPlayerName = useGameStore((s) => s.currentPlayerName)
  const localPlayerName = useGameStore((s) => s.localPlayerName)
  const { carSize } = useCarStore(useShallow((s) => ({ carSize: s.carSize })))

  const [animatedPosition, setAnimatedPosition] = useState<[number, number] | null>(null)
  const route = player.completedRoute
  const roadsReady = useGameStore(s => s.roadDataStatus === "loaded")
  const parked = roadsReady ? nearestRoadPosition(...player.position) ?? player.position : player.position
  const active = player.name === currentPlayerName

  const icon = useMemo(
    () => createCarIcon(player.iconType || CAR_FALLBACK, active, carSize),
    [player.iconType, active, carSize]
  )

  const eventHandlers = useMemo(
    () => ({
      mouseover() {
        markerRef.current?.openPopup()
      },
    }),
    []
  )

  useEffect(() => {
    if (!route || route.length < 2) return
    const distances = [0]
    for (let i = 1; i < route.length; i++) {
      distances.push(distances[i - 1] + L.latLng(route[i - 1]).distanceTo(route[i]))
    }
    const distance = distances[distances.length - 1]
    const duration = Math.min(1600, 400 + distance * 0.15)
    const start = performance.now()
    let index = 1
    let frame = requestAnimationFrame(advance)
    function advance(now: number) {
      const progress = Math.min(1, (now - start) / duration)
      if (progress === 1 || !route) {
        setAnimatedPosition(null)
        useGameStore.getState().playerRouteReceived(player.name)
        return
      }
      const travelled = progress * distance
      while (index < distances.length - 1 && distances[index] < travelled) index++
      const fraction = (travelled - distances[index - 1]) / Math.max(0.01, distances[index] - distances[index - 1])
      const [lat, lng] = route[index - 1]
      const [nextLat, nextLng] = route[index]
      setAnimatedPosition([lat + (nextLat - lat) * fraction, lng + (nextLng - lng) * fraction])
      frame = requestAnimationFrame(advance)
    }
    return () => cancelAnimationFrame(frame)
  }, [route, player.name])

  const isLocalPlayer = localPlayerName === player.name

  function popupCaption() {
    return isLocalPlayer ? `${player.name} (You)` : player.name
  }

  return (
    <Marker
      position={route ? animatedPosition ?? route[0] : parked}
      icon={icon}
      zIndexOffset={active ? 600 : 100}
      riseOnHover
      eventHandlers={eventHandlers}
      ref={markerRef}
    >
      <PlayerMoveRoute player={player} />
      <Popup className="custom-popup" offset={[0, -50]}>{popupCaption()}</Popup>
    </Marker>
  )
}

const CAR_FALLBACK = "FERRARI_RED"
