import "server-only";
import { getAdminDb } from "@/lib/db/server";
import { encryptSecret, decryptSecret } from "@/lib/crypto/vault";
import { getAdapter } from "@/lib/providers/registry";
import { ProviderAuthError } from "@/lib/providers/http";
import type { TokenSet } from "@/lib/providers/types";
import type { Source } from "@/lib/normalized/types";
import type { ConnectionStatus, ProviderConnectionRow } from "@/lib/db/types";

// Refresh a little before actual expiry to avoid racing a 401 mid-sync.
const EXPIRY_BUFFER_MS = 60_000;

export async function getConnection(
  userId: string,
  source: Source,
): Promise<ProviderConnectionRow | null> {
  const db = getAdminDb();
  const { data, error } = await db
    .from("provider_connection")
    .select("*")
    .eq("user_id", userId)
    .eq("source", source)
    .maybeSingle();
  if (error) throw new Error(`getConnection: ${error.message}`);
  return data;
}

/** Persist freshly obtained tokens (encrypting the refresh token at rest). */
export async function saveTokens(
  userId: string,
  source: Source,
  tokens: TokenSet,
  providerUserId?: string | null,
): Promise<void> {
  const db = getAdminDb();
  const patch: Partial<ProviderConnectionRow> = {
    user_id: userId,
    source,
    status: "connected",
    access_token_enc: encryptSecret(tokens.accessToken),
    access_token_expires_at: tokens.expiresAt
      ? new Date(tokens.expiresAt).toISOString()
      : null,
    scope: tokens.scope,
    last_error: null,
  };
  // Only overwrite the refresh token when the provider returned one (some
  // rotate it on every refresh; others only issue it at authorization time).
  if (tokens.refreshToken) {
    patch.refresh_token_enc = encryptSecret(tokens.refreshToken);
  }
  if (providerUserId !== undefined) patch.provider_user_id = providerUserId;

  const { error } = await db
    .from("provider_connection")
    .upsert(patch, { onConflict: "user_id,source" });
  if (error) throw new Error(`saveTokens: ${error.message}`);
}

export async function setConnectionStatus(
  userId: string,
  source: Source,
  status: ConnectionStatus,
  lastError?: string | null,
): Promise<void> {
  const db = getAdminDb();
  const { error } = await db
    .from("provider_connection")
    .update({ status, last_error: lastError ?? null })
    .eq("user_id", userId)
    .eq("source", source);
  if (error) throw new Error(`setConnectionStatus: ${error.message}`);
}

export async function markSynced(
  userId: string,
  source: Source,
): Promise<void> {
  const db = getAdminDb();
  await db
    .from("provider_connection")
    .update({ last_sync_at: new Date().toISOString(), status: "connected" })
    .eq("user_id", userId)
    .eq("source", source);
}

/**
 * Return a valid access token for (user, source), transparently refreshing when
 * expired and rotating/persisting the refresh token. Throws if the connection
 * is missing or the refresh fails (caller marks the connection as errored).
 */
export async function getValidAccessToken(
  userId: string,
  source: Source,
): Promise<string> {
  const conn = await getConnection(userId, source);
  if (!conn || !conn.access_token_enc) {
    throw new Error(`No ${source} connection for user`);
  }

  const notExpired =
    conn.access_token_expires_at != null &&
    new Date(conn.access_token_expires_at).getTime() - EXPIRY_BUFFER_MS >
      Date.now();
  if (notExpired) return decryptSecret(conn.access_token_enc);

  if (!conn.refresh_token_enc) {
    // No refresh token and the access token is (likely) stale: try it anyway;
    // the caller will surface a ProviderAuthError if it's dead.
    return decryptSecret(conn.access_token_enc);
  }

  const adapter = getAdapter(source);
  const refreshToken = decryptSecret(conn.refresh_token_enc);
  try {
    const refreshed = await adapter.refresh(refreshToken);
    await saveTokens(userId, source, refreshed);
    return refreshed.accessToken;
  } catch (err) {
    const expired = err instanceof ProviderAuthError;
    await setConnectionStatus(
      userId,
      source,
      expired ? "expired" : "error",
      err instanceof Error ? err.message : String(err),
    );
    throw err;
  }
}

/** Disconnect a source: best-effort remote revoke, then clear local tokens. */
export async function disconnect(
  userId: string,
  source: Source,
): Promise<void> {
  const conn = await getConnection(userId, source);
  const adapter = getAdapter(source);
  if (conn?.access_token_enc && adapter.revoke) {
    try {
      await adapter.revoke(decryptSecret(conn.access_token_enc));
    } catch {
      // Ignore remote revoke failures; local disconnect must still succeed.
    }
  }
  const db = getAdminDb();
  const { error } = await db
    .from("provider_connection")
    .update({
      status: "disconnected",
      access_token_enc: null,
      refresh_token_enc: null,
      access_token_expires_at: null,
    })
    .eq("user_id", userId)
    .eq("source", source);
  if (error) throw new Error(`disconnect: ${error.message}`);
}
