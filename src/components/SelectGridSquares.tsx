"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { useMap } from "react-leaflet";
import { toast } from "sonner";
import L from "leaflet";
import { trpc } from "@/lib/trpc/client";
import { useGameStore, occupiedGridKeys, GameTurnState } from "@/stores/game-store";
import { useDeckStore } from "@/stores/deck-store";
import { latLngToGridKey, pathFollowsRoad, shortestPath, reachableRoadGrids, isRoadDataLoaded, onRoadDataReady, gridHasABRoad, nearestABRoadGrid, gridHasRoad, loadRoadData, gridKeyToLatLng, roadPathThroughGrids, roadDataCoversPosition, isGridOutsideBounds, pathsAtExactSteps, railwayStations } from "@/lib/road-data";
import { AREA_SIZE_PRESETS } from "@/lib/area-size";
import { gridKeyToLatLngs } from "@/lib/grid-polygon";
import { firstPathTrigger } from "@/lib/deck-triggers";
import { type GameBounds } from "@/lib/area-size";
import { colours, log } from "@/lib/utils";

type OscLayerType = "identified" | "preview" | "endpoint" | "route" | "card-destination";

class IdentifiedPolygon extends L.Polygon {
  _oscType: OscLayerType = "identified";
  firstLatLong: L.LatLng;
  gridKey: string;

  constructor(gridSquareLatLongs: L.LatLng[], gridKey: string, options?: L.PolylineOptions) {
    super(gridSquareLatLongs, options);
    this.firstLatLong = gridSquareLatLongs[0];
    this.gridKey = gridKey;
  }
}

class PreviewPolygon extends L.Polygon {
  _oscType: OscLayerType = "preview";
  gridKey: string;

  constructor(gridSquareLatLongs: L.LatLng[], gridKey: string, options?: L.PolylineOptions) {
    super(gridSquareLatLongs, options);
    this.gridKey = gridKey;
  }
}

class EndpointPolygon extends L.Polygon {
  _oscType: OscLayerType = "endpoint";
  gridKey: string;

  constructor(gridSquareLatLongs: L.LatLng[], gridKey: string, options?: L.PolylineOptions) {
    super(gridSquareLatLongs, options);
    this.gridKey = gridKey;
  }
}

class RemotePreviewPolygon extends L.Polygon {
  gridKey: string;

  constructor(gridSquareLatLongs: L.LatLng[], gridKey: string, options?: L.PolylineOptions) {
    super(gridSquareLatLongs, options);
    this.gridKey = gridKey;
  }
}

class RoutePolyline extends L.Polyline {
  _oscType: OscLayerType = "route";

  constructor(latlngs: L.LatLngExpression[], options?: L.PolylineOptions) {
    super(latlngs, options);
  }
}

class CardDestinationPolygon extends L.Polygon {
  _oscType: OscLayerType = "card-destination";
  gridKey: string;

  constructor(gridSquareLatLongs: L.LatLng[], gridKey: string, options?: L.PolylineOptions) {
    super(gridSquareLatLongs, options);
    this.gridKey = gridKey;
  }
}

function oscType(layer: L.Layer): OscLayerType | undefined {
  return (layer as unknown as Record<string, unknown>)._oscType as OscLayerType | undefined;
}

function isIdentifiedPolygon(layer: L.Layer): layer is IdentifiedPolygon {
  return oscType(layer) === "identified";
}

function isPreviewPolygon(layer: L.Layer): layer is PreviewPolygon {
  return oscType(layer) === "preview";
}

function isEndpointPolygon(layer: L.Layer): layer is EndpointPolygon {
  return oscType(layer) === "endpoint";
}

function isRoutePolyline(layer: L.Layer): layer is RoutePolyline {
  return oscType(layer) === "route";
}

function isRemotePreviewPolygon(layer: L.Layer): layer is RemotePreviewPolygon {
  return layer instanceof RemotePreviewPolygon;
}

function isCardDestinationPolygon(layer: L.Layer): layer is CardDestinationPolygon {
  return oscType(layer) === "card-destination";
}

export default function SelectGridSquares() {
  const map = useMap();
  const gridClearRequest = useGameStore((s) => s.gridClearRequest);
  const setSelectedGridSquares = useGameStore((s) => s.setSelectedGridSquares);
  const setMovementPath = useGameStore((s) => s.setMovementPath);
  const setSelectedEndpoint = useGameStore((s) => s.setSelectedEndpoint);
  const gameTurnState = useGameStore((s) => s.gameTurnState);
  const diceResult = useGameStore((s) => s.diceResult);
  const movementPath = useGameStore((s) => s.movementPath);
  const playerStartGridKey = useGameStore((s) => s.playerStartGridKey);
  const showPreviewPaths = useGameStore((s) => s.showPreviewPaths);
  const requestPreviewRecompute = useGameStore((s) => s.requestPreviewRecompute);
  const previewPaths = useGameStore((s) => s.previewPaths);
  const previewPathIndex = useGameStore((s) => s.previewPathIndex);
  const remotePreviewPath = useGameStore((s) => s.remotePreviewPath);
  const sessionId = useGameStore((s) => s.sessionId);
  const cardDestinationKeys = useGameStore((s) => s.cardDestinationKeys);
  const updatePreviewPath = trpc.game.updatePreviewPath.useMutation();
  const placeObstructionMutation = trpc.game.placeObstruction.useMutation();
  const removeObstructionMutation = trpc.game.removeObstruction.useMutation();

  log.debug("SelectGridSquares render, turnState:", gameTurnState, "dice:", diceResult);

  const prevIndexRef = useRef(previewPathIndex);
  const drawnPathRef = useRef<string[] | null>(null);
  const fitBoundsDiceRef = useRef<number | null>(null);

  function checkMidMovementTrigger(path: string[], gameBounds: GameBounds | null) {
    const trigger = firstPathTrigger(path, gameBounds, railwayStations());
    if (!trigger) return;
    useGameStore.getState().setCardTrigger(trigger);
  }

  function clearPathPolygons() {
    map.eachLayer((layer) => {
      if (isIdentifiedPolygon(layer) || isRoutePolyline(layer)) {
        layer.remove();
      }
    });
  }

  function clearPreviewPolygons() {
    map.eachLayer((layer) => {
      if (isPreviewPolygon(layer) || isRoutePolyline(layer)) {
        layer.remove();
      }
    });
  }

  function clearEndpointPolygons() {
    map.eachLayer((layer) => {
      if (isEndpointPolygon(layer)) {
        layer.remove();
      }
    });
  }

  function clearRemotePreviewPolygons() {
    map.eachLayer((layer) => {
      if (isRemotePreviewPolygon(layer)) {
        layer.remove();
      }
    });
  }

  function drawRemotePreviewPath(path: string[]) {
    clearRemotePreviewPolygons();
    for (let i = 0; i < path.length; i++) {
      const key = path[i];
      const latLngs = gridKeyToLatLngs(map, key);
      const isLast = i === path.length - 1;
      const polygon = new RemotePreviewPolygon(latLngs, key, {
        interactive: false,
        color: colours.remotePreview,
        weight: isLast ? 3 : 2,
        fillOpacity: isLast ? 0.5 : 0.25,
        fillColor: colours.remotePreview,
      });
      polygon.addTo(map);
    }
  }

  function clearCardDestinationPolygons() {
    map.eachLayer((layer) => {
      if (isCardDestinationPolygon(layer)) {
        layer.remove();
      }
    });
  }

  function drawCardDestinations(keys: string[]) {
    clearCardDestinationPolygons();
    for (const key of keys) {
      const latLngs = gridKeyToLatLngs(map, key);
      const polygon = new CardDestinationPolygon(latLngs, key, {
        interactive: false,
        color: "#f59e0b",
        weight: 3,
        fillOpacity: 0.35,
        fillColor: "#f59e0b",
        dashArray: "6 4",
      });
      polygon.addTo(map);
    }
  }

  function drawEndpoints(endpointKeys: string[]) {
    clearEndpointPolygons();
    for (const key of endpointKeys) {
      const latLngs = gridKeyToLatLngs(map, key);
      const polygon = new EndpointPolygon(latLngs, key, {
        interactive: true,
        color: colours.exactEndpoint,
        weight: 3,
        fillOpacity: 0.5,
        fillColor: colours.exactEndpoint,
      });
      polygon.addTo(map);
    }
  }

  function drawPreviewPaths(paths: string[][], index: number) {
    clearPreviewPolygons();

    const { currentPlayerName, players, showAllRoutes, playerStartGridKey: startKey } = useGameStore.getState();
    const currentPlayer = players.find(p => p.name === currentPlayerName);
    const displayPaths = showAllRoutes ? paths : (paths[index] ? [paths[index]] : []);

    for (const path of displayPaths) {
      for (let i = 0; i < path.length - 1; i++) {
        const key = path[i];
        const latLngs = gridKeyToLatLngs(map, key);
        const polygon = new PreviewPolygon(latLngs, key, {
          interactive: true,
          color: colours.osMapsPurple,
          weight: 2,
          fillOpacity: 0.35,
        });
        polygon.addTo(map);
      }

      if (!currentPlayer || path.length === 0) continue;

      const roadPoints = roadPathThroughGrids(currentPlayer.position, path, startKey);
      const routePoints: L.LatLngTuple[] = roadPoints.map(([lat, lng]) => [lat, lng] as L.LatLngTuple);
      if (routePoints.length >= 2) {
        const routeLine = new RoutePolyline(routePoints, {
          color: colours.osMapsPurple,
          opacity: 0.8,
          weight: 6,
        });
        routeLine.addTo(map);
      }
    }
  }

  function drawPath(keys: string[], maxSteps?: number) {
    drawnPathRef.current = keys;
    clearPathPolygons();
    clearPreviewPolygons();
    clearEndpointPolygons();
    const isComplete = maxSteps !== undefined && keys.length === maxSteps;
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const isLast = i === keys.length - 1 && isComplete;
      const latLngs = gridKeyToLatLngs(map, key);
      const polygon = new IdentifiedPolygon(latLngs, key, {
        interactive: true,
        color: isLast ? colours.exactEndpoint : colours.osMapsPurple,
        weight: isLast ? 3 : 2,
        fillOpacity: isLast ? 0.5 : 0.3,
      });
      polygon.addTo(map);
    }

    const grids = keys.map((key) => {
      const latLngs = gridKeyToLatLngs(map, key);
      return {
        gridSquareLatLongs: latLngs.map((ll) => ({ lat: ll.lat, lng: ll.lng })),
        gridKey: key,
      };
    });
    setSelectedGridSquares(grids);
  }

  const computeAndSetPaths = useEffectEvent(() => {
    if (!map || !showPreviewPaths) {
      clearPreviewPolygons();
      clearEndpointPolygons();
      return;
    }
    if (gameTurnState !== GameTurnState.DICE_ROLLED || !diceResult || movementPath.length > 0) {
      log.debug(`computeAndSetPaths: skipped (turnState=${gameTurnState} dice=${diceResult} startGrid=${playerStartGridKey} pathLen=${movementPath.length})`);
      return;
    }
    let effectiveStart = playerStartGridKey;
    if (!effectiveStart) {
      const { players, currentPlayerName } = useGameStore.getState();
      const currentPlayer = players.find(p => p.name === currentPlayerName);
      if (!currentPlayer) return;
      effectiveStart = latLngToGridKey(currentPlayer.position[0], currentPlayer.position[1]);
      useGameStore.getState().setPlayerStartGridKey(effectiveStart);
    }
    const playerPos = (() => {
      const { players, currentPlayerName } = useGameStore.getState();
      const p = players.find(pp => pp.name === currentPlayerName);
      return p ? { lat: p.position[0], lng: p.position[1] } : null;
    })();
    if (!isRoadDataLoaded() || (playerPos && !roadDataCoversPosition(playerPos.lat, playerPos.lng))) {
      log.warn("computeAndSetPaths: road data not loaded or does not cover player position, triggering load");
      const center = playerPos ?? map.getCenter();
      const areaSize = useGameStore.getState().areaSize;
      void loadRoadData(center.lat, center.lng, AREA_SIZE_PRESETS[areaSize].roadRadiusKm);
      return;
    }
    const { players, currentPlayerName, reachableGrids } = useGameStore.getState();
    const occupied = occupiedGridKeys(players, currentPlayerName ?? "");
    const obstructionKeys = useDeckStore.getState().obstructions.map((o) => o.gridKey);
    for (const key of obstructionKeys) {
      occupied.add(key);
    }

    const { gameBounds: bounds } = useGameStore.getState();
    const reachable = reachableGrids ?? reachableRoadGrids(effectiveStart, diceResult, occupied, bounds);
    log.info(`computeAndSetPaths: dice=${diceResult} start=${effectiveStart} reachable=${reachable.size} occupied=${occupied.size} fromStore=${reachableGrids !== null}`);
    const roadCheck = (gridKey: string) => gridHasABRoad(gridKey) || gridHasRoad(gridKey);

    let atExactSteps = 0;
    let atExactStepsABRoad = 0;
    let atExactStepsAnyRoad = 0;
    reachable.forEach((steps, gridKey) => {
      if (steps === diceResult && !occupied.has(gridKey)) {
        atExactSteps++;
        if (gridHasABRoad(gridKey)) atExactStepsABRoad++;
        if (gridHasRoad(gridKey)) atExactStepsAnyRoad++;
      }
    });

    const endpoints: string[] = [];
    reachable.forEach((steps, gridKey) => {
      if (steps === diceResult && !occupied.has(gridKey) && gridHasABRoad(gridKey)) {
        endpoints.push(gridKey);
      }
    });

    if (endpoints.length === 0) {
      reachable.forEach((steps, gridKey) => {
        if (steps === diceResult && !occupied.has(gridKey) && gridHasRoad(gridKey)) {
          endpoints.push(gridKey);
        }
      });
    }

    const endpointSet = new Set(endpoints)
    let paths = pathsAtExactSteps(effectiveStart, diceResult, occupied, bounds)
      .filter((path) => endpointSet.has(path[path.length - 1]))

    if (paths.length === 0) {
      const furthest: string[] = [];
      let maxDist = 0;
      reachable.forEach((steps, gridKey) => {
        if (!occupied.has(gridKey) && roadCheck(gridKey)) {
          if (steps > maxDist) {
            maxDist = steps;
            furthest.length = 0;
            furthest.push(gridKey);
          } else if (steps === maxDist) {
            furthest.push(gridKey);
          }
        }
      });
      const furthestSet = new Set(furthest)
      paths = pathsAtExactSteps(effectiveStart, maxDist || diceResult, occupied, bounds)
        .filter((path) => furthestSet.has(path[path.length - 1]))
      if (paths.length === 0) {
        for (const endpoint of furthest) {
          const path = shortestPath(effectiveStart, endpoint, diceResult, occupied, bounds);
          if (path) {
            paths.push(path);
          }
        }
      }
    }

    const { selectedPois, localPlayerName } = useGameStore.getState()
    const localPlayer = players.find((p) => p.name === localPlayerName)
    const visited = new Set(localPlayer?.visitedPois ?? [])
    const targets = (selectedPois ?? []).filter((poi) => !visited.has(`${poi.category}:${poi.osmId}`))
    if (targets.length > 0 && paths.length > 1) {
      const score = (path: string[]) => {
        const end = path[path.length - 1]
        const [lat, lng] = gridKeyToLatLng(end)
        let best = Infinity
        for (const poi of targets) {
          const dLat = lat - poi.lat
          const dLng = lng - poi.lng
          const dist = dLat * dLat + dLng * dLng
          if (dist < best) best = dist
        }
        return best
      }
      paths.sort((a, b) => score(a) - score(b))
    }

    const MAX_PREVIEW_PATHS = 20
    if (paths.length > MAX_PREVIEW_PATHS) {
      paths = paths.slice(0, MAX_PREVIEW_PATHS)
    }
    log.info(`computeAndSetPaths: ${endpoints.length} exact-step endpoints → ${paths.length} valid paths (reachable=${reachable.size} dice=${diceResult})`);

    useGameStore.getState().setPathDiagnostics({
      dice: diceResult,
      reachable: reachable.size,
      atExactSteps,
      atExactStepsABRoad,
      atExactStepsAnyRoad,
      occupied: occupied.size,
      pathsFound: paths.length,
      startHasRoad: gridHasRoad(effectiveStart),
      startGridKey: effectiveStart,
      startInsideArea: !isGridOutsideBounds(effectiveStart, bounds),
    });

    const allEndpointKeys = endpoints.length > 0 ? endpoints : paths.map((p) => p[p.length - 1]);
    drawEndpoints(allEndpointKeys);

    if (allEndpointKeys.length > 0 && fitBoundsDiceRef.current !== diceResult) {
      fitBoundsDiceRef.current = diceResult;
      const [startE, startN] = effectiveStart.split("-").map(Number);
      const reachMetres = Math.max(diceResult, 3) * 1000;
      const corners = [
        gridKeyToLatLng(`${startE - reachMetres}-${startN - reachMetres}`),
        gridKeyToLatLng(`${startE + reachMetres}-${startN + reachMetres}`),
      ];
      const points: L.LatLng[] = corners.map(([lat, lng]) => L.latLng(lat, lng));
      for (const key of allEndpointKeys) {
        const [lat, lng] = gridKeyToLatLng(key);
        points.push(L.latLng(lat, lng));
      }
      map.fitBounds(L.latLngBounds(points), { padding: [24, 24] });
    }

    useGameStore.getState().setPreviewPaths(paths);

    if (paths.length > 0) {
      drawPreviewPaths(paths, 0);
    }
  });

  useEffect(() => {
    computeAndSetPaths();
  }, [map, gameTurnState, diceResult, playerStartGridKey, movementPath.length, showPreviewPaths, requestPreviewRecompute]);

  useEffect(() => {
    const unsub = onRoadDataReady(() => {
      log.info("road data ready, recomputing reachable grids and preview paths");
      const state = useGameStore.getState();
      if (state.gameTurnState === GameTurnState.DICE_ROLLED && state.diceResult) {
        let startKey = state.playerStartGridKey;
        if (!startKey) {
          const cp = state.players.find(p => p.name === state.currentPlayerName);
          if (cp) {
            startKey = latLngToGridKey(cp.position[0], cp.position[1]);
            useGameStore.getState().setPlayerStartGridKey(startKey);
          }
        }
        if (startKey) {
          const occupied = occupiedGridKeys(state.players, state.currentPlayerName ?? "");
          const obstructionKeys = useDeckStore.getState().obstructions.map((o) => o.gridKey);
          for (const key of obstructionKeys) {
            occupied.add(key);
          }
          const reachable = reachableRoadGrids(startKey, state.diceResult, occupied, state.gameBounds);
          useGameStore.getState().setReachableGrids(reachable);
        }
      }
      computeAndSetPaths();
    });
    return unsub;
  }, []);

  const followMovementPath = useEffectEvent(() => {
    let prevLen = useGameStore.getState().movementPath.length;
    const unsub = useGameStore.subscribe((state) => {
      const newLen = state.movementPath.length;
      if (prevLen === 0 && newLen > 0 && state.gameTurnState === GameTurnState.DICE_ROLLED && state.diceResult) {
        if (drawnPathRef.current !== state.movementPath) {
          drawPath(state.movementPath, state.diceResult);
          checkMidMovementTrigger(state.movementPath, state.gameBounds);
        }
      }
      if (newLen === 0) {
        drawnPathRef.current = null;
      }
      prevLen = newLen;
    });
    return unsub;
  });

  useEffect(() => followMovementPath(), []);

  const redrawSelectedPreview = useEffectEvent(() => {
    if (previewPathIndex === prevIndexRef.current) return;
    prevIndexRef.current = previewPathIndex;

    if (previewPaths.length === 0 || movementPath.length > 0) return;

    drawPreviewPaths(previewPaths, previewPathIndex);
  });

  useEffect(() => {
    redrawSelectedPreview();
  }, [previewPathIndex, previewPaths, movementPath.length]);

  const bindPreviewKeys = useEffectEvent(() => {
    if (gameTurnState !== GameTurnState.DICE_ROLLED || movementPath.length > 0) return;
    if (previewPaths.length === 0) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      const { movementPath: currentPath, previewPaths: currentPreviews } = useGameStore.getState();
      if (currentPath.length > 0 || currentPreviews.length === 0) return;

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        useGameStore.getState().cyclePreviewPath(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        useGameStore.getState().cyclePreviewPath(1);
      } else if (e.key === "Enter") {
        e.preventDefault();
        const { previewPaths: paths, previewPathIndex: idx, diceResult: dice, gameBounds } = useGameStore.getState();
        const path = paths[idx];
        if (path && dice) {
          useGameStore.getState().confirmPreviewPath();
          drawPath(path, dice);
          checkMidMovementTrigger(path, gameBounds);
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  useEffect(() => bindPreviewKeys(), [gameTurnState, movementPath.length, previewPaths.length]);

  const registerGridClickHandler = useEffectEvent(() => {
    const handler = (lat: number, lng: number) => {
      if (!map) return;

      const state = useGameStore.getState();
      const {
        playerStartGridKey: startKey,
        diceResult: dice,
        movementPath: path,
        players,
        currentPlayerName,
        gameTurnState: turnState,
        previewPaths: previews,
        cardTrigger: trigger,
        gameBounds: bounds,
      } = state;

      const localName = state.localPlayerName;
      const gridKey = latLngToGridKey(lat, lng);
      const deck = useDeckStore.getState();

      if (deck.isPlacingObstruction === "pick") {
        log.info("click ignored: pick an obstruction colour first");
        return;
      }

      if (deck.isPlacingObstruction) {
        const taken = new Set(deck.obstructions.map((o) => o.gridKey));
        const targetKey = nearestABRoadGrid(gridKey, 2, taken);
        if (!targetKey) {
          log.info("obstruction ignored: no free A/B road square near", gridKey);
          toast.warning("No A or B road near there. Tap closer to a pink or brown road.");
          return;
        }
        const color = deck.isPlacingObstruction as "blue" | "yellow" | "green";
        const pid = useGameStore.getState().playerId;
        if (!pid) {
          log.warn("obstruction ignored: no player id");
          toast.error("Could not place the obstruction. Try reloading the game.");
          return;
        }
        if (targetKey !== gridKey) {
          log.info("obstruction snapped from", gridKey, "to nearest A/B road square", targetKey);
        }
        const sid = useGameStore.getState().sessionId;
        if (sid) deck.setSavingObstruction(true);
        deck.addObstruction({ gridKey: targetKey, color, placedByPlayerId: pid });
        if (sid) {
          placeObstructionMutation.mutate(
            { sessionId: sid, playerId: pid, gridKey: targetKey, color },
            { onSettled: () => useDeckStore.getState().setSavingObstruction(false) }
          );
        }
        return;
      }

      if (deck.isRemovingObstruction) {
        const match = deck.obstructions.find((o) => o.gridKey === gridKey);
        if (!match) {
          log.info("remove obstruction ignored: no token on", gridKey);
          toast.info("Tap directly on an obstruction icon to remove it.");
          return;
        }
        if (deck.isRemovingObstruction !== "any" && match.color !== deck.isRemovingObstruction) {
          log.info("remove obstruction ignored: colour", match.color, "does not match", deck.isRemovingObstruction);
          toast.warning(`That one is ${match.color}. Tap a ${deck.isRemovingObstruction} obstruction instead.`);
          return;
        }
        const sid = useGameStore.getState().sessionId;
        if (sid) deck.setSavingObstruction(true);
        deck.removeObstruction(gridKey);
        if (sid) {
          removeObstructionMutation.mutate(
            { sessionId: sid, gridKey },
            { onSettled: () => useDeckStore.getState().setSavingObstruction(false) }
          );
        }
        return;
      }

      if (localName === null || localName !== currentPlayerName) {
        log.info("click ignored: not local player's turn");
        return;
      }

      if (trigger) {
        log.info("click ignored: cardTrigger active");
        return;
      }

      let effectiveStartKey = startKey;
      if (turnState !== GameTurnState.DICE_ROLLED || !dice) {
        log.info("click ignored: turnState=", turnState, "startGrid=", startKey, "dice=", dice);
        return;
      }
      if (!effectiveStartKey) {
        const currentPlayer = players.find(p => p.name === currentPlayerName);
        if (!currentPlayer) return;
        effectiveStartKey = latLngToGridKey(currentPlayer.position[0], currentPlayer.position[1]);
        log.info("click: recovered playerStartGridKey from player position:", effectiveStartKey);
        useGameStore.getState().setPlayerStartGridKey(effectiveStartKey);
      }

      log.info("click grid:", gridKey, "start:", effectiveStartKey);

      if (isGridOutsideBounds(gridKey, bounds)) {
        log.info("click ignored: grid outside game bounds", gridKey);
        return;
      }

      if (gridKey === effectiveStartKey) return;

      const occupied = occupiedGridKeys(players, currentPlayerName ?? "");
      const clickObstructions = useDeckStore.getState().obstructions.map((o) => o.gridKey);
      for (const key of clickObstructions) {
        occupied.add(key);
      }

      if (path.length > 0 && path[path.length - 1] === gridKey) {
        const newPath = path.slice(0, -1);
        setMovementPath(newPath);
        setSelectedEndpoint(newPath.length > 0 ? newPath[newPath.length - 1] : null);
        drawPath(newPath, dice);
        if (newPath.length === 0) {
          computeAndSetPaths();
        }
        return;
      }

      if (path.includes(gridKey)) return;

      if (path.length === 0 && previews.length > 0) {
        const matchIdx = previews.findIndex(p => p[p.length - 1] === gridKey);
        if (matchIdx >= 0) {
          useGameStore.getState().setPreviewPathIndex(matchIdx);
          drawPreviewPaths(previews, matchIdx);
          return;
        }
      }

      if (path.length === 0) {
        const found = shortestPath(effectiveStartKey, gridKey, dice, occupied, bounds);
        log.info("shortestPath result:", found ? `length ${found.length}` : "null", "for grid", gridKey, "roadData:", isRoadDataLoaded());
        if (found && found.length <= dice) {
          setMovementPath(found);
          setSelectedEndpoint(gridKey);
          useGameStore.getState().setPreviewPaths([]);
          drawPath(found, dice);
          checkMidMovementTrigger(found, bounds);
          return;
        }
      }

      if (path.length >= dice) {
        log.info("click ignored: path full", path.length, ">=", dice);
        return;
      }

      const lastKey = path.length > 0
        ? path[path.length - 1]
        : effectiveStartKey;

      if (!pathFollowsRoad(effectiveStartKey, [...path, gridKey])) {
        log.info("click ignored: grid", gridKey, "not connected by road to", lastKey);
        return;
      }

      const wouldBeEndpoint = path.length + 1 === dice;
      if (wouldBeEndpoint && occupied.has(gridKey)) return;

      const newPath = [...path, gridKey];
      setMovementPath(newPath);
      setSelectedEndpoint(gridKey);
      useGameStore.getState().setPreviewPaths([]);
      drawPath(newPath, dice);
      checkMidMovementTrigger(newPath, bounds);
    };

    (window as unknown as Record<string, unknown>).__oscGridClickHandler = handler;
    log.info("Grid click handler registered");

    return () => {
      (window as unknown as Record<string, unknown>).__oscGridClickHandler = null;
    };
  });

  useEffect(() => registerGridClickHandler(), [map]);

  const clearGridOnRequest = useEffectEvent(() => {
    if (gridClearRequest > 0) {
      map.eachLayer((layer) => {
        if (oscType(layer) && !isRemotePreviewPolygon(layer)) {
          layer.remove();
        }
      });
      setSelectedGridSquares([]);
      setMovementPath([]);
      useGameStore.getState().setPreviewPaths([]);
      setTimeout(() => computeAndSetPaths(), 50);
    }
  });

  useEffect(() => {
    clearGridOnRequest();
  }, [gridClearRequest, map, setSelectedGridSquares, setMovementPath]);

  const syncRemotePreview = useEffectEvent(() => {
    if (remotePreviewPath && remotePreviewPath.length > 0) {
      drawRemotePreviewPath(remotePreviewPath);
    } else {
      clearRemotePreviewPolygons();
    }
  });

  useEffect(() => {
    syncRemotePreview();
  }, [remotePreviewPath]);

  const syncCardDestinations = useEffectEvent(() => {
    if (cardDestinationKeys.length > 0) {
      drawCardDestinations(cardDestinationKeys);
    } else {
      clearCardDestinationPolygons();
    }
  });

  useEffect(() => {
    syncCardDestinations();
  }, [cardDestinationKeys]);

  const broadcastDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const broadcastPreviewPath = useEffectEvent(() => {
    if (!sessionId) return;
    const currentPath = previewPaths[previewPathIndex] ?? null;
    if (broadcastDebounceRef.current) clearTimeout(broadcastDebounceRef.current);
    broadcastDebounceRef.current = setTimeout(() => {
      updatePreviewPath.mutate({ sessionId, path: currentPath ?? null });
    }, 600);
    return () => {
      if (broadcastDebounceRef.current) clearTimeout(broadcastDebounceRef.current);
    };
  });

  useEffect(() => broadcastPreviewPath(), [previewPaths, previewPathIndex, sessionId]);

  return null;
}
