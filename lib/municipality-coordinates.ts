import fs from "node:fs";
import path from "node:path";

import { normalizeGeoText } from "@/lib/brazil-geo";
import { haversineDistanceKm } from "@/lib/brazil-state-centers";

type Coordinates = {
  lat: number;
  lng: number;
};

type CoordinatesCache = {
  byIbgeCode: Map<string, Coordinates>;
  byCityKey: Map<string, Coordinates>;
};

const UF_CODE_TO_ABBREVIATION: Record<string, string> = {
  "11": "RO",
  "12": "AC",
  "13": "AM",
  "14": "RR",
  "15": "PA",
  "16": "AP",
  "17": "TO",
  "21": "MA",
  "22": "PI",
  "23": "CE",
  "24": "RN",
  "25": "PB",
  "26": "PE",
  "27": "AL",
  "28": "SE",
  "29": "BA",
  "31": "MG",
  "32": "ES",
  "33": "RJ",
  "35": "SP",
  "41": "PR",
  "42": "SC",
  "43": "RS",
  "50": "MS",
  "51": "MT",
  "52": "GO",
  "53": "DF"
};

let cache: CoordinatesCache | null = null;

function buildCoordinatesCache(): CoordinatesCache {
  const csvPath = path.join(process.cwd(), "lib", "data", "br-municipios.csv");
  const csv = fs.readFileSync(csvPath, "utf8");
  const lines = csv.split(/\r?\n/);

  const byIbgeCode = new Map<string, Coordinates>();
  const byCityKey = new Map<string, Coordinates>();

  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index]?.trim();
    if (!line) {
      continue;
    }

    const [codigoIbge, nome, latitudeRaw, longitudeRaw, , codigoUf] = line.split(",");
    if (!codigoIbge || !nome || !latitudeRaw || !longitudeRaw || !codigoUf) {
      continue;
    }

    const uf = UF_CODE_TO_ABBREVIATION[codigoUf.trim()];
    if (!uf) {
      continue;
    }

    const lat = Number(latitudeRaw);
    const lng = Number(longitudeRaw);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      continue;
    }

    const coordinates: Coordinates = { lat, lng };

    byIbgeCode.set(codigoIbge.trim(), coordinates);
    byCityKey.set(`${uf}:${normalizeGeoText(nome)}`, coordinates);
  }

  return {
    byIbgeCode,
    byCityKey
  };
}

function getCoordinatesCache() {
  if (cache) {
    return cache;
  }

  try {
    cache = buildCoordinatesCache();
  } catch {
    cache = {
      byIbgeCode: new Map(),
      byCityKey: new Map()
    };
  }

  return cache;
}

export function findMunicipalitiesWithinRadiusKm(
  reference: { lat: number; lng: number },
  radiusKm: number
): string[] {
  const { byIbgeCode } = getCoordinatesCache();
  const result: string[] = [];
  for (const [ibgeCode, coords] of byIbgeCode) {
    if (haversineDistanceKm(reference, coords) <= radiusKm) {
      result.push(ibgeCode);
    }
  }
  return result;
}

export function findCityNamesWithinRadiusKm(
  reference: { lat: number; lng: number },
  radiusKm: number,
  uf?: string
): string[] {
  const { byCityKey, byIbgeCode } = getCoordinatesCache();
  const result: string[] = [];
  
  // Find IBGE codes within radius
  const nearbyIbgeCodes = new Set<string>();
  for (const [ibgeCode, coords] of byIbgeCode) {
    if (haversineDistanceKm(reference, coords) <= radiusKm) {
      nearbyIbgeCodes.add(ibgeCode);
    }
  }
  
  // Find city names that match these IBGE codes
  for (const [key, coords] of byCityKey) {
    const [keyUf, cityName] = key.split(":");
    if (uf && keyUf !== uf.toUpperCase()) continue;
    
    // Check if this city's coordinates are within radius
    if (haversineDistanceKm(reference, coords) <= radiusKm) {
      if (cityName && !result.includes(cityName)) {
        result.push(cityName);
      }
    }
  }
  
  return result;
}

export function resolveMunicipalityCoordinates(input: {
  uf: string;
  city: string | null | undefined;
  codigoIbge: string | number | null | undefined;
}): Coordinates | null {
  const normalizedUf = input.uf.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalizedUf)) {
    return null;
  }

  const { byIbgeCode, byCityKey } = getCoordinatesCache();

  const ibgeCode =
    input.codigoIbge == null ? "" : String(input.codigoIbge).replace(/\D/g, "").trim();
  if (ibgeCode) {
    const byCode = byIbgeCode.get(ibgeCode);
    if (byCode) {
      return byCode;
    }
  }

  const normalizedCity = normalizeGeoText(input.city ?? "");
  if (!normalizedCity) {
    return null;
  }

  return byCityKey.get(`${normalizedUf}:${normalizedCity}`) ?? null;
}

