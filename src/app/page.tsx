"use client"

import Image from "next/image"
import dynamic from "next/dynamic"
import { useEffect, useState } from "react"
import packageJson from "../../package.json"
import { Loader2, Gamepad2, ChevronDown, Settings, Users, LogOut, Copy, Check, Trophy, MessageCircle, ScrollText, Shuffle, Map as MapIcon, MapPin, type LucideIcon } from "lucide-react"
import { AuthDialog } from "@/components/auth/auth-dialog"
import { UserMenu } from "@/components/auth/user-menu"
import { useMapStore } from "@/stores/map-store"
import { useGameStore } from "@/stores/game-store"
import { useChatStore } from "@/stores/chat-store"
import { carImageForStyle } from "@/stores/car-store"
import { trpc } from "@/lib/trpc/client"
import { ThemeToggle } from "@/components/ui/theme-toggle"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { cn } from "@/lib/cn"
import { cancelRoadDataLoad, loadRoadData } from "@/lib/road-data"
import { AREA_SIZE_PRESETS } from "@/lib/area-size"
import { useShallow } from "zustand/react/shallow"
import { useMediaQuery } from "@/hooks/use-media-query"

const DiceRoller = dynamic(() => import("@/components/DiceRoller"), { ssr: false })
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
const MovementOverlay = dynamic(() => import("@/components/MovementOverlay"), { ssr: false })
const SplashScreen = dynamic(() => import("@/components/SplashScreen"), { ssr: false })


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

function ChatToggleButton({ onClick }: { onClick: () => void }) {
  const unreadCount = useChatStore((s) => s.unreadCount)
  return (
    <button
      onClick={onClick}
      className="absolute bottom-4 right-4 z-1000 p-2.5 rounded-full bg-primary text-primary-foreground shadow-lg hover:bg-primary/90 transition-colors"
    >
      <MessageCircle className="h-5 w-5" />
      {unreadCount > 0 && (
        <span className="absolute -top-1 -right-1 bg-destructive text-destructive-foreground text-xs rounded-full h-5 w-5 flex items-center justify-center font-bold">
          {unreadCount > 9 ? "9+" : unreadCount}
        </span>
      )}
    </button>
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
  const [settingsExpanded, setSettingsExpanded] = useState(false)
  const [activityExpanded, setActivityExpanded] = useState(false)
  const isDesktop = useMediaQuery("(min-width: 768px)")
  const [cardsOpen, setCardsOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [dismissedVictoryKey, setDismissedVictoryKey] = useState<string | null>(null)
  const [chatOpen, setChatOpen] = useState(false)
  const [chatWidth, setChatWidth] = useState(320)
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

  const victoryKey = phase === "ended" && winnerName ? `${sessionId}:${winnerName}` : null
  const showVictory = victoryKey !== null && victoryKey !== dismissedVictoryKey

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
    setDismissedVictoryKey(victoryKey)
    handleLeaveGame()
  }

  const validatingSession = !!sessionId && !sessionCheck.isFetched
  const inSession = !!sessionId && sessionCheck.isFetched && !!sessionCheck.data
  const inGame = inSession && (phase === "playing" || phase === "picking")
  const mobileTabs: MobileTab[] = [
    { key: "map", label: "Map", icon: MapIcon, active: mobileView === "map", onSelect: () => showMobileView("map") },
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
      inSession && (phase === "playing" || phase === "picking") && "h-dvh overflow-hidden",
    )}>
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur-sm supports-backdrop-filter:bg-background/60">
        <div className="w-full flex h-14 items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <a
              href="https://labs.os.uk"
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0"
            >
              <div className="relative h-8 w-[80px] bg-white rounded p-0.5">
                <Image
                  width={120}
                  height={40}
                  src="https://labs.os.uk/static/media/os-logo.svg"
                  alt="Ordnance Survey"
                  className="h-full w-full object-contain"
                />
              </div>
            </a>
            <div className="flex items-center gap-1.5">
              <Gamepad2 className="h-6 w-6 text-primary" />
              <h1 className="text-xl font-bold tracking-tight text-primary">Oscillation</h1>
            </div>
            <span className="hidden sm:inline-block text-xs text-muted-foreground">
              v{packageJson.version}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {inSession && sessionCode && (phase === "playing" || phase === "picking") && (
              <div className="hidden sm:flex items-center gap-2 mr-2">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="flex items-center gap-1.5 cursor-help">
                      <Users className="h-4 w-4 text-muted-foreground" />
                      <span className="font-mono text-sm font-medium">{sessionCode}</span>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent>Game code - share with friends to join</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={copyCode}>
                      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{copied ? "Copied!" : "Copy game code"}</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={handleLeaveGame}>
                      <LogOut className="h-3 w-3" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Leave game</TooltipContent>
                </Tooltip>
              </div>
            )}
            {inSession && <AuthDialog />}
            <UserMenu />
            <ThemeToggle />
          </div>
        </div>
      </header>

      {inSession && <GameSync />}
      {inSession && (phase === "playing" || phase === "picking") && playerId === creatorPlayerId && <BotTurnPlayer />}

      <main className={cn(
        "w-full max-w-[100vw] overflow-x-hidden flex-1 flex flex-col min-h-0",
        inGame
          ? "px-0 py-0 md:px-4 md:py-3 gap-0 md:gap-3"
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
            {phase === "picking" && isDesktop === true && <PoiPicker />}
            {phase === "playing" && (
            <Card className="hidden md:block">
              <CardContent className="p-3 lg:p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-3 lg:gap-4">
                  <PlayerPositions />
                  <div className="hidden lg:block h-8 w-px bg-border" />
                  {isDesktop === true && <DiceRoller />}
                  <button
                    onClick={() => setActivityExpanded(!activityExpanded)}
                    className={cn(
                      "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-sm font-medium transition-colors",
                      "hover:bg-muted border",
                      activityExpanded && "bg-muted"
                    )}
                  >
                    <ScrollText className="h-4 w-4" />
                    <span className="hidden lg:inline">Activity</span>
                    <ChevronDown
                      className={cn(
                        "h-3 w-3 transition-transform duration-200",
                        activityExpanded && "rotate-180"
                      )}
                    />
                  </button>
                  <button
                    onClick={() => setCardsOpen(true)}
                    className={cn(
                      "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-sm font-medium transition-colors",
                      "hover:bg-muted border",
                    )}
                  >
                    <Shuffle className="h-4 w-4" />
                    <span className="hidden lg:inline">Cards</span>
                  </button>
                  <div className="ml-auto">
                    <button
                      onClick={() => setSettingsExpanded(!settingsExpanded)}
                      className={cn(
                        "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-sm font-medium transition-colors",
                        "hover:bg-muted border",
                        settingsExpanded && "bg-muted"
                      )}
                    >
                      <Settings className="h-4 w-4" />
                      <span className="hidden lg:inline">Settings</span>
                      <ChevronDown
                        className={cn(
                          "h-3 w-3 transition-transform duration-200",
                          settingsExpanded && "rotate-180"
                        )}
                      />
                    </button>
                  </div>
                </div>
                <GameObjectives />

            <div
              className={cn(
                "grid transition-all duration-300 ease-in-out",
                settingsExpanded ? "grid-rows-[1fr] opacity-100 mt-4" : "grid-rows-[0fr] opacity-0"
              )}
            >
              <div className="overflow-hidden">
                <div className="pt-4 pb-1 border-t">
                  <GameSettingsGrid className="grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3" />
                </div>
              </div>
            </div>

            <div
              className={cn(
                "grid transition-all duration-300 ease-in-out",
                activityExpanded ? "grid-rows-[1fr] opacity-100 mt-2" : "grid-rows-[0fr] opacity-0"
              )}
            >
              <div className="overflow-hidden">
                <div className="border-t">
                  <ActivityLog maxRows={8} />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
            )}

            {isDesktop === false && (
              <div className={cn("shrink-0 border-b bg-background", mobileView !== "map" && "hidden")}>
                {phase === "picking" && <PoiPicker variant="strip" />}
                {phase === "playing" && (
                  <div className="px-2 py-1.5 flex items-center gap-2 overflow-x-auto">
                    <DiceRoller />
                  </div>
                )}
              </div>
            )}

            <Card className={cn(
              "overflow-hidden flex-1 min-h-0 rounded-none border-x-0 border-t-0 md:flex-none md:rounded-lg md:border",
              mobileView !== "map" && "max-md:hidden",
            )}>
              <CardContent className="p-0 h-full">
                <div className="h-full md:h-[calc(100vh-280px)] min-h-[240px] flex">
                  <div className="flex-1 relative min-w-0">
                    <MapWithCars />
                    {phase === "playing" && <MapPositions />}
                    {phase === "playing" && <RoadDataIndicator />}
                    {phase === "playing" && <MovementOverlay />}
                    {phase === "playing" && !chatOpen && <ChatToggleButton onClick={() => setChatOpen(true)} />}
                  </div>
                  {phase === "playing" && (
                    <ChatPanel
                      isOpen={chatOpen}
                      onClose={() => {
                        setChatOpen(false)
                        refreshMapSize()
                      }}
                      width={chatWidth}
                      onWidthChange={setChatWidth}
                    />
                  )}
                </div>
              </CardContent>
            </Card>

            {mobileView !== "map" && (
              <div className="md:hidden flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
                {mobileView === "inventory" && (phase === "picking" ? <PoiPicker variant="panel" /> : <GameObjectives wrap />)}
                {mobileView === "players" && (
                  <div onClickCapture={() => showMobileView("map")}>
                    <PlayerPositions />
                  </div>
                )}
                {mobileView === "activity" && <ActivityLog maxRows={50} />}
                {mobileView === "settings" && (
                  <div className="space-y-4">
                    {sessionCode && (
                      <div className="flex items-center gap-2">
                        <Users className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm text-muted-foreground">Game code</span>
                        <span className="font-mono text-sm font-medium">{sessionCode}</span>
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={copyCode}>
                          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                        </Button>
                        <Button variant="outline" size="sm" className="ml-auto" onClick={handleLeaveGame}>
                          <LogOut className="h-4 w-4 mr-1.5" />
                          Leave game
                        </Button>
                      </div>
                    )}
                    <GameSettingsGrid className="grid-cols-1 gap-4" />
                  </div>
                )}
              </div>
            )}

            <nav className="md:hidden shrink-0 border-t bg-background flex justify-around px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]">
              {mobileTabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={tab.onSelect}
                  className={cn(
                    "flex-1 flex flex-col items-center gap-0.5 py-1.5 rounded-md text-[11px] font-medium transition-colors",
                    tab.active ? "text-primary bg-primary/10" : "text-muted-foreground",
                  )}
                >
                  <tab.icon className="h-5 w-5" />
                  <span>{tab.label}</span>
                </button>
              ))}
            </nav>
          </>
        ) : null}

        {inSession && sessionId && (
          <CardBrowser
            open={cardsOpen}
            onClose={() => setCardsOpen(false)}
            sessionId={sessionId}
          />
        )}

        <Dialog open={showVictory} onOpenChange={(isOpen) => { if (!isOpen) setDismissedVictoryKey(victoryKey) }}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-2xl">
                <Trophy className="h-7 w-7 text-yellow-500" />
                Game Over!
              </DialogTitle>
              <DialogDescription>
                The game has ended
              </DialogDescription>
            </DialogHeader>
            <div className="text-center space-y-4 py-4">
              {winningPlayer && (
                <div className="flex flex-col items-center gap-3">
                  <Image
                    width={112}
                    height={64}
                    src={carImageForStyle(winningPlayer.iconType)}
                    alt="winner car"
                    className="h-16 w-28 object-contain"
                  />
                  <div className="text-xl font-bold text-primary">
                    {winnerName} wins!
                  </div>
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                All objectives completed and returned to start
              </p>
            </div>
            <Button className="w-full" onClick={handleVictoryClose}>
              Back to Menu
            </Button>
          </DialogContent>
        </Dialog>

        <footer className={cn(
          "flex flex-col sm:flex-row items-center justify-between gap-2 py-3 text-xs text-muted-foreground",
          inSession && (phase === "playing" || phase === "picking") && "hidden md:flex",
        )}>
          <p>
            Built with{" "}
            <a href="https://create.t3.gg" className="font-medium underline underline-offset-4 hover:text-primary">
              T3 Stack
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
