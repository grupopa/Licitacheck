import { serverEnv } from "@/server/config/env";

export type PublicOAuthProvider = "google" | "microsoft" | "apple";

function hasValue(value: string | null | undefined) {
  return Boolean(value?.trim());
}

function hasRuntimeEnvValue(key: string) {
  return hasValue(process.env[key]);
}

export function isGoogleOAuthEnabled() {
  return hasValue(serverEnv.GOOGLE_CLIENT_ID) && hasValue(serverEnv.GOOGLE_CLIENT_SECRET);
}

export function isMicrosoftOAuthEnabled() {
  return (
    hasValue(serverEnv.MICROSOFT_CLIENT_ID) &&
    hasValue(serverEnv.MICROSOFT_CLIENT_SECRET) &&
    hasRuntimeEnvValue("MICROSOFT_TENANT_ID")
  );
}

export function isAppleOAuthEnabled() {
  return (
    hasValue(serverEnv.APPLE_CLIENT_ID) &&
    hasValue(serverEnv.APPLE_TEAM_ID) &&
    hasValue(serverEnv.APPLE_KEY_ID) &&
    hasValue(serverEnv.APPLE_PRIVATE_KEY)
  );
}

export function getEnabledOAuthProviders(): PublicOAuthProvider[] {
  const providers: PublicOAuthProvider[] = [];

  if (isGoogleOAuthEnabled()) {
    providers.push("google");
  }

  if (isMicrosoftOAuthEnabled()) {
    providers.push("microsoft");
  }

  if (isAppleOAuthEnabled()) {
    providers.push("apple");
  }

  return providers;
}
