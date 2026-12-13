import type { Post, RaceView } from "@/lib/race"
import type { GameCard } from "@/lib/card-decks"
import { create } from "zustand"
import { persist, createJSONStorage } from "zustand/middleware"
import { log } from "@/lib/utils"
import { latLngToGridKey, gridKeyToLatLng, isRoadDataLoaded, reachableRoadGrids, onRoadDataReady, setPathfindingBounds, railwayStations } from "@/lib/road-data"
import { CAR_STYLES } from "@/stores/car-store"
import { type AreaSize, type GameBounds, DEFAULT_AREA_SIZE } from "@/lib/area-size"
import { useDeckStore } from "@/stores/deck-store"
import { useChatStore } from "@/stores/chat-store"
import { type PoiCategory } from "@/lib/poi-categories"
import { cardTriggerForPath } from "@/lib/turn-resolution"
import { useShallow } from "zustand/react/shallow"

export interface CardTrigger {
  type: "edge" | "motorway"
  gridKey: string
  stepsUsed: number
}

export enum GameTurnState {
  ROLL_DICE = "ROLL_DICE",
  DICE_ROLLED = "DICE_ROLLED",
  MOVE_PLAYER = "MOVE_PLAYER",
  END_TURN = "END_TURN",
}

export type GamePhase = "lobby" | "picking" | "playing" | "ended"

export interface SelectedPoi {
  category: string;
  osmId: number;
  name: string | null;
  lat: number;
  lng: number;
}

export interface ActivityEntry {
  type: "token_collected" | "player_joined" | "turn" | "drive"
  playerName: string
  tokenColour: string | null
  poiName: string | null
  poiCategory: string | null
  timestamp: string
  message: string
}

export interface Player {
  position: [number, number];
  previousPosition: [number, number] | null;
  completedRoute: [number, number][] | null;
  name: string;
  iconType: string;
  visitedPois: string[];
  tokens: Record<string, number>;
  hasReturnedToStart: boolean;
}

export interface GridReferenceData {
  eastings: string;
  northings: string;
  column: number;
  row: number;
  gridCode: string;
  gridReference: string;
}

export interface GridSquareCorners {
  northWest: string;
  northEast: string;
  southWest: string;
  southEast: string;
}

export interface MapClickPosition {
  latLng: { lat: number; lng: number };
  gridReferenceData: GridReferenceData;
  gridSquareCorners: GridSquareCorners;
}

export interface SelectedGrid {
  gridSquareLatLongs: { lat: number; lng: number }[];
  gridKey: string;
}

export function createGridKey(eastings: string, northings: string): string {
  const e = Math.floor(parseInt(eastings, 10) / 1000) * 1000;
  const n = Math.floor(parseInt(northings, 10) / 1000) * 1000;
  return `${e}-${n}`;
}

export function occupiedGridKeys(players: Player[], excludePlayerName: string): Set<string> {
  const keys = new Set<string>();
  for (const player of players) {
    if (player.name !== excludePlayerName) {
      keys.add(latLngToGridKey(player.position[0], player.position[1]));
    }
  }
  return keys;
}

export function getAdjacentGridKeys(gridKey: string): string[] {
  const [e, n] = gridKey.split("-").map(Number);
  return [
    `${e}-${n + 1000}`,
    `${e}-${n - 1000}`,
    `${e + 1000}-${n}`,
    `${e - 1000}-${n}`,
  ];
}

interface GameState {
  players: Player[];
  gameTurnState: GameTurnState;
  currentPlayerName: string | null;
  diceResult: number | null;
  diceValues: [number, number] | null;
  diceRolling: boolean;
  mapCentre: [number, number] | null;
  mapClickPosition: MapClickPosition | null;
  mapZoom: number;
  selectedGridSquares: SelectedGrid[];
  movementPath: string[];
  playerStartGridKey: string | null;
  playerZoomRequest: string | null;
  gridClearRequest: number;
  areaSize: AreaSize;
  gameBounds: GameBounds | null;
  sessionId: string | null;
  playerId: string | null;
  sessionCode: string | null;
  localPlayerName: string | null;
  reachableGrids: Map<string, number> | null;
  selectedEndpoint: string | null;
  pendingServerUpdate: boolean;
  phase: GamePhase;
  creatorPlayerId: string | null;
  race: RaceView | null;
  turnResult: { collected: Post[]; cards: GameCard[] } | null;
  setTurnResult: (collected: Post[], cards: GameCard[]) => void;
  selectedPois: SelectedPoi[] | null;
  poiCandidates: SelectedPoi[] | null;
  winnerName: string | null;
  tokenInventory: Record<string, number>;
  activityLog: ActivityEntry[];
  showPreviewPaths: boolean;
  showAllRoutes: boolean;
  botDelay: number;
  setBotDelay: (delay: number) => void;
  roadDataStatus: "idle" | "loading" | "loaded" | "error";
  cardTrigger: CardTrigger | null;
  pickingPlayerIndex: number;
  activePickingCategory: PoiCategory | null;
  previewPaths: string[][];
  previewPathIndex: number;
  pendingEndTurn: boolean;
  remotePreviewPath: string[] | null;
  pathDiagnostics: {
    dice: number;
    reachable: number;
    atExactSteps: number;
    atExactStepsABRoad: number;
    atExactStepsAnyRoad: number;
    occupied: number;
    pathsFound: number;
    startHasRoad: boolean;
    startGridKey: string;
    startInsideArea: boolean;
  } | null;
  cardDestinationKeys: string[];
  startPosition: [number, number] | null;
  setStartPosition: (position: [number, number] | null) => void;
  setRemotePreviewPath: (path: string[] | null) => void;
  setPathDiagnostics: (d: GameState["pathDiagnostics"]) => void;
  setShowPreviewPaths: (show: boolean) => void;
  setShowAllRoutes: (show: boolean) => void;
  setRoadDataStatus: (status: "idle" | "loading" | "loaded" | "error") => void;
  requestPreviewRecompute: number;
  triggerPreviewRecompute: () => void;
  setPreviewPaths: (paths: string[][]) => void;
  setPreviewPathIndex: (index: number) => void;
  cyclePreviewPath: (direction: 1 | -1) => void;
  confirmPreviewPath: () => void;
  setCardTrigger: (trigger: CardTrigger | null) => void;
  setCardDestinationKeys: (keys: string[]) => void;
  handleCardRelocation: (destinationGridKey: string, remainingMoves: number) => void;
  setReachableGrids: (grids: Map<string, number> | null) => void;
  setSelectedEndpoint: (endpoint: string | null) => void;
  setAreaSize: (areaSize: AreaSize) => void;
  setGameBounds: (bounds: GameBounds | null) => void;
  setPlayers: (players: Player[]) => void;
  setGameTurnState: (state: GameTurnState) => void;
  setCurrentPlayer: (name: string) => void;
  setDiceResult: (result: number | null) => void;
  setDiceValues: (values: [number, number] | null) => void;
  setDiceRolling: (rolling: boolean) => void;
  setMapCentre: (centre: [number, number]) => void;
  setMapClickPosition: (position: MapClickPosition | null) => void;
  setMapZoom: (zoom: number) => void;
  setSelectedGridSquares: (grids: SelectedGrid[]) => void;
  addSelectedGridSquare: (grid: SelectedGrid) => void;
  removeSelectedGridSquare: (index: number) => void;
  setMovementPath: (path: string[]) => void;
  addToMovementPath: (gridKey: string) => void;
  removeFromMovementPath: (gridKey: string) => void;
  setPlayerStartGridKey: (gridKey: string | null) => void;
  canSelectGrid: (gridKey: string) => boolean;
  getLastPathGridKey: () => string | null;
  setPlayerZoomRequest: (name: string | null) => void;
  clearGridSelections: () => void;
  updatePlayerPosition: (playerName: string, position: [number, number]) => void;
  movePlayerTo: (playerName: string, newPosition: [number, number]) => void;
  handleDiceRoll: (result: number) => void;
  handleEndTurn: () => void;
  playerRouteReceived: (playerName: string) => void;
  initialisePlayers: (startingPosition: [number, number]) => void;
  setSessionId: (sessionId: string | null) => void;
  setPlayerId: (playerId: string | null) => void;
  setSessionCode: (code: string | null) => void;
  setLocalPlayerName: (name: string | null) => void;
  setPendingServerUpdate: (pending: boolean) => void;
  setPhase: (phase: GamePhase) => void;
  setCreatorPlayerId: (id: string | null) => void;
  setSelectedPois: (pois: SelectedPoi[] | null) => void;
  setPoiCandidates: (candidates: SelectedPoi[] | null) => void;
  setWinnerName: (name: string | null) => void;
  setTokenInventory: (inventory: Record<string, number>) => void;
  setActivityLog: (log: ActivityEntry[]) => void;
  setPendingEndTurn: (pending: boolean) => void;
  setPickingPlayerIndex: (index: number) => void;
  setActivePickingCategory: (category: PoiCategory | null) => void;
  seenPoiIds: Record<string, string[]>;
  addSeenPoi: (category: string, osmId: string) => void;
  isCreator: () => boolean;
  leaveSession: () => void;
}

const defaultZoom = 7;

export const useGameStore = create<GameState>()(
  persist(
    (set, get) => ({
      players: [],
      gameTurnState: GameTurnState.ROLL_DICE,
      currentPlayerName: null,
      diceResult: null,
      diceValues: null,
      diceRolling: false,
      mapCentre: null,
      mapClickPosition: null,
      mapZoom: defaultZoom,
      selectedGridSquares: [],
      movementPath: [],
      playerStartGridKey: null,
      playerZoomRequest: null,
      gridClearRequest: 0,
      areaSize: DEFAULT_AREA_SIZE,
      gameBounds: null,
      sessionId: null,
      playerId: null,
      sessionCode: null,
      localPlayerName: null,
      reachableGrids: null,
      selectedEndpoint: null,
      pendingServerUpdate: false,
      phase: "lobby" as GamePhase,
      creatorPlayerId: null,
      race: null,
      turnResult: null,
      setTurnResult: (collected, cards) => set({ turnResult: collected.length || cards.length ? { collected, cards } : null }),
      selectedPois: null,
      poiCandidates: null,
      winnerName: null,
      showPreviewPaths: true,
      showAllRoutes: false,
      botDelay: 3000,
      setBotDelay: (botDelay) => set({ botDelay }),
      roadDataStatus: "idle" as const,
      requestPreviewRecompute: 0,
      cardTrigger: null,
      pickingPlayerIndex: 0,
      activePickingCategory: null,
      previewPaths: [],
      previewPathIndex: 0,
      pendingEndTurn: false,
      remotePreviewPath: null,
      pathDiagnostics: null,
      cardDestinationKeys: [],
      startPosition: null,
      tokenInventory: {},
      activityLog: [],
      seenPoiIds: {},

      setStartPosition: (startPosition) => set({ startPosition }),
      setRemotePreviewPath: (remotePreviewPath) => set({ remotePreviewPath }),
      setPathDiagnostics: (pathDiagnostics) => set({ pathDiagnostics }),
      setShowPreviewPaths: (showPreviewPaths) => set({ showPreviewPaths }),
      setShowAllRoutes: (showAllRoutes) => set({ showAllRoutes }),
      setRoadDataStatus: (roadDataStatus) => set({ roadDataStatus }),
      triggerPreviewRecompute: () => set((state) => ({
        requestPreviewRecompute: state.requestPreviewRecompute + 1,
        showPreviewPaths: true,
        movementPath: [],
        previewPaths: [],
        previewPathIndex: 0,
      })),

      setPreviewPaths: (previewPaths) => set({ previewPaths, previewPathIndex: 0 }),

      setPreviewPathIndex: (previewPathIndex) => set({ previewPathIndex }),

      cyclePreviewPath: (direction) => {
        const { race, previewPaths, previewPathIndex } = get();
        const count = race?.blocks.length || race?.rides.length || previewPaths.length;
        if (count === 0) return;
        const next = (previewPathIndex + direction + count) % count;
        set({ previewPathIndex: next });
      },

      confirmPreviewPath: () => {
        const { previewPaths, previewPathIndex, diceResult, gameBounds, cardTrigger } = get();
        if (previewPaths.length === 0 || !diceResult) return;
        const path = previewPaths[previewPathIndex];
        if (!path) return;
        set({
          movementPath: path,
          selectedEndpoint: path[path.length - 1] ?? null,
          previewPaths: [],
          previewPathIndex: 0,
          cardTrigger: cardTrigger ?? cardTriggerForPath(path, gameBounds, railwayStations()),
        });
      },

      setCardTrigger: (cardTrigger) => set({ cardTrigger }),
      setCardDestinationKeys: (cardDestinationKeys) => set({ cardDestinationKeys }),

      handleCardRelocation: (destinationGridKey, remainingMoves) => {
        const state = get();
        const destination = gridKeyToLatLng(destinationGridKey);

        set({
          players: state.players.map((player) =>
            player.name === state.currentPlayerName
              ? { ...player, previousPosition: player.position, position: destination }
              : player
          ),
          selectedGridSquares: [],
          movementPath: [],
          selectedEndpoint: null,
          cardTrigger: null,
        });

        if (remainingMoves > 0) {
          const occupied = occupiedGridKeys(state.players, state.currentPlayerName ?? "");
          const obstructionKeys = useDeckStore.getState().obstructions.map((o) => o.gridKey);
          for (const key of obstructionKeys) {
            occupied.add(key);
          }
          const reachable = reachableRoadGrids(destinationGridKey, remainingMoves, occupied, state.gameBounds);

          set({
            diceResult: remainingMoves,
            playerStartGridKey: destinationGridKey,
            reachableGrids: reachable,
            selectedEndpoint: null,
            gridClearRequest: get().gridClearRequest + 1,
            requestPreviewRecompute: get().requestPreviewRecompute + 1,
            showPreviewPaths: true,
            previewPaths: [],
            previewPathIndex: 0,
          } as Partial<GameState> as GameState);
        }
      },
      setReachableGrids: (reachableGrids) => set({ reachableGrids }),

      setSelectedEndpoint: (selectedEndpoint) => set({ selectedEndpoint }),

      setAreaSize: (areaSize) => set({ areaSize }),

      setGameBounds: (gameBounds) => set({ gameBounds }),

      setPlayers: (players) => set({ players }),

      setGameTurnState: (gameTurnState) => set({ gameTurnState }),

      setCurrentPlayer: (currentPlayerName) => set({ currentPlayerName }),

      setDiceResult: (diceResult) => set({ diceResult }),

      setDiceValues: (diceValues) => set({ diceValues }),
      setDiceRolling: (diceRolling) => set({ diceRolling }),

      setMapCentre: (mapCentre) => set({ mapCentre }),

      setMapClickPosition: (mapClickPosition) => set({ mapClickPosition }),

      setMapZoom: (mapZoom) => set({ mapZoom }),

      setSelectedGridSquares: (selectedGridSquares) => set({ selectedGridSquares }),

      addSelectedGridSquare: (grid) => set((state) => ({
        selectedGridSquares: [...state.selectedGridSquares, grid],
      })),

      removeSelectedGridSquare: (index) => set((state) => ({
        selectedGridSquares: state.selectedGridSquares.filter((_, i) => i !== index),
      })),

      setMovementPath: (movementPath) => set({ movementPath }),

      addToMovementPath: (gridKey) => set((state) => ({
        movementPath: [...state.movementPath, gridKey],
      })),

      removeFromMovementPath: (gridKey) => set((state) => {
        const index = state.movementPath.indexOf(gridKey);
        if (index === -1) return state;
        if (index === state.movementPath.length - 1) {
          return { movementPath: state.movementPath.slice(0, -1) };
        }
        return state;
      }),

      setPlayerStartGridKey: (playerStartGridKey) => set({ playerStartGridKey }),

      canSelectGrid: (gridKey) => {
        const state = get();
        if (!state.diceResult) {
          log.debug("canSelectGrid: no diceResult");
          return false;
        }
        if (!state.reachableGrids) {
          log.debug("canSelectGrid: no reachableGrids");
          return false;
        }
        if (gridKey === state.playerStartGridKey) {
          log.debug("canSelectGrid: clicked start grid");
          return false;
        }
        if (!state.reachableGrids.has(gridKey)) {
          log.debug("canSelectGrid: grid", gridKey, "not in reachableGrids (size:", state.reachableGrids.size, ")");
          return false;
        }
        return true;
      },

      getLastPathGridKey: () => {
        const state = get();
        if (state.movementPath.length === 0) {
          return state.playerStartGridKey;
        }
        return state.movementPath[state.movementPath.length - 1];
      },

      setPlayerZoomRequest: (playerZoomRequest) => set({ playerZoomRequest }),

      clearGridSelections: () => set((state) => ({
        selectedGridSquares: [],
        movementPath: [],
        gridClearRequest: state.gridClearRequest + 1,
        selectedEndpoint: null,
        previewPaths: [],
        previewPathIndex: 0,
      })),

      updatePlayerPosition: (playerName, position) => {
        log.debug("updatePlayerPosition:", playerName, "to:", position);
        return set((state) => ({
          players: state.players.map((player) =>
            player.name === playerName ? { ...player, position } : player
          ),
        }));
      },

      movePlayerTo: (playerName, newPosition) => {
        log.debug("movePlayerTo:", playerName, "newPosition:", newPosition);
        return set((state) => ({
          players: state.players.map((player) =>
            player.name === playerName
              ? { ...player, previousPosition: player.position, position: newPosition }
              : player
          ),
        }));
      },

      handleDiceRoll: (result) => {
        const state = get();
        const currentPlayer = state.players.find(
          (p) => p.name === state.currentPlayerName
        );
        if (!currentPlayer) {
          set({ diceResult: result, gameTurnState: GameTurnState.DICE_ROLLED });
          return;
        }

        const startGridKey = latLngToGridKey(currentPlayer.position[0], currentPlayer.position[1]);
        const allPositions = state.players.map(p => `${p.name}=[${p.position[0].toFixed(5)},${p.position[1].toFixed(5)}]`).join(" ");
        log.info(`handleDiceRoll: player="${currentPlayer.name}" rolled=${result} startGrid=${startGridKey} position=[${currentPlayer.position[0].toFixed(5)},${currentPlayer.position[1].toFixed(5)}] roadDataLoaded=${isRoadDataLoaded()}`);
        log.info(`handleDiceRoll: all players: ${allPositions}`);

        const occupied = occupiedGridKeys(state.players, state.currentPlayerName ?? "");
        const obstructionKeys = useDeckStore.getState().obstructions.map((o) => o.gridKey)
        for (const key of obstructionKeys) {
          occupied.add(key)
        }
        const reachable = reachableRoadGrids(startGridKey, result, occupied, state.gameBounds);
        log.info(`handleDiceRoll: reachable=${reachable.size} grids, occupied=${occupied.size} blocked`);

        if (!isRoadDataLoaded()) {
          log.warn("handleDiceRoll: road data not loaded yet, will recompute when ready");
          onRoadDataReady(() => {
            const s = get();
            if (s.gameTurnState === GameTurnState.DICE_ROLLED && s.diceResult === result && s.playerStartGridKey === startGridKey) {
              const occ = occupiedGridKeys(s.players, s.currentPlayerName ?? "");
              const obs = useDeckStore.getState().obstructions.map((o) => o.gridKey);
              for (const k of obs) occ.add(k);
              const updated = reachableRoadGrids(startGridKey, result, occ, s.gameBounds);
              log.info("handleDiceRoll: road data loaded, recomputed reachable grids:", updated.size);
              set((prev) => ({
                reachableGrids: updated,
                requestPreviewRecompute: prev.requestPreviewRecompute + 1,
              } as Partial<GameState> as GameState));
            }
          });
        }

        set({
          diceResult: result,
          gameTurnState: GameTurnState.DICE_ROLLED,
          playerStartGridKey: startGridKey,
          reachableGrids: reachable,
          selectedEndpoint: null,
        } as Partial<GameState> as GameState);
      },

      handleEndTurn: () => {
        const state = get();

        let routeCoords: [number, number][] | null = null;

        if (state.movementPath.length > 0 && state.currentPlayerName && state.playerStartGridKey) {
          const currentPlayer = state.players.find((p) => p.name === state.currentPlayerName);
          const startCoord: [number, number] = currentPlayer
            ? [currentPlayer.position[0], currentPlayer.position[1]]
            : gridKeyToLatLng(state.playerStartGridKey);
          routeCoords = [
            startCoord,
            ...state.movementPath.map((key) => gridKeyToLatLng(key)),
          ];

          const lastGridKey = state.movementPath[state.movementPath.length - 1];
          const destination = gridKeyToLatLng(lastGridKey);

          set({
            players: state.players.map((player) =>
              player.name === state.currentPlayerName
                ? {
                    ...player,
                    previousPosition: player.position,
                    position: destination,
                    completedRoute: routeCoords,
                  }
                : player
            ),
          });
        }

        const updatedState = get();
        const currentIndex = updatedState.players.findIndex(
          (p) => p.name === updatedState.currentPlayerName
        );
        const nextIndex = (currentIndex + 1) % updatedState.players.length;
        const nextPlayer = updatedState.players[nextIndex];

        set({
          gameTurnState: GameTurnState.ROLL_DICE,
          currentPlayerName: nextPlayer?.name ?? null,
          diceResult: null,
          diceValues: null,
          diceRolling: false,
          selectedGridSquares: [],
          movementPath: [],
          playerStartGridKey: null,
          gridClearRequest: updatedState.gridClearRequest + 1,
          reachableGrids: null,
          selectedEndpoint: null,
          previewPaths: [],
          previewPathIndex: 0,
          cardTrigger: null,
          pendingEndTurn: false,
        });
      },

      playerRouteReceived: (playerName) => {
        const state = get();
        const movedPlayer = state.players.find((p) => p.name === playerName && p.completedRoute !== null);
        log.debug("playerRouteReceived: movedPlayer:", movedPlayer?.name);
        if (movedPlayer) {
          set({
            players: state.players.map((player) =>
              player.name === movedPlayer.name
                ? { ...player, previousPosition: null, completedRoute: null }
                : player
            ),
          });
        }
      },

      initialisePlayers: (startingPosition) => {
        const players: Player[] = CAR_STYLES.slice(0, 3).map((iconType, index) => ({
          name: `Player ${index + 1}`,
          iconType,
          position: [
            startingPosition[0] + 0.00014023745552549371 * index,
            startingPosition[1] + -0.0002467632293701172 * index,
          ] as [number, number],
          previousPosition: null,
          completedRoute: null,
          visitedPois: [],
          tokens: {},
          hasReturnedToStart: false,
        }))

        set({
          players,
          currentPlayerName: players[0].name,
          gameTurnState: GameTurnState.ROLL_DICE,
          playerZoomRequest: players[0].name,
        })
      },

      setSessionId: (sessionId) => set({ sessionId }),

      setPlayerId: (playerId) => set({ playerId }),

      setSessionCode: (sessionCode) => set({ sessionCode }),

      setLocalPlayerName: (localPlayerName) => set({ localPlayerName }),

      setPendingServerUpdate: (pendingServerUpdate) => set({ pendingServerUpdate }),

      setPhase: (phase) => set({ phase }),

      setCreatorPlayerId: (creatorPlayerId) => set({ creatorPlayerId }),

      setSelectedPois: (selectedPois) => set({ selectedPois }),

      setPoiCandidates: (poiCandidates) => set({ poiCandidates }),

      setWinnerName: (winnerName) => set({ winnerName }),

      setTokenInventory: (tokenInventory) => set({ tokenInventory }),

      setActivityLog: (activityLog) => set({ activityLog }),

      setPendingEndTurn: (pendingEndTurn) => set({ pendingEndTurn }),

      setPickingPlayerIndex: (pickingPlayerIndex) => set({ pickingPlayerIndex }),

      setActivePickingCategory: (activePickingCategory) => set({ activePickingCategory }),

      addSeenPoi: (category, osmId) => {
        const current = get().seenPoiIds;
        const list = current[category] ?? [];
        if (list.includes(osmId)) return;
        set({ seenPoiIds: { ...current, [category]: [...list, osmId] } });
      },

      isCreator: () => {
        const state = get();
        return state.playerId !== null && state.playerId === state.creatorPlayerId;
      },

      leaveSession: () => {
        setPathfindingBounds(null);
        useChatStore.getState().clearMessages();
        return set({
          sessionId: null,
          playerId: null,
          sessionCode: null,
          localPlayerName: null,
          areaSize: DEFAULT_AREA_SIZE,
          gameBounds: null,
          players: [],
          currentPlayerName: null,
          gameTurnState: GameTurnState.ROLL_DICE,
          reachableGrids: null,
          selectedEndpoint: null,
          phase: "lobby" as GamePhase,
          creatorPlayerId: null,
          race: null,
          turnResult: null,
          selectedPois: null,
          poiCandidates: null,
          winnerName: null,
          pickingPlayerIndex: 0,
          activePickingCategory: null,
          tokenInventory: {},
          activityLog: [],
          seenPoiIds: {},
          cardDestinationKeys: [],
          startPosition: null,
        });
      },
    }),
    {
      name: "oscillation-game",
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({
        mapZoom: state.mapZoom,
        mapCentre: state.mapCentre,
        sessionId: state.sessionId,
        playerId: state.playerId,
        sessionCode: state.sessionCode,
        localPlayerName: state.localPlayerName,
        currentPlayerName: state.currentPlayerName,
        areaSize: state.areaSize,
        phase: state.phase,
        creatorPlayerId: state.creatorPlayerId,
        showPreviewPaths: state.showPreviewPaths,
        showAllRoutes: state.showAllRoutes,
        botDelay: state.botDelay,
        diceValues: state.diceValues,
        seenPoiIds: state.seenPoiIds,
      }),
    }
  )
);

export const useCurrentPlayer = () => {
  const { players, currentPlayerName } = useGameStore(useShallow((s) => ({ players: s.players, currentPlayerName: s.currentPlayerName })));
  return players.find((p) => p.name === currentPlayerName);
};

export const usePlayer = (playerName: string) => {
  const players = useGameStore((state) => state.players);
  return players.find((p) => p.name === playerName);
};
