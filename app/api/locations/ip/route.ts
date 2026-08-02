import { NextResponse } from "next/server";

import { BRAZIL_STATES } from "@/lib/brazil-geo";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { fetchJson } from "@/server/infra/providers/shared/http-client";

type IpApiCoResponse = {
  city?: string;
  region_code?: string;
  country_code?: string;
};

const brazilUfSet = new Set(BRAZIL_STATES.map((state) => state.uf));

function normalizeUf(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const normalized = value.trim().toUpperCase().slice(0, 2);
  return brazilUfSet.has(normalized) ? normalized : null;
}

function normalizeCity(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 120) : null;
}

function resolveFromHeaders(headers: Headers) {
  const uf =
    normalizeUf(headers.get("cf-region-code")) ??
    normalizeUf(headers.get("x-vercel-ip-country-region")) ??
    normalizeUf(headers.get("x-geo-region"));
  const city =
    normalizeCity(headers.get("cf-ipcity")) ??
    normalizeCity(headers.get("x-vercel-ip-city")) ??
    normalizeCity(headers.get("x-geo-city"));

  if (!uf && !city) {
    return null;
  }

  return {
    uf,
    city
  };
}

function normalizeClientIp(rawIp: string | null) {
  if (!rawIp) {
    return null;
  }

  const candidate = rawIp.split(",")[0]?.trim() ?? "";
  if (!candidate) {
    return null;
  }

  const withoutIpv6Prefix = candidate.startsWith("::ffff:")
    ? candidate.slice(7)
    : candidate;
  const withoutBrackets = withoutIpv6Prefix.replace(/^\[|\]$/g, "");

  if (withoutBrackets.includes(":") && !withoutBrackets.includes(".")) {
    return withoutBrackets;
  }

  return withoutBrackets.replace(/:\d+$/, "");
}

function isPrivateIp(ip: string) {
  const normalized = ip.toLowerCase();
  if (
    normalized === "localhost" ||
    normalized === "::1" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe80")
  ) {
    return true;
  }

  const parts = normalized.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => Number.isNaN(part) || part < 0 || part > 255)) {
    return false;
  }

  if (parts[0] === 10 || parts[0] === 127) {
    return true;
  }

  if (parts[0] === 192 && parts[1] === 168) {
    return true;
  }

  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) {
    return true;
  }

  if (parts[0] === 169 && parts[1] === 254) {
    return true;
  }

  return false;
}

function resolveClientIp(headers: Headers) {
  return (
    normalizeClientIp(headers.get("cf-connecting-ip")) ??
    normalizeClientIp(headers.get("x-forwarded-for")) ??
    normalizeClientIp(headers.get("x-real-ip")) ??
    normalizeClientIp(headers.get("true-client-ip")) ??
    normalizeClientIp(headers.get("fly-client-ip"))
  );
}

async function resolveByIp(ip: string) {
  const data = await fetchJson<IpApiCoResponse>(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, {
    provider: "ipapi-co",
    timeoutMs: 4_000
  });

  if ((data.country_code ?? "").toUpperCase() !== "BR") {
    return null;
  }

  const uf = normalizeUf(data.region_code);
  const city = normalizeCity(data.city);

  if (!uf && !city) {
    return null;
  }

  return {
    uf,
    city
  };
}

export async function GET(request: Request) {
  try {
    await requireCurrentUserForApi(request);

    const fromHeaders = resolveFromHeaders(request.headers);
    if (fromHeaders) {
      return NextResponse.json(
        {
          ...fromHeaders,
          source: "header"
        },
        {
          headers: {
            "Cache-Control": "no-store"
          }
        }
      );
    }

    const ip = resolveClientIp(request.headers);
    if (!ip || isPrivateIp(ip)) {
      return NextResponse.json(
        {
          uf: null,
          city: null,
          source: "none"
        },
        {
          headers: {
            "Cache-Control": "no-store"
          }
        }
      );
    }

    const fromIp = await resolveByIp(ip).catch(() => null);
    return NextResponse.json(
      {
        uf: fromIp?.uf ?? null,
        city: fromIp?.city ?? null,
        source: fromIp ? "ip" : "none"
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/locations/ip",
      fallbackMessage: "Falha ao detectar localizacao inicial."
    });
  }
}

