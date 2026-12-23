/** Central place for constants and defaults. */

export const APP_NAME = 'Polyoky';
export const APP_VERSION = '0.1.0';

/**
 * Colour themes. The look itself lives in styles.css ([data-theme=…]);
 * this list is for the theme picker (name + preview gradient).
 */
export const THEMES = [
  { id: 'ruby', name: 'Ruby Night', preview: ['#7A0A14', '#151C66'] },
  { id: 'sakura', name: 'Sakura', preview: ['#B3245F', '#3A0E4C'] },
  { id: 'ocean', name: 'Ocean', preview: ['#0A5C7A', '#0B1F5C'] },
  { id: 'lime', name: 'Neon Lime', preview: ['#0E5A3C', '#0A1530'] },
  { id: 'silver', name: 'Silver', preview: ['#565E6A', '#15181C'] },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];

/** Colour for lines that everyone sings. */
export const EVERYONE_COLOR = '#FFFFFF';

/** Player colours, chosen to stand out on the dark backgrounds of every theme. */
export const PLAYER_PALETTE = [
  { name: 'Cyan', value: '#22D3EE' },
  { name: 'Lime', value: '#A3E635' },
  { name: 'Yellow', value: '#FACC15' },
  { name: 'Orange', value: '#FB923C' },
  { name: 'Mint', value: '#34D399' },
  { name: 'Sky', value: '#60A5FA' },
  { name: 'Lavender', value: '#C4B5FD' },
  { name: 'Peach', value: '#FDBA74' },
] as const;

export const MAX_PLAYERS = 4;

/** Role ids, one per player. */
export const ROLE_IDS = ['A', 'B', 'C', 'D'] as const;

export const SPOTIFY_SCOPES = [
  'streaming',
  'user-read-email',
  'user-read-private',
  'user-read-playback-state',
  'user-modify-playback-state',
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-library-read',
];

/** Countdown (seconds) before playback continues after a pause. */
export const RESUME_COUNTDOWN_SECONDS = 3;

/** Step for the sync nudge, in milliseconds. */
export const SYNC_STEP_MS = 250;

/** Your own group photo, shown until the first photo of the night is taken. Put it in public/photos/. */
export const PLACEHOLDER_PHOTO = '/photos/placeholder.jpg';
