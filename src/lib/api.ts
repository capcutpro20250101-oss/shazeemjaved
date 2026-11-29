// Hostinger Node.js / Express Backend API Client
// If VITE_API_URL is empty, requests go to the same origin (/api/...),
// which works automatically both in Vite dev (via proxy) and in Hostinger production
// when Express serves the built dist/ folder.
const RAW_API_BASE = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${RAW_API_BASE}${normalized}`;
}

export function resolveMediaUrl(url?: string | null): string | null {
  if (!url) return null;
  if (url.startsWith('/uploads/') && RAW_API_BASE) {
    return `${RAW_API_BASE}${url}`;
  }
  return url;
}

