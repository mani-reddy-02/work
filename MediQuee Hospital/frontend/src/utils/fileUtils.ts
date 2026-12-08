import { API_URL } from '../services/apiConfig';

/**
 * Resolves a document URL (Supabase Storage CDN, full URL, or backend /uploads/ path)
 * to an absolute loadable URL for previews and downloads.
 */
export function resolveFileUrl(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  return `${API_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}

