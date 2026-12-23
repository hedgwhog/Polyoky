import { describe, expect, it } from 'vitest';
import { parseSpotifyLink } from './links';

const ID = '4uLU6hMCjMI75M1A2tKUQC';

describe('parseSpotifyLink', () => {
  it('understands URLs and URIs', () => {
    expect(parseSpotifyLink(`https://open.spotify.com/track/${ID}?si=abc`)).toEqual({ type: 'track', id: ID });
    expect(parseSpotifyLink(`https://open.spotify.com/intl-nl/album/${ID}`)).toEqual({ type: 'album', id: ID });
    expect(parseSpotifyLink(`spotify:playlist:${ID}`)).toEqual({ type: 'playlist', id: ID });
  });
  it('rejects other text', () => {
    expect(parseSpotifyLink('hello')).toBeNull();
    expect(parseSpotifyLink(`https://open.spotify.com/artist/${ID}`)).toBeNull();
  });
});
