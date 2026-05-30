"use client";

import "leaflet/dist/leaflet.css";

import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import {
  Circle,
  CircleMarker,
  MapContainer,
  TileLayer,
  Tooltip,
  ZoomControl,
  useMap
} from "react-leaflet";

export type RadarLeafletCityPoint = {
  key: string;
  uf: string;
  city: string;
  count: number;
  totalEstimatedValue: number;
  openSoon48h: number;
  highValueCount: number;
  topAgency: string | null;
  nextDeadline: string | null;
  sampleControl: string;
  sampleObject: string | null;
  sampleAgency: string | null;
  lat: number;
  lng: number;
};

const BRAZIL_CENTER: [number, number] = [-14.235, -51.9253];
const WORLD_BOUNDS: L.LatLngBoundsExpression = [
  [-85, -180],
  [85, 180]
];

type TileProvider = {
  key: string;
  url: string;
  attribution: string;
  subdomains?: string;
};

const TILE_PROVIDERS: TileProvider[] = [
  {
    key: "carto-voyager",
    url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: "abcd"
  },
  {
    key: "osm-standard",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  },
  {
    key: "esri-world-street",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri"
  }
];

export function RadarLeafletMap({
  cities,
  selectedCityKey,
  onSelectCity,
  userCenter,
  tacticalRadius
}: {
  cities: RadarLeafletCityPoint[];
  selectedCityKey: string | null;
  onSelectCity: (key: string) => void;
  userCenter?: { lat: number; lng: number } | null;
  tacticalRadius?: {
    center: { lat: number; lng: number };
    radiusKm: number;
  } | null;
}) {
  const [tileProviderIndex, setTileProviderIndex] = useState(0);
  const tileErrorCountRef = useRef(0);
  const selectedPoint = useMemo(
    () => cities.find((item) => item.key === selectedCityKey) ?? null,
    [cities, selectedCityKey]
  );
  const tileProvider = TILE_PROVIDERS[Math.min(tileProviderIndex, TILE_PROVIDERS.length - 1)];

  return (
    <MapContainer
      center={BRAZIL_CENTER}
      zoom={4}
      minZoom={2}
      maxZoom={18}
      maxBounds={WORLD_BOUNDS}
      maxBoundsViscosity={0.65}
      zoomControl={false}
      scrollWheelZoom
      preferCanvas
      worldCopyJump
      style={{
        height: "100%",
        width: "100%"
      }}
    >
      <MapViewportController
        cities={cities}
        selectedPoint={selectedPoint}
        userCenter={userCenter ?? null}
        tacticalRadius={tacticalRadius ?? null}
      />
      <ZoomControl position="topright" />
      <TileLayer
        key={tileProvider.key}
        attribution={tileProvider.attribution}
        subdomains={tileProvider.subdomains}
        url={tileProvider.url}
        eventHandlers={{
          tileload: () => {
            tileErrorCountRef.current = 0;
          },
          tileerror: () => {
            tileErrorCountRef.current += 1;

            if (
              tileErrorCountRef.current >= 8 &&
              tileProviderIndex < TILE_PROVIDERS.length - 1
            ) {
              tileErrorCountRef.current = 0;
              setTileProviderIndex((current) =>
                Math.min(current + 1, TILE_PROVIDERS.length - 1)
              );
            }
          }
        }}
      />

      {tacticalRadius ? (
        <>
          <Circle
            center={[tacticalRadius.center.lat, tacticalRadius.center.lng]}
            radius={tacticalRadius.radiusKm * 1000}
            pathOptions={{
              color: "#2563eb",
              fillColor: "#3b82f6",
              fillOpacity: 0.08,
              opacity: 0.72,
              weight: 2
            }}
          >
            <Tooltip direction="top" offset={[0, -10]} opacity={1}>
              <span className="text-xs font-semibold text-card-foreground">
                Raio tatico de {tacticalRadius.radiusKm} km
              </span>
            </Tooltip>
          </Circle>
          <CircleMarker
            center={[tacticalRadius.center.lat, tacticalRadius.center.lng]}
            radius={6}
            pathOptions={{
              color: "#ffffff",
              fillColor: "#2563eb",
              fillOpacity: 1,
              weight: 2
            }}
          >
            <Tooltip direction="top" offset={[0, -8]} opacity={1}>
              <span className="text-xs font-semibold text-card-foreground">Centro do raio</span>
            </Tooltip>
          </CircleMarker>
        </>
      ) : null}

      {cities.map((cityPoint) => {
        const isSelected = selectedCityKey === cityPoint.key;
        const tone =
          cityPoint.openSoon48h > 0
            ? {
                fill: "#e11d48",
                stroke: "#fb7185"
              }
            : cityPoint.highValueCount > 0
              ? {
                  fill: "#d97706",
                  stroke: "#f59e0b"
                }
              : {
                  fill: "#0284c7",
                  stroke: "#38bdf8"
                };

        return (
          <CircleMarker
            key={cityPoint.key}
            center={[cityPoint.lat, cityPoint.lng]}
            radius={resolveCircleRadius(cityPoint.count, isSelected)}
            pathOptions={{
              fillColor: tone.fill,
              color: isSelected ? "#ffffff" : tone.stroke,
              weight: isSelected ? 2 : 1.2,
              fillOpacity: isSelected ? 0.95 : 0.82
            }}
            eventHandlers={{
              click: () => onSelectCity(cityPoint.key)
            }}
          >
            <Tooltip direction="top" offset={[0, -8]} sticky opacity={1}>
              <div className="max-w-[300px] space-y-1">
                <p className="text-xs font-semibold text-card-foreground">
                  {cityPoint.city}/{cityPoint.uf}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {cityPoint.count} licitacoes - {formatCurrencyCompact(cityPoint.totalEstimatedValue)}
                </p>
                {cityPoint.sampleAgency ? (
                  <p className="text-[11px] text-muted-foreground break-words">{cityPoint.sampleAgency}</p>
                ) : null}
                {cityPoint.sampleObject ? (
                  <p className="text-[11px] leading-4 text-muted-foreground break-words">
                    {truncateText(cityPoint.sampleObject, 120)}
                  </p>
                ) : (
                  <p className="text-[11px] text-muted-foreground break-all">
                    Controle: {cityPoint.sampleControl}
                  </p>
                )}
              </div>
            </Tooltip>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}

function MapViewportController({
  cities,
  selectedPoint,
  userCenter,
  tacticalRadius
}: {
  cities: RadarLeafletCityPoint[];
  selectedPoint: RadarLeafletCityPoint | null;
  userCenter: { lat: number; lng: number } | null;
  tacticalRadius: {
    center: { lat: number; lng: number };
    radiusKm: number;
  } | null;
}) {
  const map = useMap();
  const skipNextSelectedFlyRef = useRef(false);
  const boundsKey = useMemo(() => cities.map((item) => item.key).join("|"), [cities]);
  const selectedKey = selectedPoint?.key ?? null;
  const userCenterKey = userCenter ? `${userCenter.lat}:${userCenter.lng}` : null;
  const radiusKey = tacticalRadius
    ? `${tacticalRadius.center.lat}:${tacticalRadius.center.lng}:${tacticalRadius.radiusKm}`
    : null;

  useEffect(() => {
    if (tacticalRadius) {
      const latDelta = tacticalRadius.radiusKm / 111;
      const lngDelta =
        tacticalRadius.radiusKm /
        (111 * Math.max(0.2, Math.cos((tacticalRadius.center.lat * Math.PI) / 180)));
      const bounds = L.latLngBounds([
        [tacticalRadius.center.lat - latDelta, tacticalRadius.center.lng - lngDelta],
        [tacticalRadius.center.lat + latDelta, tacticalRadius.center.lng + lngDelta]
      ]);

      for (const city of cities) {
        bounds.extend([city.lat, city.lng]);
      }

      skipNextSelectedFlyRef.current = true;
      map.fitBounds(bounds, {
        animate: true,
        padding: [32, 32],
        maxZoom: 9
      });
      return;
    }

    if (selectedPoint) {
      return;
    }

    map.setView(userCenter ? [userCenter.lat, userCenter.lng] : BRAZIL_CENTER, userCenter ? 8 : 4, {
      animate: true
    });
  }, [boundsKey, map, radiusKey, selectedPoint, tacticalRadius, userCenterKey, userCenter, cities]);

  useEffect(() => {
    if (!selectedPoint) {
      return;
    }

    if (skipNextSelectedFlyRef.current) {
      skipNextSelectedFlyRef.current = false;
      return;
    }

    map.flyTo([selectedPoint.lat, selectedPoint.lng], Math.max(map.getZoom(), 8), {
      animate: true,
      duration: 0.45
    });
  }, [map, selectedKey, selectedPoint]);

  return null;
}

function resolveCircleRadius(count: number, isSelected: boolean) {
  const base = Math.max(5, Math.min(14, Math.round(5 + Math.sqrt(Math.max(count, 1)))));
  return isSelected ? base + 2 : base;
}

function formatCurrencyCompact(value: number | null) {
  if (typeof value !== "number" || Number.isNaN(value) || value <= 0) {
    return "Sem valor";
  }

  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

function truncateText(value: string, maxLength: number) {
  const normalized = value.trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, Math.max(1, maxLength - 1)).trimEnd()}...`;
}
