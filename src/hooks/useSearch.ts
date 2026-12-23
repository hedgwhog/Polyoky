import { useEffect, useState } from 'react';
import { search, type SearchResults } from '../lib/spotify/api';
import { looksLikeLink } from '../lib/spotify/links';
import { toast } from '../store/app';

/** Debounced Spotify search. Links are ignored (they're opened instead). */
export function useSearch(query: string, types?: Array<'track' | 'album' | 'playlist'>) {
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const typesKey = types?.join(',');
  useEffect(() => {
    const q = query.trim();
    if (!q || looksLikeLink(q)) { setResults(null); setLoading(false); return; }
    setLoading(true);
    let cancelled = false;
    const timer = setTimeout(() => {
      search(q, types)
        .then((r) => { if (!cancelled) setResults(r); })
        .catch(() => { if (!cancelled) toast('Search failed. Try again.', 'error'); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, 350);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, typesKey]);
  return { results, loading };
}
