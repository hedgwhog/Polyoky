/**
 * Spotify login using the "Authorization Code with PKCE" flow.
 * This flow is made for apps without a server: no client secret is needed,
 * only the public Client ID.
 * Docs: https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow
 */
import { SPOTIFY_SCOPES } from '../../config';
import { loadSettings, tokenStore, type StoredTokens } from '../storage';

const AUTH_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const VERIFIER_KEY = 'polyoky.pkce.verifier';
const STATE_KEY = 'polyoky.pkce.state';

/**
 * Which Spotify app to log in with: the user's own app (set up with the guide on the login page)
 * if they have one, otherwise the app built into this site (.env).
 */
export function getClientId(): string {
  const own = loadSettings().spotifyClientId.trim();
  const fromEnv = (import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined)?.trim();
  return own || fromEnv || '';
}

/** True if the user logs in with their own Spotify app. */
export function usesOwnApp(): boolean {
  return Boolean(loadSettings().spotifyClientId.trim());
}

export function isClientIdFromEnv(): boolean {
  return Boolean((import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined)?.trim());
}

/** Must exactly match a Redirect URI in the Spotify developer dashboard. */
export function getRedirectUri(): string {
  return `${window.location.origin}/callback`;
}

function randomString(length: number): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

async function sha256Base64Url(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** Sends the browser to Spotify's login page. */
export async function startLogin(): Promise<void> {
  const clientId = getClientId();
  if (!clientId) throw new Error('No Spotify Client ID configured.');

  const verifier = randomString(64);
  const state = randomString(16);
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: getRedirectUri(),
    scope: SPOTIFY_SCOPES.join(' '),
    code_challenge_method: 'S256',
    code_challenge: await sha256Base64Url(verifier),
    state,
  });
  window.location.assign(`${AUTH_URL}?${params}`);
}

function saveTokenResponse(json: {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}, previousRefresh?: string): StoredTokens {
  const tokens: StoredTokens = {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? previousRefresh ?? '',
    expiresAt: Date.now() + json.expires_in * 1000,
  };
  tokenStore.save(tokens);
  return tokens;
}

/**
 * Call on page load. If we're on /callback after logging in, exchanges the code
 * for tokens and cleans up the URL. Returns an error message if login failed.
 */
export async function handleLoginCallback(): Promise<string | null> {
  if (window.location.pathname.replace(/\/+$/, '') !== '/callback') return null;

  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const error = params.get('error');
  const state = params.get('state');
  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  const expectedState = sessionStorage.getItem(STATE_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
  window.history.replaceState(null, '', '/');

  if (error) return error === 'access_denied' ? 'Login was cancelled.' : `Spotify login failed (${error}).`;
  if (!code || !verifier || state !== expectedState) return 'Login failed, please try again.';

  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: getClientId(),
      grant_type: 'authorization_code',
      code,
      redirect_uri: getRedirectUri(),
      code_verifier: verifier,
    }),
  });
  if (!response.ok) return 'Spotify login failed. Check the Client ID and Redirect URI.';
  saveTokenResponse(await response.json());
  return null;
}

let refreshing: Promise<StoredTokens | null> | null = null;

async function refreshTokens(tokens: StoredTokens): Promise<StoredTokens | null> {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: getClientId(),
      grant_type: 'refresh_token',
      refresh_token: tokens.refreshToken,
    }),
  });
  if (!response.ok) {
    tokenStore.clear();
    return null;
  }
  return saveTokenResponse(await response.json(), tokens.refreshToken);
}

/** Returns a valid access token (refreshing it when needed), or null when logged out. */
export async function getAccessToken(): Promise<string | null> {
  const tokens = tokenStore.load();
  if (!tokens) return null;
  if (tokens.expiresAt - Date.now() > 60_000) return tokens.accessToken;

  refreshing ??= refreshTokens(tokens).finally(() => { refreshing = null; });
  const fresh = await refreshing;
  return fresh?.accessToken ?? null;
}

export function logout(): void {
  tokenStore.clear();
}
