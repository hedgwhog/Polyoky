/** Recognises Spotify links and URIs that a user might paste. */

export type SpotifyLinkType = 'track' | 'album' | 'playlist';

export interface SpotifyLink {
  type: SpotifyLinkType;
  id: string;
}

const URL_PATTERN = /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|album|playlist)\/([A-Za-z0-9]{22})/i;
const URI_PATTERN = /^spotify:(track|album|playlist):([A-Za-z0-9]{22})$/i;

export function parseSpotifyLink(input: string): SpotifyLink | null {
  const text = input.trim();
  const match = text.match(URL_PATTERN) ?? text.match(URI_PATTERN);
  if (!match) return null;
  return { type: match[1].toLowerCase() as SpotifyLinkType, id: match[2] };
}

export function looksLikeLink(input: string): boolean {
  return /spotify\.com|^spotify:/i.test(input.trim());
}
