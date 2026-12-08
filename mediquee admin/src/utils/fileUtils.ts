/**
 * Resolves a document URL (Supabase Storage CDN, full URL, or backend /uploads/ path)
 * to an absolute loadable URL for previews and downloads.
 */
export function resolveFileUrl(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  const configuredBase = (import.meta as any).env?.VITE_API_URL?.replace(/\/api\/v1\/?$/, '') || '';
  const isMediqueeDomain =
    typeof window !== 'undefined' && /^([a-z0-9-]+\.)?mediquee\.in$/i.test(window.location.hostname);
  const backendBase = configuredBase || (isMediqueeDomain ? 'https://api.mediquee.in' : '');
  return `${backendBase}${url.startsWith('/') ? '' : '/'}${url}`;
}

