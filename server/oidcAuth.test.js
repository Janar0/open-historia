import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { createOidcClient } from "./oidcAuth.js";

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const publicJwk = { ...publicKey.export({ format: "jwk" }), alg: "RS256", kid: "test-key-1", use: "sig" };

const signJwt = (payload, { kid = "test-key-1", key = privateKey } = {}) => {
  const header = Buffer.from(JSON.stringify({ alg: "RS256", kid, typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto.sign("RSA-SHA256", Buffer.from(`${header}.${body}`), key).toString("base64url");
  return `${header}.${body}.${signature}`;
};

const makeMockRes = () => {
  const cookies = [];
  return {
    append(name, value) {
      if (name.toLowerCase() === "set-cookie") cookies.push(value);
    },
    cookies,
  };
};

const extractCookie = (cookies, name) => {
  for (const header of cookies) {
    const [pair] = header.split(";");
    const [k, ...rest] = pair.split("=");
    if (k.trim() === name) return decodeURIComponent(rest.join("="));
  }
  return "";
};

const baseConfig = {
  clientId: "open-historia",
  clientSecret: "s".repeat(40),
  internalIssuer: "http://quip-internal:3000/api/oidc",
  issuer: "https://quip.example.test/api/oidc",
  providerName: "Quip",
  publicUrl: "https://historia.example.test",
  secureCookies: true,
};

test("OIDC login and callback verify PKCE, RS256 signature, nonce and map Quip admin role", async () => {
  let capturedTokenForm = null;
  let issuedNonce = "";

  const fetchImpl = async (url, init) => {
    if (url === `${baseConfig.internalIssuer}/token`) {
      capturedTokenForm = new URLSearchParams(init.body);
      const idToken = signJwt({
        aud: baseConfig.clientId,
        email: "admin@quip.test",
        exp: Math.floor(Date.now() / 1000) + 300,
        iat: Math.floor(Date.now() / 1000),
        iss: baseConfig.issuer,
        name: "Captain Admin",
        nonce: issuedNonce,
        preferred_username: "janaro",
        role: "admin",
        sub: "user-uuid-1",
      });
      return new Response(JSON.stringify({ access_token: "at", id_token: idToken, token_type: "Bearer" }), {
        headers: { "Content-Type": "application/json" },
        status: 200,
      });
    }
    if (url === `${baseConfig.internalIssuer}/jwks`) {
      return new Response(JSON.stringify({ keys: [publicJwk] }), {
        headers: { "Content-Type": "application/json" },
        status: 200,
      });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  const client = createOidcClient(baseConfig, { fetchImpl });
  const loginRes = makeMockRes();
  const authorizeUrl = new URL(client.startLogin({ headers: { host: "historia.example.test" } }, loginRes));

  assert.equal(`${authorizeUrl.origin}${authorizeUrl.pathname}`, `${baseConfig.issuer}/authorize`);
  assert.equal(authorizeUrl.searchParams.get("client_id"), "open-historia");
  assert.equal(authorizeUrl.searchParams.get("redirect_uri"), "https://historia.example.test/api/auth/oidc/callback");
  assert.equal(authorizeUrl.searchParams.get("code_challenge_method"), "S256");

  const state = authorizeUrl.searchParams.get("state");
  const challenge = authorizeUrl.searchParams.get("code_challenge");
  issuedNonce = authorizeUrl.searchParams.get("nonce");
  const txCookie = extractCookie(loginRes.cookies, "oh_oidc_tx");
  assert.ok(txCookie.length > 10);

  const callbackRes = makeMockRes();
  const result = await client.handleCallback(
    {
      headers: { cookie: `oh_oidc_tx=${encodeURIComponent(txCookie)}` },
      query: { code: "auth-code-123", state },
    },
    callbackRes,
  );

  assert.equal(result.error, undefined);
  assert.equal(result.user.id, "oidc:user-uuid-1");
  assert.equal(result.user.username, "janaro");
  assert.equal(result.user.displayName, "Captain Admin");
  assert.equal(result.user.role, "admin");
  assert.equal(result.user.provider, "oidc");

  // PKCE verifier matches the challenge sent to /authorize.
  const verifier = capturedTokenForm.get("code_verifier");
  assert.equal(crypto.createHash("sha256").update(verifier).digest("base64url"), challenge);

  // Replaying the same state is rejected.
  const replay = await client.handleCallback(
    {
      headers: { cookie: `oh_oidc_tx=${encodeURIComponent(txCookie)}` },
      query: { code: "auth-code-123", state },
    },
    makeMockRes(),
  );
  assert.ok(replay.error);
});

test("OIDC callback rejects missing or mismatched transaction cookie", async () => {
  const client = createOidcClient(baseConfig, {
    fetchImpl: async () => {
      throw new Error("Should not call token endpoint on invalid tx cookie");
    },
  });
  const loginRes = makeMockRes();
  const authorizeUrl = new URL(client.startLogin({ headers: { host: "historia.example.test" } }, loginRes));
  const state = authorizeUrl.searchParams.get("state");

  const result = await client.handleCallback(
    {
      headers: { cookie: "oh_oidc_tx=wrong-cookie" },
      query: { code: "auth-code-123", state },
    },
    makeMockRes(),
  );
  assert.ok(result.error);
});

test("OIDC ID token verification rejects wrong signature or wrong nonce", async () => {
  const { privateKey: otherKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const client = createOidcClient(baseConfig, {
    fetchImpl: async () =>
      new Response(JSON.stringify({ keys: [publicJwk] }), {
        headers: { "Content-Type": "application/json" },
        status: 200,
      }),
  });

  const forged = signJwt(
    {
      aud: baseConfig.clientId,
      exp: Math.floor(Date.now() / 1000) + 300,
      iss: baseConfig.issuer,
      nonce: "expected-nonce",
      sub: "u1",
    },
    { key: otherKey },
  );
  await assert.rejects(() => client.verifyIdToken(forged, "expected-nonce"), /signature/i);

  const wrongNonce = signJwt({
    aud: baseConfig.clientId,
    exp: Math.floor(Date.now() / 1000) + 300,
    iss: baseConfig.issuer,
    nonce: "other-nonce",
    sub: "u1",
  });
  await assert.rejects(() => client.verifyIdToken(wrongNonce, "expected-nonce"), /nonce/i);
});
