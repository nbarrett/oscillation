"use client"

import Image from "next/image"
import dynamic from "next/dynamic"
import { useEffect, useState } from "react"
import packageJson from "../../package.json"
import SplashScreen, { HowToPlay } from "@/components/SplashScreen"
import { Clapperboard, Loader2, Menu, Settings, Users, LogOut, Copy, Check, Trophy, ScrollText, Shuffle, MapPin, type LucideIcon } from "lucide-react"
import { AuthDialog } from "@/components/auth/auth-dialog"
import { UserMenu } from "@/components/auth/user-menu"
import { useMapStore } from "@/stores/map-store"
import { useGameStore } from "@/stores/game-store"
import { carImageForStyle } from "@/stores/car-store"
import { trpc } from "@/lib/trpc/client"
import { ThemeToggle } from "@/components/ui/theme-toggle"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { cn } from "@/lib/cn"
import { cancelRoadDataLoad, loadRoadData } from "@/lib/road-data"
import { AREA_SIZE_PRESETS } from "@/lib/area-size"
import { useShallow } from "zustand/react/shallow"

import { type Drive } from "@/lib/race"

const DriveReplay = dynamic(() => import("@/components/DriveReplay"), { ssr: false })
const PlayerPositions = dynamic(() => import("@/components/PlayerPositions"), { ssr: false })
const GameObjectives = dynamic(() => import("@/components/GameObjectives"), { ssr: false })
const MapWithCars = dynamic(
  () => import("@/components/MapWithCars"),
  {
    ssr: false,
    loading: () => (
      <div className="h-[75vh] w-full flex items-center justify-center bg-muted rounded-lg">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    ),
  }
)
const ProfileSelector = dynamic(() => import("@/components/ProfileSelector"), { ssr: false })
const MapLayerSelector = dynamic(() => import("@/components/MapLayerSelector"), { ssr: false })
const MappingProviderSelector = dynamic(() => import("@/components/MappingProviderSelector"), { ssr: false })
const StartingPositionSelector = dynamic(() => import("@/components/StartingPositionSelector"), { ssr: false })
const CarIconSelector = dynamic(() => import("@/components/CarIconSelector"), { ssr: false })
const PubIconSelector = dynamic(() => import("@/components/PubIconSelector"), { ssr: false })
const SpireIconSelector = dynamic(() => import("@/components/ChurchIconSelector"), { ssr: false })
const TowerIconSelector = dynamic(() => import("@/components/TowerIconSelector"), { ssr: false })
const PhoneIconSelector = dynamic(() => import("@/components/PhoneIconSelector"), { ssr: false })
const SchoolIconSelector = dynamic(() => import("@/components/SchoolIconSelector"), { ssr: false })
const ObstructionIconSelector = dynamic(() => import("@/components/ObstructionIconSelector"), { ssr: false })
const IconDetailToggle = dynamic(() => import("@/components/IconDetailToggle"), { ssr: false })
const MapPositions = dynamic(() => import("@/components/MapPositions"), { ssr: false })
const JoinGame = dynamic(() => import("@/components/JoinGame"), { ssr: false })
const GameSync = dynamic(() => import("@/components/GameSync"), { ssr: false })
const GameLobby = dynamic(() => import("@/components/GameLobby"), { ssr: false })
const BotTurnPlayer = dynamic(() => import("@/components/BotTurnPlayer"), { ssr: false })
const ChatPanel = dynamic(() => import("@/components/ChatPanel"), { ssr: false })
const PoiPicker = dynamic(() => import("@/components/PoiPicker"), { ssr: false })
const ActivityLog = dynamic(() => import("@/components/ActivityLog"), { ssr: false })
const CardBrowser = dynamic(() => import("@/components/CardBrowser"), { ssr: false })




function ShowAllRoutesToggle() {
  const showAllRoutes = useGameStore((s) => s.showAllRoutes)
  const setShowAllRoutes = useGameStore((s) => s.setShowAllRoutes)
  return (
    <button
      onClick={() => setShowAllRoutes(!showAllRoutes)}
      className={cn(
        "inline-flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors border",
        showAllRoutes ? "bg-primary text-primary-foreground" : "hover:bg-muted"
      )}
    >
      <span>Show all routes</span>
    </button>
  )
}

function RoadDataIndicator() {
  const roadDataStatus = useGameStore((s) => s.roadDataStatus)
  const phase = useGameStore((s) => s.phase)

  if (phase !== "playing" || roadDataStatus === "loaded") return null

  function restartRoadData() {
    cancelRoadDataLoad()
    const { players, localPlayerName, currentPlayerName, areaSize, setRoadDataStatus, triggerPreviewRecompute } = useGameStore.getState()
    const player = players.find((p) => p.name === localPlayerName) ?? players.find((p) => p.name === currentPlayerName) ?? players[0]
    setRoadDataStatus("idle")
    if (player) {
      void loadRoadData(player.position[0], player.position[1], AREA_SIZE_PRESETS[areaSize].roadRadiusKm)
    }
    triggerPreviewRecompute()
  }

  return (
    <div className="absolute bottom-3 left-3 z-1000">
      <button
        type="button"
        onClick={restartRoadData}
        title={roadDataStatus === "loading" ? "Restart loading roads" : "Load roads"}
        className={cn(
          "px-3 py-1.5 rounded-lg text-xs font-medium shadow-lg cursor-pointer",
          roadDataStatus === "loading" && "bg-amber-500/90 text-white animate-pulse",
          roadDataStatus === "error" && "bg-red-500/90 text-white",
          roadDataStatus === "idle" && "bg-muted/90 text-muted-foreground",
        )}
      >
        {roadDataStatus === "loading" && "Loading roads... (tap to restart)"}
        {roadDataStatus === "error" && "Road data failed - tap to retry"}
        {roadDataStatus === "idle" && "Roads not loaded - tap to load"}
      </button>
    </div>
  )
}

type MobileView = "map" | "inventory" | "players" | "activity" | "settings"

interface MobileTab {
  key: string
  label: string
  icon: LucideIcon
  active: boolean
  onSelect: () => void
}

function GameSettingsGrid({ className }: { className: string }) {
  return (
    <div className={cn("grid", className)}>
      <ProfileSelector />
      <MappingProviderSelector />
      <MapLayerSelector />
      <StartingPositionSelector />
      <CarIconSelector />
      <IconDetailToggle />
      <PubIconSelector />
      <SpireIconSelector />
      <TowerIconSelector />
      <PhoneIconSelector />
      <SchoolIconSelector />
      <ObstructionIconSelector />
      <ShowAllRoutesToggle />
    </div>
  )
}

export default function GamePage() {
  const setAccessToken = useMapStore((state) => state.setAccessToken)
  const { sessionId, sessionCode, playerId, phase, winnerName, leaveSession, creatorPlayerId } = useGameStore(useShallow((s) => ({ sessionId: s.sessionId, sessionCode: s.sessionCode, playerId: s.playerId, phase: s.phase, winnerName: s.winnerName, leaveSession: s.leaveSession, creatorPlayerId: s.creatorPlayerId })))
  const { data: tokenData } = trpc.token.getRawToken.useQuery()
  const { data: locations } = trpc.locations.getAll.useQuery()
  const race = useGameStore(s => s.race)
  const [cardsOpen, setCardsOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [replay, setReplay] = useState<Drive | null>(null)
  const [mobileView, setMobileView] = useState<MobileView>("map")
  const [showSplash, setShowSplash] = useState(true)

  const sessionCheck = trpc.game.state.useQuery(
    { sessionId: sessionId! },
    { enabled: !!sessionId, retry: false, select: (data) => data !== null },
  )

  useEffect(() => {
    if (sessionId && sessionCheck.isFetched && !sessionCheck.data) {
      leaveSession()
    }
  }, [sessionId, sessionCheck.isFetched, sessionCheck.data, leaveSession])

  const utils = trpc.useUtils()
  const leaveMutation = trpc.game.leave.useMutation({
    onSuccess: () => {
      leaveSession()
      utils.game.state.invalidate()
    },
  })

  const startingPosition: [number, number] | null = locations?.[0]
    ? [locations[0].lat, locations[0].lng]
    : null

  useEffect(() => {
    if (tokenData) {
      setAccessToken(tokenData)
    }
  }, [tokenData, setAccessToken])

  const showVictory = phase === "ended" && !!winnerName && !replay
  const lastDrive = race?.drive ?? null

  function handleLeaveGame() {
    if (sessionId && playerId) {
      leaveMutation.mutate({ sessionId, playerId })
    }
  }

  function copyCode() {
    if (sessionCode) {
      navigator.clipboard.writeText(sessionCode)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  function refreshMapSize() {
    setTimeout(() => window.dispatchEvent(new Event("resize")), 50)
  }

  function showMobileView(view: MobileView) {
    setMobileView(view)
    if (view === "map") {
      refreshMapSize()
    }
  }

  function handleVictoryClose() {
    showMobileView("map")
    handleLeaveGame()
  }

  const validatingSession = !!sessionId && !sessionCheck.isFetched
  const inSession = !!sessionId && sessionCheck.isFetched && !!sessionCheck.data
  const inGame = inSession && (phase === "playing" || phase === "picking")
  const mobileTabs: MobileTab[] = [
    { key: "inventory", label: phase === "picking" ? "Places" : "Inventory", icon: MapPin, active: mobileView === "inventory", onSelect: () => showMobileView("inventory") },
    { key: "players", label: "Players", icon: Users, active: mobileView === "players", onSelect: () => showMobileView("players") },
    ...(phase === "playing" ? [
      { key: "activity", label: "Activity", icon: ScrollText, active: mobileView === "activity", onSelect: () => showMobileView("activity") },
      { key: "cards", label: "Cards", icon: Shuffle, active: cardsOpen, onSelect: () => setCardsOpen(true) },
    ] : []),
    { key: "settings", label: "Settings", icon: Settings, active: mobileView === "settings", onSelect: () => showMobileView("settings") },
  ]
  const winningPlayer = useGameStore.getState().players.find(p => p.name === winnerName)

  if (showSplash && !inSession && !validatingSession) {
    return <SplashScreen onStart={() => setShowSplash(false)} />
  }

  return (
    <div className={cn(
      "min-h-dvh bg-background flex flex-col",
      !inGame && "game-setup",
      inSession && (phase === "playing" || phase === "picking") && "h-dvh overflow-hidden",
    )}>
      {inGame ? (
        <header className="game-bar">
          <button className="flex items-center gap-2 font-bold" aria-label="Game menu" onClick={() => showMobileView("players")}>
            <Menu size={21} /><span className="hidden sm:inline">Oscillation<span className="text-white">.</span></span>
          </button>
          {phase === "playing" && <GameObjectives onOpen={() => showMobileView("inventory")} />}
          <div className="ml-auto flex items-center gap-1">
            {lastDrive && (
              <button aria-label="3D replay" className="flex items-center gap-2 whitespace-nowrap text-sm font-bold" onClick={() => setReplay(lastDrive)}>
                <Clapperboard size={19} /> <span className="hidden sm:inline">3D replay</span>
              </button>
            )}
            <HowToPlay compact />
            <button aria-label="Game settings" onClick={() => showMobileView("settings")}><Settings size={19} /></button>
          </div>
        </header>
      ) : (
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur-sm supports-backdrop-filter:bg-background/60">
        <div className="w-full flex h-14 items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <a
              href="https://labs.os.uk"
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0"
            >
              <Image width={38} height={38} src="/favicon.ico" alt="Ordnance Survey" className="rounded-lg bg-white px-1" unoptimized />
            </a>
            <div className="flex items-center gap-1.5">

              <h1 className="text-xl font-black tracking-[-0.055em] text-os-purple dark:text-white">Oscillation<span className="text-os-pink">.</span></h1>
            </div>
            <span className="hidden sm:inline-block text-xs text-muted-foreground">
              v{packageJson.version}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <HowToPlay compact />
            {inSession && <AuthDialog />}
            <UserMenu />
            <ThemeToggle />
          </div>
        </div>
      </header>
      )}

      {inSession && <GameSync />}
      {inSession && (phase === "playing" || phase === "picking") && playerId === creatorPlayerId && <BotTurnPlayer />}

      <main className={cn(
        "w-full max-w-[100vw] overflow-x-hidden flex-1 flex flex-col min-h-0",
        inGame
          ? "p-0"
          : "px-2 md:px-4 py-2 md:py-3 gap-2 md:gap-3",
      )}>
        {validatingSession ? (
          <div className="flex-1 flex items-center justify-center py-8">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : !inSession ? (
          <div className="flex-1 flex items-center justify-center py-8">
            <JoinGame startingPosition={startingPosition} />
          </div>
        ) : phase === "lobby" ? (
          <GameLobby />
        ) : (phase === "picking" || phase === "playing") ? (
          <>
            <div className="flex min-h-0 flex-1">
              <div className="game-map relative min-w-0 flex-1">
                <MapWithCars />
                {phase === "playing" && <RoadDataIndicator />}
                {phase === "playing" && <ChatPanel />}
              </div>
            </div>
            {phase === "picking" && (
              <div className="game-tray">
                <PoiPicker variant="strip" onSelect={() => showMobileView("inventory")} />
              </div>
            )}
            <Dialog open={mobileView !== "map"} onOpenChange={open => { if (!open) showMobileView("map") }}>
              <DialogContent className="max-h-[88dvh] w-[96vw] max-w-2xl overflow-y-auto rounded-2xl bg-card p-4 sm:p-6">
                <DialogHeader>
                  <DialogTitle>Game menu</DialogTitle>
                  <DialogDescription>{race?.opening}</DialogDescription>
                </DialogHeader>
                <nav className="flex justify-around rounded-xl bg-muted p-1">
                  {mobileTabs.map(tab => (
                    <button key={tab.key} type="button" onClick={tab.onSelect}
                      className={cn("flex flex-1 flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px] font-semibold sm:text-sm", tab.active && "bg-card text-primary shadow-sm")}>
                      <tab.icon size={18} />{tab.label}
                    </button>
                  ))}
                </nav>
                {mobileView === "inventory" && (phase === "picking" ? <PoiPicker variant="panel" onSelect={() => showMobileView("map")} /> : <GameObjectives />)}
                {mobileView === "players" && <div onClickCapture={() => showMobileView("map")}><PlayerPositions /></div>}
                {mobileView === "activity" && <ActivityLog maxRows={50} />}
                {mobileView === "settings" && (
                  <>
                    <div className="relative h-10"><MapPositions /><ThemeToggle /></div>
                    <GameSettingsGrid className="grid-cols-2 gap-3 sm:grid-cols-3" />
                    <div className="flex items-center gap-2"><AuthDialog /><UserMenu /></div>
                  </>
                )}
                <div className="flex items-center justify-between border-t pt-3">
                  <Button variant="ghost" onClick={copyCode} className="gap-2 font-mono">{sessionCode} {copied ? <Check size={15} /> : <Copy size={15} />}</Button>
                  <Button variant="outline" onClick={() => { showMobileView("map"); handleLeaveGame() }} className="gap-2"><LogOut size={15} /> Leave game</Button>
                </div>
                <a className="text-center text-xs text-muted-foreground" href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors · ODbL</a>
              </DialogContent>
            </Dialog>
          </>
        ) : null}

        {inSession && sessionId && (
          <CardBrowser
            open={cardsOpen}
            onClose={() => setCardsOpen(false)}
            sessionId={sessionId}
          />
        )}

        {replay && <DriveReplay drive={replay} onClose={() => setReplay(null)} />}
        <Dialog open={showVictory} onOpenChange={(isOpen) => { if (!isOpen) handleVictoryClose() }}>
          <DialogContent className="w-[92vw] max-w-sm rounded-2xl bg-card">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-2xl">
                <Trophy className="h-7 w-7 text-yellow-500" />
                Finish line
              </DialogTitle>
              <DialogDescription>
                The race is over.
              </DialogDescription>
            </DialogHeader>
            <div className="text-center space-y-4 py-4">
              <div className="flex flex-col items-center gap-3">
                  {winningPlayer && <Image
                    width={224}
                    height={128}
                    src={carImageForStyle(winningPlayer.iconType)}
                    alt="winner car"
                    className="h-28 w-56 object-contain drop-shadow-xl"
                  />}
                  <div className="text-3xl font-black text-primary">
                    {winnerName} wins!
                  </div>
              </div>
              <p className="text-sm text-muted-foreground">
                Five different tokens and first across the finish line.
              </p>
            </div>
            {lastDrive && <Button variant="outline" onClick={() => setReplay(lastDrive)}><Clapperboard />3D replay</Button>}
            <Button className="w-full" onClick={handleVictoryClose}>
              Back to Menu
            </Button>
          </DialogContent>
        </Dialog>

        <footer className={cn(
          "flex flex-col sm:flex-row items-center justify-between gap-2 py-3 text-xs text-muted-foreground text-center",
          inGame && "hidden",
        )}>
          <p>
            <a href="https://www.openstreetmap.org/copyright" className="font-medium underline underline-offset-4 hover:text-primary">
              © OpenStreetMap contributors
            </a>
            {" "}&bull;{" "}
            <a href="https://osdatahub.os.uk" className="font-medium underline underline-offset-4 hover:text-primary">
              OS Maps API
            </a>
            {" "}&bull;{" "}
            <a href="/codebase-evolution-stats.html" className="font-medium underline underline-offset-4 hover:text-primary">
              Codebase Evolution
            </a>
          </p>
          <p>&copy; {new Date().getFullYear()} Oscillation. In memory of Kerry Barrett.</p>
        </footer>
      </main>
    </div>
  )
}
