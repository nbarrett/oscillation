"use client";

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { MapContainer, TileLayer, ScaleControl } from "react-leaflet";
import { useGameStore } from "@/stores/game-store";
import { useMapStore, showsExplorerMap, MapLayers, MappingProvider, ProjectionValue } from "@/stores/map-store";
import { useRouteStore } from "@/stores/route-store";
import { log } from "@/lib/utils";
import { loadRoadData, setRoadDataStatusCallback } from "@/lib/road-data";
import "proj4leaflet";
import PlayerCar from "./PlayerCar";
import RecordMapCentreAndZoom from "./RecordMapCentreAndZoom";
import RecordMapClick from "./RecordMapClick";
import MapHighlights from "./MapHighlights";
import SelectGridSquares from "./SelectGridSquares";

import MapContextMenu from "./MapContextMenu";
import ClickPositionMarker from "./ClickPositionMarker";
import GridOverlay from "./GridOverlay";
import MapSearch from "./MapSearch";
import GameBoundary from "./GameBoundary";
import ObstructionMarkers from "./ObstructionMarkers";
import PoiCandidateMarkers from "./PoiCandidateMarkers";
import SelectedPoiMarkers from "./SelectedPoiMarkers";
import ObjectiveArrows from "./ObjectiveArrows";
import { AREA_SIZE_PRESETS } from "@/lib/area-size";
import { useShallow } from "zustand/react/shallow";

function createBritishNationalGridCRS(): L.Proj.CRS | null {
  if (typeof window === "undefined") return null;
  return new L.Proj.CRS(
    "EPSG:27700",
    "+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs",
    {
      resolutions: [896.0, 448.0, 224.0, 112.0, 56.0, 28.0, 14.0, 7.0, 3.5, 1.75],
      origin: [-238375.0, 1376256.0],
      bounds: L.bounds([-238375, -83151], [900000, 1376256]),
    }
  );
}

export default function MapWithCars() {
  const players = useGameStore((s) => s.players)
  const mapZoom = useGameStore((s) => s.mapZoom)
  const mapCentre = useGameStore((s) => s.mapCentre)
  const setMapZoom = useGameStore((s) => s.setMapZoom)
  const playerZoomRequest = useGameStore((s) => s.playerZoomRequest)
  const setPlayerZoomRequest = useGameStore((s) => s.setPlayerZoomRequest)
  const areaSize = useGameStore((s) => s.areaSize)
  const phase = useGameStore((s) => s.phase)
  const gameBounds = useGameStore((s) => s.gameBounds)
  const sessionId = useGameStore((s) => s.sessionId)
  const currentPlayerName = useGameStore((s) => s.currentPlayerName)
  const { accessToken, mapLayer, mappingProvider } = useMapStore(useShallow((s) => ({ accessToken: s.accessToken, mapLayer: s.mapLayer, mappingProvider: s.mappingProvider })));
  const calm = useMapStore((s) => s.calmMap && showsExplorerMap(s));
  const gameStart = useGameStore((s) => s.startPosition)
  const routeStart = useRouteStore((s) => s.startingPosition);
  const startingPosition = useMemo(
    () => (gameStart ? { lat: gameStart[0], lng: gameStart[1] } : routeStart),
    [gameStart, routeStart]
  );

  const [map, setMap] = useState<L.Map | null>(null);
  const [britishNationalGridCRS] = useState<L.Proj.CRS | null>(createBritishNationalGridCRS);
  const fittedSessionRef = useRef<string | null>(null);

  const mapLayerAttributes = MapLayers[mapLayer];

  const usesBritishNationalGrid =
    mappingProvider !== MappingProvider.OPEN_STREET_MAPS &&
    mapLayerAttributes?.layerParameters?.tileMatrixSet === ProjectionValue.ESPG_27700;

  const crs = usesBritishNationalGrid && britishNationalGridCRS ? britishNationalGridCRS : L.CRS.EPSG3857;
  const canRender = mapLayerAttributes && startingPosition && (!usesBritishNationalGrid || britishNationalGridCRS);
  const playerToZoom = players.find((p) => p.name === playerZoomRequest);
  const activePlayer = players.find(p => p.completedRoute) ?? players.find((p) => p.name === currentPlayerName);
  const activeLat = activePlayer?.position[0] ?? null;
  const activeLng = activePlayer?.position[1] ?? null;
  const mapKey = `map-${usesBritishNationalGrid ? "27700" : "3857"}`;

  
  useEffect(() => {
    if (!map) return;
    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(map.getContainer());
    return () => resize.disconnect();
  }, [map]);

  useEffect(() => {
    setRoadDataStatusCallback((status) => {
      useGameStore.getState().setRoadDataStatus(status);
    });
  }, []);

  useEffect(() => {
    if (map && startingPosition) {
      void loadRoadData(startingPosition.lat, startingPosition.lng, AREA_SIZE_PRESETS[areaSize].roadRadiusKm);
    }
  }, [map, startingPosition, areaSize]);

  useEffect(() => {
    if (playerToZoom && map) {
      log.debug("zooming to player:", playerToZoom.name, "position:", playerToZoom.position);
      map.setView(playerToZoom.position, usesBritishNationalGrid ? 7 : 14, { animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches });
      setPlayerZoomRequest(null);
    }
  }, [playerToZoom, map, setPlayerZoomRequest, usesBritishNationalGrid]);

  useEffect(() => {
    if (!map || phase !== "playing" || activeLat === null || activeLng === null) return;
    const target = L.latLng(activeLat, activeLng);
    if (map.getBounds().pad(-0.15).contains(target)) return;
    log.debug("panning to active player:", currentPlayerName, "position:", target);
    map.panTo(target);
  }, [map, phase, currentPlayerName, activeLat, activeLng]);

  useEffect(() => {
    if (!map || !gameBounds || !sessionId || phase === "picking") return;
    if (fittedSessionRef.current === sessionId) return;
    fittedSessionRef.current = sessionId;
    if (useGameStore.getState().diceValues) return;
    map.fitBounds(
      [[gameBounds.south, gameBounds.west], [gameBounds.north, gameBounds.east]],
      { padding: [20, 20] }
    );
  }, [map, phase, gameBounds, sessionId]);

  useEffect(() => {
    log.debug("zoom:", mapZoom, "mapLayerAttributes:", mapLayerAttributes, "usesBritishNationalGrid:", usesBritishNationalGrid);
    if (usesBritishNationalGrid) {
      if (mapZoom < mapLayerAttributes?.minZoom) {
        log.debug("zoom:", mapZoom, "below minZoom:", mapLayerAttributes.minZoom);
        setMapZoom(mapLayerAttributes.minZoom);
      } else if (mapZoom > mapLayerAttributes?.maxZoom) {
        log.debug("zoom:", mapZoom, "above maxZoom:", mapLayerAttributes.maxZoom);
        setMapZoom(mapLayerAttributes.maxZoom);
      }
    }
  }, [usesBritishNationalGrid, mapLayerAttributes, mapZoom, setMapZoom]);

  const buildTileUrl = useCallback(() => {
    const key = accessToken?.access_token;
    if (!key) return null;

    switch (mappingProvider) {
      case MappingProvider.OPEN_STREET_MAPS:
        return "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
      case MappingProvider.OS_MAPS_ZXY:
        return `https://api.os.uk/maps/raster/v1/zxy/${mapLayerAttributes?.layerParameters?.layer}/{z}/{x}/{y}.png?key=${key}`;
      case MappingProvider.OS_MAPS_WMTS:
        const params = mapLayerAttributes
          ? Object.entries(mapLayerAttributes.layerParameters)
              .map(([k, v]) => `${k}=${v}`)
              .join("&")
          : "";
        return `https://api.os.uk/maps/raster/v1/wmts?key=${key}&${params}`;
      default:
        return null;
    }
  }, [accessToken, mappingProvider, mapLayerAttributes]);

  const tileUrl = buildTileUrl();

  if (!canRender) {
    return null;
  }

  return (
    <div className="h-full w-full">
      <MapContainer
        key={mapKey}
        crs={crs}
        whenReady={() => log.debug("map ready")}
        minZoom={usesBritishNationalGrid ? Math.max(2, mapLayerAttributes?.minZoom ?? 0) : 0}
        maxZoom={usesBritishNationalGrid ? mapLayerAttributes?.maxZoom : 18}
        zoom={mapZoom}
        center={mapCentre || [startingPosition.lat, startingPosition.lng]}
        zoomControl={false}
        scrollWheelZoom={true}
        doubleClickZoom={false}
        zoomSnap={0.25}
        zoomDelta={0.5}
        zoomAnimationThreshold={8}
        wheelPxPerZoomLevel={120}
        wheelDebounceTime={20}
        ref={(mapRef) => setMap(mapRef)}
        style={{ height: "100%" }}
      >
        {tileUrl ? (
          <TileLayer
            key={calm ? "calm" : "full"}
            className={calm ? "calm-tiles" : ""}
            url={tileUrl}
            attribution='© <a href="https://www.ordnancesurvey.co.uk/">Ordnance Survey Crown copyright and database rights 2024 OS 100018976</a>'
            keepBuffer={3}
            updateWhenZooming={false}
            updateWhenIdle={true}
          />
        ) : (
          <div>waiting for access token</div>
        )}
        {calm && <MapHighlights />}
        {phase !== "picking" && players.map((player) => (
          <PlayerCar key={player.name} player={player} />
        ))}
        <RecordMapCentreAndZoom />
        <RecordMapClick />
        <SelectGridSquares />

        <MapContextMenu />
        <ClickPositionMarker />
        <GridOverlay />
        {phase === "picking" ? (
          <PoiCandidateMarkers />
        ) : (
          <SelectedPoiMarkers />
        )}
        <MapSearch />
        <ScaleControl position="bottomleft" imperial={false} />
        <GameBoundary />
        <ObstructionMarkers />
        <ObjectiveArrows />
      </MapContainer>
    </div>
  );
}
