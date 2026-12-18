import "server-only";

import {
  createHash,
  createPublicKey,
  createSign,
  randomBytes,
  timingSafeEqual,
  verify as verifySignature,
} from "node:crypto";
import { readEnv } from "@/lib/env";

export type OAuthProvider = "google" | "apple";

const STATE_COOKIE = "saathi_oauth_state";
const VERIFIER_COOKIE = "saathi_oauth_verifier";
const NEXT_COOKIE = "saathi_oauth_next";
const COOKIE_MAX_AGE = 10 * 60;

export const OAUTH_COOKIE_NAMES = {
  state: STATE_COOKIE,
  verifier: VERIFIER_COOKIE,
  next: NEXT_COOKIE,
} as const;

export interface OAuthCookieOptions {
  httpOnly: boolean;
  sameSite: "lax" | "none";
  secure: boolean;
  path: string;
  maxAge: number;
}

export interface OAuthCookie {
  name: string;
  value: string;
  options: OAuthCookieOptions;
}

export interface OAuthProfile {
  provider: OAuthProvider;
  subject: string;
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
}

interface GoogleConfig {
  clientId: string;
  clientSecret: string;
}

interface AppleConfig {
  clientId: string;
  teamId: string;
  keyId: string;
  privateKey: string;
}

function googleConfig(): GoogleConfig | null {
  const clientId = readEnv("GOOGLE_CLIENT_ID");
  const clientSecret = readEnv("GOOGLE_CLIENT_SECRET");
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

function appleConfig(): AppleConfig | null {
  const clientId = readEnv("APPLE_CLIENT_ID");
  const teamId = readEnv("APPLE_TEAM_ID");
  const keyId = readEnv("APPLE_KEY_ID");
  const privateKey = readEnv("APPLE_PRIVATE_KEY");
  return clientId && teamId && keyId && privateKey
    ? { clientId, teamId, keyId, privateKey }
    : null;
}

export function providerLabel(provider: OAuthProvider): string {
  return provider === "google" ? "Google" : "Apple";
}

export function isOAuthConfigured(provider: OAuthProvider): boolean {
  return provider === "google" ? googleConfig() !== null : appleConfig() !== null;
}

/** Public origin of the app, so redirect URLs survive proxies and previews. */
export function publicOrigin(requestUrl: string): string {
  return (readEnv("APP_URL") ?? new URL(requestUrl).origin).replace(/\/+$/, "");
}

function callbackUrl(origin: string, provider: OAuthProvider): string {
  return `${origin}/api/auth/${provider}/callback`;
}

function cookieOptions(provider: OAuthProvider): OAuthCookieOptions {
  return {
    httpOnly: true,
    // Apple posts the callback cross-site, which needs SameSite=None.
    sameSite: provider === "apple" ? "none" : "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
  };
}

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

export function beginOAuth(
  provider: OAuthProvider,
  origin: string,
  next?: string,
): { url: string; cookies: OAuthCookie[] } {
  if (!isOAuthConfigured(provider)) {
    throw new Error(
      `${providerLabel(provider)} sign-in is not configured yet. Add the ${provider === "google" ? "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET" : "APPLE_CLIENT_ID / APPLE_TEAM_ID / APPLE_KEY_ID / APPLE_PRIVATE_KEY"} environment variables.`,
    );
  }

  const state = randomBytes(24).toString("hex");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const options = cookieOptions(provider);

  const url = new URL(
    provider === "google"
      ? "https://accounts.google.com/o/oauth2/v2/auth"
      : "https://appleid.apple.com/auth/authorize",
  );
  url.searchParams.set(
    "client_id",
    provider === "google" ? googleConfig()!.clientId : appleConfig()!.clientId,
  );
  url.searchParams.set("redirect_uri", callbackUrl(origin, provider));
  url.searchParams.set("response_type", provider === "google" ? "code" : "code id_token");
  url.searchParams.set("scope", provider === "google" ? "openid email profile" : "name email");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  if (provider === "google") {
    url.searchParams.set("prompt", "select_account");
    url.searchParams.set("access_type", "online");
  } else {
    url.searchParams.set("response_mode", "form_post");
  }

  return {
    url: url.toString(),
    cookies: [
      { name: STATE_COOKIE, value: state, options },
      { name: VERIFIER_COOKIE, value: verifier, options },
      { name: NEXT_COOKIE, value: next ?? "", options },
    ],
  };
}

export function clearOAuthCookies(provider: OAuthProvider): OAuthCookie[] {
  const options = { ...cookieOptions(provider), maxAge: 0 };
  return [STATE_COOKIE, VERIFIER_COOKIE, NEXT_COOKIE].map((name) => ({
    name,
    value: "",
    options,
  }));
}

interface Jwk {
  kid?: string;
  kty: string;
  [key: string]: unknown;
}

interface IdTokenPayload {
  iss?: string;
  aud?: string | string[];
  exp?: number;
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
  picture?: string;
}

const jwksCache = new Map<string, { keys: Jwk[]; fetchedAt: number }>();
const JWKS_TTL_MS = 60 * 60 * 1000;

async function fetchJwks(url: string): Promise<Jwk[]> {
  const cached = jwksCache.get(url);
  if (cached && Date.now() - cached.fetchedAt < JWKS_TTL_MS) return cached.keys;

  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error("Could not verify the sign-in token. Try again.");
  const data = (await res.json()) as { keys?: Jwk[] };
  const keys = data.keys ?? [];
  jwksCache.set(url, { keys, fetchedAt: Date.now() });
  return keys;
}

async function verifyIdToken(
  idToken: string,
  jwksUrl: string,
  issuers: string[],
  audience: string,
): Promise<IdTokenPayload> {
  const [headerB64, payloadB64, signatureB64] = idToken.split(".");
  if (!headerB64 || !payloadB64 || !signatureB64) {
    throw new Error("The sign-in provider returned a malformed identity token.");
  }

  const header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8")) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== "RS256") {
    throw new Error("The sign-in provider used an unsupported token algorithm.");
  }

  const jwks = await fetchJwks(jwksUrl);
  const jwk = jwks.find((key) => key.kid === header.kid);
  if (!jwk) throw new Error("Could not verify the sign-in token. Try again.");

  const publicKey = createPublicKey({ key: jwk, format: "jwk" });
  const valid = verifySignature(
    "RSA-SHA256",
    Buffer.from(`${headerB64}.${payloadB64}`),
    publicKey,
    Buffer.from(signatureB64, "base64url"),
  );
  if (!valid) throw new Error("The sign-in token signature is invalid.");

  const payload = JSON.parse(
    Buffer.from(payloadB64, "base64url").toString("utf8"),
  ) as IdTokenPayload;

  if (!payload.iss || !issuers.includes(payload.iss)) {
    throw new Error("The sign-in token came from an unexpected issuer.");
  }
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(audience)) {
    throw new Error("The sign-in token was issued for a different app.");
  }
  if (typeof payload.exp !== "number" || payload.exp * 1000 < Date.now()) {
    throw new Error("The sign-in token has expired. Try again.");
  }

  return payload;
}

function appleClientSecret(config: AppleConfig): string {
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "ES256", kid: config.keyId, typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({
      iss: config.teamId,
      iat: issuedAt,
      exp: issuedAt + 60 * 60,
      aud: "https://appleid.apple.com",
      sub: config.clientId,
    }),
  );
  const signingInput = `${header}.${payload}`;

  const signer = createSign("SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign({
    key: config.privateKey.replace(/\\n/g, "\n"),
    dsaEncoding: "ieee-p1363",
  });

  return `${signingInput}.${signature.toString("base64url")}`;
}

async function exchangeCode(
  provider: OAuthProvider,
  code: string,
  verifier: string,
  origin: string,
): Promise<string> {
  const body = new URLSearchParams({
    code,
    grant_type: "authorization_code",
    redirect_uri: callbackUrl(origin, provider),
    code_verifier: verifier,
  });

  if (provider === "google") {
    const config = googleConfig();
    if (!config) throw new Error("Google sign-in is not configured.");
    body.set("client_id", config.clientId);
    body.set("client_secret", config.clientSecret);

    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store",
    });
    if (!res.ok) throw new Error("Google sign-in failed. Please try again.");
    const data = (await res.json()) as { id_token?: string };
    if (!data.id_token) throw new Error("Google did not return an identity token.");
    return data.id_token;
  }

  const config = appleConfig();
  if (!config) throw new Error("Apple sign-in is not configured.");
  body.set("client_id", config.clientId);
  body.set("client_secret", appleClientSecret(config));

  const res = await fetch("https://appleid.apple.com/auth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Apple sign-in failed. Please try again.");
  const data = (await res.json()) as { id_token?: string };
  if (!data.id_token) throw new Error("Apple did not return an identity token.");
  return data.id_token;
}

function safeNext(value: string | undefined): string | undefined {
  if (!value) return undefined;
  return value.startsWith("/") && !value.startsWith("//") ? value : undefined;
}

export interface OAuthCallbackInput {
  origin: string;
  code: string;
  state: string;
  cookies: { state?: string; verifier?: string; next?: string };
  /** Apple only sends the user's name once, in the `user` form field. */
  appleUserJson?: string;
}

export async function completeOAuth(
  provider: OAuthProvider,
  input: OAuthCallbackInput,
): Promise<{ next?: string; profile: OAuthProfile }> {
  const expectedState = input.cookies.state;
  if (
    !expectedState ||
    !input.state ||
    expectedState.length !== input.state.length ||
    !timingSafeEqual(Buffer.from(expectedState), Buffer.from(input.state))
  ) {
    throw new Error("Your sign-in link expired. Please try again.");
  }
  if (!input.code) throw new Error("The sign-in provider did not return a code.");
  if (!input.cookies.verifier) throw new Error("Your sign-in link expired. Please try again.");

  const idToken = await exchangeCode(
    provider,
    input.code,
    input.cookies.verifier,
    input.origin,
  );

  const config = provider === "google" ? googleConfig() : appleConfig();
  if (!config) throw new Error(`${providerLabel(provider)} sign-in is not configured.`);

  const payload =
    provider === "google"
      ? await verifyIdToken(
          idToken,
          "https://www.googleapis.com/oauth2/v3/certs",
          ["https://accounts.google.com", "accounts.google.com"],
          config.clientId,
        )
      : await verifyIdToken(
          idToken,
          "https://appleid.apple.com/auth/keys",
          ["https://appleid.apple.com"],
          config.clientId,
        );

  if (!payload.sub) throw new Error("The sign-in provider did not identify your account.");

  let name: string | null = payload.name ?? null;
  if (provider === "apple" && !name && input.appleUserJson) {
    try {
      const user = JSON.parse(input.appleUserJson) as {
        name?: { firstName?: string; lastName?: string };
      };
      const full = [user.name?.firstName, user.name?.lastName].filter(Boolean).join(" ");
      if (full) name = full;
    } catch {
      // Ignore malformed user payloads.
    }
  }

  return {
    next: safeNext(input.cookies.next),
    profile: {
      provider,
      subject: payload.sub,
      email: payload.email ?? null,
      name,
      avatarUrl: payload.picture ?? null,
    },
  };
}
