import { supabase } from './supabase';

// Hostinger Node.js / Express Backend API Client
// Automatically uses Hostinger Express (/api/...) when running,
// and seamlessly falls back to Supabase if deployed as a static Vite site.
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

export function isJsonResponse(res: Response): boolean {
  return (res.headers.get('content-type') || '').includes('application/json');
}

export interface PortfolioPayload {
  title: string;
  category: 'ai-video' | 'video' | 'website' | 'project';
  description: string;
  video_url?: string | null;
  website_url?: string | null;
  thumbnail_url?: string | null;
  tags: string[];
  videoFile?: File | null;
  thumbnailFile?: File | null;
}

async function uploadToSupabaseStorage(file: File, folder: 'videos' | 'thumbnails'): Promise<string> {
  const ext = file.name.split('.').pop() || 'bin';
  const filePath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage
    .from('portfolio-media')
    .upload(filePath, file, { cacheControl: '3600', upsert: false });
  if (error) throw new Error(`Storage upload failed: ${error.message}`);
  const { data } = supabase.storage.from('portfolio-media').getPublicUrl(filePath);
  return data.publicUrl;
}

export async function loadPortfolioItems(): Promise<{
  items: any[];
  source: 'hostinger-express' | 'supabase' | 'offline';
}> {
  try {
    const res = await fetch(apiUrl('/api/portfolio'));
    if (res.ok && isJsonResponse(res)) {
      const data = await res.json();
      if (Array.isArray(data)) {
        return { items: data, source: 'hostinger-express' };
      }
    }
  } catch {
    // Express not reachable, try Supabase
  }

  try {
    const { data, error } = await supabase
      .from('portfolio_items')
      .select('*')
      .order('created_at', { ascending: false });
    if (!error && Array.isArray(data)) {
      return { items: data, source: 'supabase' };
    }
  } catch {
    // Supabase unavailable
  }

  return { items: [], source: 'offline' };
}

export async function publishPortfolioItem(
  payload: PortfolioPayload,
  adminPin: string
): Promise<{ item: any; source: 'hostinger-express' | 'supabase' }> {
  // 1. Try Hostinger Express Backend first
  try {
    const form = new FormData();
    form.append('title', payload.title);
    form.append('category', payload.category);
    form.append('description', payload.description);
    if (payload.video_url) form.append('video_url', payload.video_url);
    if (payload.website_url) form.append('website_url', payload.website_url);
    if (payload.thumbnail_url) form.append('thumbnail_url', payload.thumbnail_url);
    form.append('tags', JSON.stringify(payload.tags));
    if (payload.videoFile) form.append('video', payload.videoFile);
    if (payload.thumbnailFile) form.append('thumbnail', payload.thumbnailFile);

    const res = await fetch(apiUrl('/api/portfolio'), {
      method: 'POST',
      headers: { 'x-admin-pin': adminPin },
      body: form,
    });

    if (res.ok && isJsonResponse(res)) {
      const created = await res.json();
      return { item: created, source: 'hostinger-express' };
    }
    if (res.status === 401 && isJsonResponse(res)) {
      throw new Error('Unauthorized: Admin PIN rejected by server.');
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Unauthorized:')) {
      throw err;
    }
    // Otherwise Express isn't running on /api — fall through to Supabase
  }

  // 2. Fallback to Supabase (for Hostinger static Vite deploys)
  let finalVideoUrl = payload.video_url || null;
  let finalThumbUrl = payload.thumbnail_url || null;

  if (payload.videoFile) {
    finalVideoUrl = await uploadToSupabaseStorage(payload.videoFile, 'videos');
  }
  if (payload.thumbnailFile) {
    finalThumbUrl = await uploadToSupabaseStorage(payload.thumbnailFile, 'thumbnails');
  }

  const { data, error } = await supabase
    .from('portfolio_items')
    .insert([
      {
        title: payload.title,
        category: payload.category,
        description: payload.description,
        video_url: finalVideoUrl,
        website_url: payload.website_url || null,
        thumbnail_url: finalThumbUrl,
        tags: payload.tags,
      },
    ])
    .select()
    .single();

  if (error) {
    throw new Error(`Upload failed: ${error.message}`);
  }

  return { item: data, source: 'supabase' };
}

export async function removePortfolioItem(id: string, adminPin: string): Promise<void> {
  try {
    const res = await fetch(apiUrl(`/api/portfolio/${id}`), {
      method: 'DELETE',
      headers: { 'x-admin-pin': adminPin },
    });
    if (res.ok && isJsonResponse(res)) {
      return;
    }
  } catch {
    // Fall through to Supabase
  }

  const { error } = await supabase.from('portfolio_items').delete().eq('id', id);
  if (error) {
    throw new Error(error.message);
  }
}
