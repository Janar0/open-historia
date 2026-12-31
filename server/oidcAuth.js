/*! Open Historia — OpenID Connect (Quip) authentication © 2026 Nicholas Krol, MIT (see src/Editor/LICENSE). */
import crypto from "crypto";
import fs from "fs";
import path from "path";

const TX_COOKIE = "oh_oidc_tx";
const TX_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_TX = 1000;
const MIN_CLIENT_SECRET_LENGTH = 16;
const CLOCK_SKEW_SECONDS = 30;
const JWKS_CACHE_TTL_MS = 5 * 60 * 1000;

const parseBoolean = (value, fallback) => {
  if (value == null || String(value).trim() === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).trim().toLowerCase());
};

const readSecret = (valueName, fileName) => {
  const fromEnv = String(process.env[valueName] ?? "").trim();
  const fromFileName = String(process.env[fileName] ?? "").trim();
  if (fromEnv && fromFileName) {
    throw new Error(`Set only one of ${valueName} or ${fileName}.`);
  }
  if (fromEnv) return fromEnv;
  if (!fromFileName) return "";
  try {
    return fs.readFileSync(path.resolve(fromFileName), "utf8").trim();
  } catch (error) {
    throw new Error(`Unable to read ${fileName}: ${error.message}`);
  }
};

const normalizeBaseUrl = (value, name) => {
  const trimmed = String(value ?? "").trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${name} must be a valid http(s) URL.`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${name} must use http:// or https://.`);
  }
  return trimmed;
};

const readOidcConfigFromEnv = () => {
  const issuer = normalizeBaseUrl(process.env.OH_OIDC_ISSUER, "OH_OIDC_ISSUER");
  const internalIssuer = normalizeBaseUrl(process.env.OH_OIDC_INTERNAL_ISSUER, "OH_OIDC_INTERNAL_ISSUER") || issuer;
  const clientId = String(process.env.OH_OIDC_CLIENT_ID || "open-historia").trim() || "open-historia";
  const clientSecret = readSecret("OH_OIDC_CLIENT_SECRET", "OH_OIDC_CLIENT_SECRET_FILE");
  const publicUrl = normalizeBaseUrl(process.env.OH_PUBLIC_URL, "OH_PUBLIC_URL");
  const providerName = String(process.env.OH_OIDC_PROVIDER_NAME || "Quip").trim() || "Quip";
  const secureCookies = parseBoolean(process.env.OH_SECURE_COOKIES, false);

  if (!issuer && !clientSecret) return null;
  if (!issuer) {
    throw new Error("OH_OIDC_CLIENT_SECRET is set, but OH_OIDC_ISSUER is missing.");
  }
  if (!clientSecret) {
    throw new Error("OH_OIDC_ISSUER is set, but OH_OIDC_CLIENT_SECRET (or OH_OIDC_CLIENT_SECRET_FILE) is missing.");
  }
  if (clientSecret.length < MIN_CLIENT_SECRET_LENGTH) {
    throw new Error(`OH_OIDC_CLIENT_SECRET must be at least ${MIN_CLIENT_SECRET_LENGTH} characters long.`);
  }
  return {
    clientId,
    clientSecret,
    internalIssuer,
    issuer,
    providerName,
    publicUrl,
    secureCookies,
  };
};

const parseCookies = (header) => {
  const cookies = {};
  for (const part of String(header ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (!key || !rest.length) continue;
    try {
      cookies[key] = decodeURIComponent(rest.join("="));
    } catch {
      // Ignore malformed cookies.
    }
  }
  return cookies;
};

const safeEqual = (a, b) => {
  const left = Buffer.from(String(a ?? ""));
  const right = Buffer.from(String(b ?? ""));
  if (!left.length || left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
};

const base64urlSha256 = (value) =>
  crypto.createHash("sha256").update(value).digest("base64url");

const decodeJwtSegment = (segment) => {
  const json = Buffer.from(segment, "base64url").toString("utf8");
  return JSON.parse(json);
};

const requestOrigin = (req) => {
  const forwardedProto = String(req?.headers?.["x-forwarded-proto"] ?? "").split(",")[0].trim();
  const proto = forwardedProto === "https" || forwardedProto === "http"
    ? forwardedProto
    : (req?.protocol || "http");
  const host = String(req?.headers?.["x-forwarded-host"] ?? req?.headers?.host ?? "").split(",")[0].trim();
  return `${proto}://${host}`;
};

const audienceMatches = (aud, expectedClientId) => {
  if (typeof aud === "string") return aud === expectedClientId;
  if (Array.isArray(aud)) return aud.includes(expectedClientId);
  return false;
};

export const createOidcClient = (config, { fetchImpl = globalThis.fetch } = {}) => {
  const pending = new Map();
  let jwksCache = { fetchedAt: 0, keys: [] };

  const prunePending = () => {
    const now = Date.now();
    for (const [state, entry] of pending) {
      if (entry.expiresAt <= now) pending.delete(state);
    }
    while (pending.size >= MAX_PENDING_TX) {
      const oldestKey = pending.keys().next().value;
      if (oldestKey === undefined) break;
      pending.delete(oldestKey);
    }
  };

  const setTxCookie = (res, value, maxAgeSeconds) => {
    const secure = config.secureCookies ? "; Secure" : "";
    res.append(
      "Set-Cookie",
      `${TX_COOKIE}=${encodeURIComponent(value)}; Path=/api/auth/oidc; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`,
    );
  };

  const fetchJwks = async ({ force = false } = {}) => {
    if (!force && jwksCache.keys.length && Date.now() - jwksCache.fetchedAt < JWKS_CACHE_TTL_MS) {
      return jwksCache.keys;
    }
    const response = await fetchImpl(`${config.internalIssuer}/jwks`, {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      throw new Error(`OIDC JWKS endpoint returned HTTP ${response.status}.`);
    }
    const payload = await response.json();
    const keys = Array.isArray(payload?.keys) ? payload.keys : [];
    jwksCache = { fetchedAt: Date.now(), keys };
    return keys;
  };

  const findSigningKey = async (kid) => {
    let keys = await fetchJwks();
    let match = keys.find((k) => (!kid || k.kid === kid) && k.kty === "RSA");
    if (!match) {
      keys = await fetchJwks({ force: true });
      match = keys.find((k) => (!kid || k.kid === kid) && k.kty === "RSA");
    }
    if (!match) throw new Error("Matching OIDC signing key not found in JWKS.");
    return crypto.createPublicKey({ format: "jwk", key: match });
  };

  const verifyIdToken = async (idToken, expectedNonce) => {
    const parts = String(idToken ?? "").split(".");
    if (parts.length !== 3) throw new Error("Malformed OIDC ID token.");
    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    const header = decodeJwtSegment(encodedHeader);
    const payload = decodeJwtSegment(encodedPayload);

    if (header?.alg !== "RS256") {
      throw new Error(`Unsupported OIDC ID token algorithm: ${header?.alg || "none"}.`);
    }
    const publicKey = await findSigningKey(header.kid);
    const verified = crypto.verify(
      "RSA-SHA256",
      Buffer.from(`${encodedHeader}.${encodedPayload}`),
      publicKey,
      Buffer.from(encodedSignature, "base64url"),
    );
    if (!verified) throw new Error("Invalid OIDC ID token signature.");

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.iss !== config.issuer) throw new Error("OIDC issuer mismatch.");
    if (!audienceMatches(payload.aud, config.clientId)) throw new Error("OIDC audience mismatch.");
    if (typeof payload.exp !== "number" || payload.exp <= nowSec - CLOCK_SKEW_SECONDS) {
      throw new Error("OIDC ID token has expired.");
    }
    if (expectedNonce && payload.nonce !== expectedNonce) {
      throw new Error("OIDC nonce mismatch.");
    }
    if (!payload.sub || typeof payload.sub !== "string") {
      throw new Error("OIDC ID token is missing sub.");
    }
    return payload;
  };

  const startLogin = (req, res) => {
    prunePending();
    const state = crypto.randomBytes(24).toString("base64url");
    const nonce = crypto.randomBytes(24).toString("base64url");
    const txId = crypto.randomBytes(24).toString("base64url");
    const codeVerifier = crypto.randomBytes(48).toString("base64url");
    const codeChallenge = base64urlSha256(codeVerifier);
    const baseUrl = config.publicUrl || requestOrigin(req);
    const redirectUri = `${baseUrl}/api/auth/oidc/callback`;

    pending.set(state, {
      codeVerifier,
      expiresAt: Date.now() + TX_TTL_MS,
      nonce,
      redirectUri,
      txId,
    });
    setTxCookie(res, txId, Math.floor(TX_TTL_MS / 1000));

    const params = new URLSearchParams({
      client_id: config.clientId,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
      nonce,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
    });
    return `${config.issuer}/authorize?${params.toString()}`;
  };

  const handleCallback = async (req, res) => {
    setTxCookie(res, "", 0);
    const query = req.query ?? {};
    const state = String(query.state ?? "");
    const tx = state ? pending.get(state) : null;
    if (state) pending.delete(state);

    if (query.error) {
      return { error: `Вход через ${config.providerName} отклонён (${String(query.error)}).` };
    }
    const code = String(query.code ?? "");
    const cookieTxId = parseCookies(req?.headers?.cookie)[TX_COOKIE] || "";
    if (!code || !tx || tx.expiresAt <= Date.now() || !safeEqual(cookieTxId, tx.txId)) {
      return { error: "Сессия входа устарела или недействительна. Попробуйте войти ещё раз." };
    }

    const tokenBody = new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      code_verifier: tx.codeVerifier,
      grant_type: "authorization_code",
      redirect_uri: tx.redirectUri,
    });

    const tokenResponse = await fetchImpl(`${config.internalIssuer}/token`, {
      body: tokenBody.toString(),
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      method: "POST",
    });
    if (!tokenResponse.ok) {
      return { error: `Не удалось завершить вход через ${config.providerName} (HTTP ${tokenResponse.status}).` };
    }
    const tokens = await tokenResponse.json().catch(() => ({}));
    if (!tokens?.id_token) {
      return { error: `${config.providerName} не вернул токен идентификации.` };
    }

    const claims = await verifyIdToken(tokens.id_token, tx.nonce);
    const nowIso = new Date().toISOString();
    const rawUsername = String(claims.preferred_username || claims.email || claims.sub).trim();
    const displayName = String(claims.name || rawUsername).trim().slice(0, 80) || rawUsername;
    return {
      user: {
        createdAt: nowIso,
        displayName,
        enabled: true,
        id: `oidc:${claims.sub}`,
        lastLoginAt: nowIso,
        provider: "oidc",
        role: claims.role === "admin" ? "admin" : "player",
        updatedAt: nowIso,
        username: rawUsername.toLowerCase(),
      },
    };
  };

  return {
    config,
    handleCallback,
    startLogin,
    verifyIdToken,
  };
};

export const OIDC_CONFIG = readOidcConfigFromEnv();
export const OIDC_ENABLED = Boolean(OIDC_CONFIG);
export const OIDC_PROVIDER_NAME = OIDC_CONFIG?.providerName || "Quip";
export const oidcClient = OIDC_CONFIG ? createOidcClient(OIDC_CONFIG) : null;
