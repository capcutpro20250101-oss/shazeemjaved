import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { apiUrl, resolveMediaUrl } from '../lib/api';

export type PortfolioCategory = 'ai-video' | 'video' | 'website' | 'project';

export interface PortfolioItem {
  id: string;
  title: string;
  category: PortfolioCategory;
  description: string;
  video_url?: string | null;
  website_url?: string | null;
  thumbnail_url?: string | null;
  tags: string[];
  created_at?: string;
}

const DEFAULT_FALLBACK_PIN = import.meta.env.VITE_PORTFOLIO_ADMIN_PIN || 'SHazeemJA00@@';
const LOCAL_STORAGE_KEY = 'shazeem_portfolio_items_fallback';
const SESSION_PIN_KEY = 'portfolio_admin_pin';

const CATEGORY_LABELS: Record<PortfolioCategory, string> = {
  'ai-video': 'AI VIDEO',
  video: 'VIDEO',
  website: 'WEBSITE',
  project: 'PROJECT',
};

const FILTER_TABS: { id: 'all' | PortfolioCategory; label: string }[] = [
  { id: 'all', label: 'ALL WORK' },
  { id: 'ai-video', label: 'AI VIDEOS' },
  { id: 'video', label: 'VIDEOS' },
  { id: 'website', label: 'WEBSITES' },
  { id: 'project', label: 'PROJECTS' },
];

function extractYouTubeId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtu.be')) {
      return u.pathname.slice(1).split('/')[0] || null;
    }
    if (u.hostname.includes('youtube.com')) {
      if (u.pathname.startsWith('/shorts/')) {
        return u.pathname.split('/shorts/')[1]?.split('/')[0] || null;
      }
      if (u.pathname.startsWith('/embed/')) {
        return u.pathname.split('/embed/')[1]?.split('/')[0] || null;
      }
      return u.searchParams.get('v');
    }
  } catch {
    return null;
  }
  return null;
}

function getEmbedUrl(url: string): string | null {
  const ytId = extractYouTubeId(url);
  if (ytId) {
    return `https://www.youtube.com/embed/${ytId}?autoplay=1&rel=0`;
  }

  try {
    const u = new URL(url);
    if (u.hostname.includes('vimeo.com')) {
      const match = u.pathname.match(/\/(\d+)/);
      if (match?.[1]) {
        return `https://player.vimeo.com/video/${match[1]}?autoplay=1`;
      }
    }
    if (u.hostname.includes('drive.google.com')) {
      const match = u.pathname.match(/\/file\/d\/([^/]+)/);
      if (match?.[1]) {
        return `https://drive.google.com/file/d/${match[1]}/preview`;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function getAutoThumbnail(item: PortfolioItem): string | null {
  if (item.thumbnail_url) return resolveMediaUrl(item.thumbnail_url);
  if (item.video_url) {
    const ytId = extractYouTubeId(item.video_url);
    if (ytId) return `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`;
  }
  return null;
}

export const PortfolioSection: React.FC = () => {
  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState<'all' | PortfolioCategory>('all');
  const [backendOnline, setBackendOnline] = useState(true);

  // Admin & modals
  const [adminPin, setAdminPin] = useState<string>(() => {
    try {
      return sessionStorage.getItem(SESSION_PIN_KEY) || '';
    } catch {
      return '';
    }
  });
  const isAdminUnlocked = Boolean(adminPin);

  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [previewItem, setPreviewItem] = useState<PortfolioItem | null>(null);

  // Upload form state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<PortfolioCategory>('ai-video');
  const [description, setDescription] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const loadLocalFallback = useCallback((): PortfolioItem[] => {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as PortfolioItem[]) : [];
    } catch {
      return [];
    }
  }, []);

  const saveLocalFallback = useCallback((nextItems: PortfolioItem[]) => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(nextItems));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const fetchPortfolio = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/portfolio'));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as PortfolioItem[];
      setBackendOnline(true);
      setItems(Array.isArray(data) ? data : []);
    } catch {
      setBackendOnline(false);
      setItems(loadLocalFallback());
    } finally {
      setLoading(false);
    }
  }, [loadLocalFallback]);

  useEffect(() => {
    fetchPortfolio();
  }, [fetchPortfolio]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const candidate = pinInput.trim();
    if (!candidate) return;

    setVerifyingPin(true);
    setPinError('');

    try {
      const res = await fetch(apiUrl('/api/admin/verify'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: candidate }),
      });

      if (res.ok) {
        setBackendOnline(true);
        setAdminPin(candidate);
        try {
          sessionStorage.setItem(SESSION_PIN_KEY, candidate);
        } catch {
          // Ignore
        }
        setShowPinModal(false);
        setPinInput('');
        setShowUploadModal(true);
      } else {
        setPinError('Invalid PIN. Please try again.');
      }
    } catch {
      // Backend offline fallback check
      if (candidate === DEFAULT_FALLBACK_PIN) {
        setBackendOnline(false);
        setAdminPin(candidate);
        try {
          sessionStorage.setItem(SESSION_PIN_KEY, candidate);
        } catch {
          // Ignore
        }
        setShowPinModal(false);
        setPinInput('');
        setShowUploadModal(true);
      } else {
        setPinError('Invalid PIN. Please try again.');
      }
    } finally {
      setVerifyingPin(false);
    }
  };

  const handleLock = () => {
    setAdminPin('');
    try {
      sessionStorage.removeItem(SESSION_PIN_KEY);
    } catch {
      // Ignore
    }
  };

  const resetForm = () => {
    setTitle('');
    setCategory('ai-video');
    setDescription('');
    setVideoUrl('');
    setWebsiteUrl('');
    setThumbnailUrl('');
    setTagsInput('');
    setVideoFile(null);
    setThumbnailFile(null);
    setUploadStatus(null);
    setUploadError(null);
  };

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setUploadError('Please enter a project title.');
      return;
    }

    setUploading(true);
    setUploadError(null);
    setUploadStatus('Uploading to Hostinger backend...');

    const parsedTags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    try {
      const form = new FormData();
      form.append('title', title.trim());
      form.append('category', category);
      form.append('description', description.trim());
      if (videoUrl.trim()) form.append('video_url', videoUrl.trim());
      if (websiteUrl.trim()) form.append('website_url', websiteUrl.trim());
      if (thumbnailUrl.trim()) form.append('thumbnail_url', thumbnailUrl.trim());
      form.append('tags', JSON.stringify(parsedTags));
      if (videoFile) form.append('video', videoFile);
      if (thumbnailFile) form.append('thumbnail', thumbnailFile);

      const res = await fetch(apiUrl('/api/portfolio'), {
        method: 'POST',
        headers: {
          'x-admin-pin': adminPin,
        },
        body: form,
      });

      if (res.status === 401) {
        throw new Error('Unauthorized: Admin PIN rejected by server.');
      }
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `Server error (${res.status})`);
      }

      const created = (await res.json()) as PortfolioItem;
      setBackendOnline(true);
      setItems((prev) => [created, ...prev]);
      resetForm();
      setShowUploadModal(false);
    } catch (err) {
      if (videoFile || thumbnailFile) {
        setUploadError(
          err instanceof Error
            ? `${err.message} (Make sure the Hostinger Express server is running.)`
            : 'Upload failed. Make sure the Hostinger Express server is running.'
        );
      } else {
        // Offline local preview fallback for URL-only items
        const localItem: PortfolioItem = {
          id: `local-${Date.now()}`,
          title: title.trim(),
          category,
          description: description.trim(),
          video_url: videoUrl.trim() || null,
          website_url: websiteUrl.trim() || null,
          thumbnail_url: thumbnailUrl.trim() || null,
          tags: parsedTags,
          created_at: new Date().toISOString(),
        };
        const next = [localItem, ...items];
        setItems(next);
        saveLocalFallback(next);
        setBackendOnline(false);
        resetForm();
        setShowUploadModal(false);
      }
    } finally {
      setUploading(false);
      setUploadStatus(null);
    }
  };

  const handleDeleteItem = async (item: PortfolioItem) => {
    if (!window.confirm(`Delete "${item.title}" from your portfolio?`)) return;

    if (backendOnline && !item.id.startsWith('local-')) {
      try {
        const res = await fetch(apiUrl(`/api/portfolio/${item.id}`), {
          method: 'DELETE',
          headers: {
            'x-admin-pin': adminPin,
          },
        });
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          alert(errBody.error || 'Could not delete item from server.');
          return;
        }
      } catch {
        alert('Unable to reach Hostinger backend server.');
        return;
      }
    }

    const next = items.filter((i) => i.id !== item.id);
    setItems(next);
    if (!backendOnline) {
      saveLocalFallback(next);
    }
    if (previewItem?.id === item.id) {
      setPreviewItem(null);
    }
  };

  const filteredItems =
    activeFilter === 'all' ? items : items.filter((item) => item.category === activeFilter);

  const countByCategory = (id: 'all' | PortfolioCategory) =>
    id === 'all' ? items.length : items.filter((i) => i.category === id).length;

  return (
    <section
      id="portfolio"
      className="relative w-full bg-black text-[#E8DFD8] font-sans selection:bg-[#B0121A] selection:text-white py-24 px-6 sm:px-12 lg:px-20 overflow-hidden"
    >
      {/* Subtle Ambient Glows */}
      <div className="absolute top-1/4 right-1/4 w-[36rem] h-[36rem] bg-[#B0121A]/06 rounded-full blur-[180px] pointer-events-none" />
      <div className="absolute bottom-1/4 left-1/4 w-[30rem] h-[30rem] bg-[#6E0D12]/10 rounded-full blur-[170px] pointer-events-none" />

      <div className="max-w-7xl mx-auto w-full relative z-10">
        {/* Eyebrow Header */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.7 }}
          className="flex flex-wrap items-center justify-between gap-4 mb-5"
        >
          <div className="flex items-center space-x-4">
            <span
              className="text-[11px] font-medium tracking-[0.35em] uppercase text-[#B0121A]"
              style={{ fontFamily: "'Montserrat', sans-serif" }}
            >
              04.5 / CREATIVE VAULT &amp; PORTFOLIO
            </span>
            <div className="w-20 h-[1.5px] bg-gradient-to-r from-[#B0121A] via-[#6E0D12] to-transparent shadow-[0_0_5px_rgba(176,18,26,0.3)]" />
          </div>

          {/* Admin Upload / Manage Trigger */}
          <div className="flex items-center space-x-3">
            {isAdminUnlocked && (
              <button
                type="button"
                onClick={handleLock}
                className="px-3.5 py-2 border border-[#6E0D12]/50 bg-[#080304] hover:border-[#B0121A] text-[#8A8580] hover:text-[#E8DFD8] text-[10px] font-mono tracking-[0.2em] uppercase transition-colors cursor-pointer"
              >
                LOCK ADMIN
              </button>
            )}
            <button
              type="button"
              onClick={() => (isAdminUnlocked ? setShowUploadModal(true) : setShowPinModal(true))}
              className="inline-flex items-center space-x-2 px-5 py-2.5 border border-[#B0121A] bg-[#6E0D12]/25 hover:bg-[#B0121A] text-[#E8DFD8] hover:text-white text-[10.5px] font-medium tracking-[0.24em] uppercase transition-all duration-300 shadow-[0_0_15px_rgba(176,18,26,0.18)] cursor-pointer"
              style={{ fontFamily: "'Montserrat', sans-serif" }}
            >
              <span>+</span>
              <span>{isAdminUnlocked ? 'UPLOAD WORK' : 'MANAGE / UPLOAD'}</span>
            </button>
          </div>
        </motion.div>

        {/* Section Headline */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col md:flex-row md:items-end justify-between mb-12"
        >
          <h2
            className="text-5xl sm:text-6xl md:text-7xl lg:text-[5.5rem] tracking-tight uppercase leading-[0.85] select-none"
            style={{ fontFamily: "'Bebas Neue', sans-serif" }}
          >
            <span className="block text-transparent bg-clip-text bg-gradient-to-b from-[#FFFFFF] via-[#E8DFD8] to-[#8A8580]">
              VIDEOS, AI REELS
            </span>
            <span className="block text-transparent bg-clip-text bg-gradient-to-b from-[#FF2E3B] via-[#B0121A] to-[#6E0D12] drop-shadow-[0_4px_12px_rgba(176,18,26,0.25)]">
              &amp; LIVE WEBSITES.
            </span>
          </h2>

          <p
            className="text-xs sm:text-sm font-light text-[#8A8580] max-w-md mt-4 md:mt-0 leading-relaxed"
            style={{ fontFamily: "'Montserrat', sans-serif" }}
          >
            A curated showcase of AI-generated commercials, edited videos, live websites, and completed digital projects.
          </p>
        </motion.div>

        {/* Backend Status Notice (Only visible when admin is unlocked and Express server is offline) */}
        {isAdminUnlocked && !backendOnline && (
          <div className="mb-8 p-4 rounded-sm border border-[#B0121A]/60 bg-[#140507] text-xs font-mono text-[#E8DFD8] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <span className="text-[#FF2E3B] font-bold">HOSTINGER EXPRESS SERVER OFFLINE: </span>
              <span>
                Start the backend with <code className="text-white">npm --prefix server start</code> (or deploy <code className="text-white">server/</code> on Hostinger VPS) to enable permanent video uploads.
              </span>
            </div>
            <button
              type="button"
              onClick={fetchPortfolio}
              className="shrink-0 px-3 py-1.5 border border-[#B0121A] text-[10px] tracking-widest uppercase hover:bg-[#B0121A] transition-colors cursor-pointer"
            >
              RETRY
            </button>
          </div>
        )}

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2.5 mb-12 pb-6 border-b border-[#6E0D12]/25">
          {FILTER_TABS.map((tab) => {
            const active = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveFilter(tab.id)}
                className={`px-4 py-2 text-[10.5px] font-mono tracking-[0.2em] uppercase rounded-sm border transition-all duration-300 cursor-pointer ${
                  active
                    ? 'border-[#B0121A] bg-[#B0121A] text-white shadow-[0_0_16px_rgba(176,18,26,0.3)]'
                    : 'border-[#6E0D12]/40 bg-[#080304] text-[#8A8580] hover:border-[#B0121A]/70 hover:text-[#E8DFD8]'
                }`}
              >
                {tab.label}{' '}
                <span className={active ? 'text-white/80' : 'text-[#B0121A]'}>
                  ({countByCategory(tab.id)})
                </span>
              </button>
            );
          })}
        </div>

        {/* Portfolio Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-96 rounded-xl border border-[#6E0D12]/30 bg-[#080304] animate-pulse"
              />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="relative rounded-xl border border-[#6E0D12]/40 bg-[#080304] p-12 sm:p-16 text-center overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#B0121A]/60 to-transparent" />
            <p className="text-[10.5px] font-mono tracking-[0.3em] uppercase text-[#B0121A] mb-3">
              // PORTFOLIO VAULT READY
            </p>
            <h3
              className="text-3xl sm:text-4xl text-white uppercase tracking-wide mb-3"
              style={{ fontFamily: "'Bebas Neue', sans-serif" }}
            >
              NO ITEMS IN THIS CATEGORY YET
            </h3>
            <p
              className="text-xs sm:text-sm text-[#8A8580] max-w-md mx-auto mb-8 leading-relaxed"
              style={{ fontFamily: "'Montserrat', sans-serif" }}
            >
              Upload your AI videos, edited reels, live website links, or client projects directly from here.
            </p>
            <button
              type="button"
              onClick={() => (isAdminUnlocked ? setShowUploadModal(true) : setShowPinModal(true))}
              className="inline-flex items-center space-x-2 px-6 py-3 border border-[#B0121A] bg-[#6E0D12]/25 hover:bg-[#B0121A] text-[#E8DFD8] hover:text-white text-[11px] font-medium tracking-[0.24em] uppercase transition-all duration-300 cursor-pointer"
              style={{ fontFamily: "'Montserrat', sans-serif" }}
            >
              <span>+ UPLOAD YOUR FIRST PROJECT</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
            <AnimatePresence mode="popLayout">
              {filteredItems.map((item) => {
                const thumb = getAutoThumbnail(item);
                const resolvedVideo = resolveMediaUrl(item.video_url);
                const hasVideo = Boolean(resolvedVideo);
                const hasWebsite = Boolean(item.website_url);

                return (
                  <motion.article
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.35 }}
                    className="group relative flex flex-col rounded-xl border border-[#6E0D12]/40 bg-[#080304] overflow-hidden shadow-[0_18px_45px_rgba(0,0,0,0.85)] hover:border-[#B0121A]/80 transition-colors duration-300"
                  >
                    {/* Top Light Flare */}
                    <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#B0121A]/60 to-transparent z-20" />

                    {/* Media Preview (16:9) */}
                    <div
                      onClick={() => setPreviewItem(item)}
                      className="relative aspect-video w-full bg-[#0D0406] overflow-hidden cursor-pointer border-b border-[#6E0D12]/30"
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={item.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          loading="lazy"
                        />
                      ) : hasVideo && !getEmbedUrl(resolvedVideo || '') ? (
                        <video
                          src={resolvedVideo || undefined}
                          muted
                          playsInline
                          preload="metadata"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#160508] via-[#0A0203] to-black p-6 text-center">
                          <span className="text-3xl mb-2 text-[#B0121A]">
                            {hasVideo ? '▶' : '↗'}
                          </span>
                          <span className="text-[10px] font-mono tracking-[0.25em] uppercase text-[#8A8580]">
                            {CATEGORY_LABELS[item.category]}
                          </span>
                        </div>
                      )}

                      {/* Dark Vignette + Play Indicator */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex items-center justify-center">
                        {hasVideo && (
                          <div className="w-12 h-12 rounded-full border border-[#FF2E3B]/80 bg-black/70 group-hover:bg-[#B0121A] flex items-center justify-center transition-all duration-300 shadow-[0_0_20px_rgba(176,18,26,0.45)]">
                            <span className="text-white text-sm ml-0.5">▶</span>
                          </div>
                        )}
                      </div>

                      {/* Category Badge */}
                      <span className="absolute top-3 left-3 px-2.5 py-1 text-[9.5px] font-mono tracking-[0.2em] uppercase bg-black/80 border border-[#B0121A]/70 text-[#FF2E3B] backdrop-blur-sm">
                        {CATEGORY_LABELS[item.category]}
                      </span>

                      {/* Admin Delete Button */}
                      {isAdminUnlocked && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteItem(item);
                          }}
                          className="absolute top-3 right-3 px-2.5 py-1 text-[9.5px] font-mono tracking-[0.15em] uppercase bg-black/85 border border-[#FF2E3B]/70 text-[#FF2E3B] hover:bg-[#B0121A] hover:text-white transition-colors cursor-pointer"
                        >
                          DELETE
                        </button>
                      )}
                    </div>

                    {/* Card Body */}
                    <div className="flex flex-col flex-1 justify-between p-6">
                      <div>
                        <h3
                          className="text-2xl sm:text-3xl font-normal tracking-wide text-white group-hover:text-[#FF2E3B] transition-colors uppercase leading-tight mb-2"
                          style={{ fontFamily: "'Bebas Neue', sans-serif" }}
                        >
                          {item.title}
                        </h3>

                        {item.description && (
                          <p
                            className="text-xs text-[#E8DFD8]/80 font-light leading-relaxed line-clamp-3 mb-4"
                            style={{ fontFamily: "'Montserrat', sans-serif" }}
                          >
                            {item.description}
                          </p>
                        )}

                        {item.tags && item.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mb-5">
                            {item.tags.map((tag) => (
                              <span
                                key={tag}
                                className="px-2.5 py-0.5 text-[9.5px] font-mono uppercase tracking-[0.14em] border border-[#6E0D12]/40 bg-[#120507] text-[#E8DFD8]/90 rounded-sm"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Action Footer */}
                      <div className="flex items-center gap-2.5 pt-4 border-t border-[#6E0D12]/25">
                        {hasVideo && (
                          <button
                            type="button"
                            onClick={() => setPreviewItem(item)}
                            className="flex-1 py-2.5 px-3 border border-[#B0121A] bg-[#6E0D12]/25 hover:bg-[#B0121A] text-[#E8DFD8] hover:text-white text-[10px] font-mono tracking-[0.2em] uppercase transition-colors cursor-pointer"
                          >
                            ▶ WATCH
                          </button>
                        )}
                        {hasWebsite && (
                          <a
                            href={item.website_url || '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 text-center py-2.5 px-3 border border-[#6E0D12]/60 bg-[#050203] hover:border-[#B0121A] hover:text-white text-[#E8DFD8] text-[10px] font-mono tracking-[0.2em] uppercase transition-colors"
                          >
                            LIVE LINK ↗
                          </a>
                        )}
                        {!hasVideo && !hasWebsite && (
                          <button
                            type="button"
                            onClick={() => setPreviewItem(item)}
                            className="w-full py-2.5 px-3 border border-[#6E0D12]/40 bg-[#050203] hover:border-[#B0121A] text-[#8A8580] hover:text-white text-[10px] font-mono tracking-[0.2em] uppercase transition-colors cursor-pointer"
                          >
                            VIEW DETAILS
                          </button>
                        )}
                      </div>
                    </div>
                  </motion.article>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* ================= ADMIN PIN MODAL ================= */}
      <AnimatePresence>
        {showPinModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setShowPinModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-xl border border-[#B0121A]/60 bg-[#080304] p-7 shadow-[0_25px_70px_rgba(0,0,0,0.95)]"
            >
              <span className="text-[10px] font-mono tracking-[0.3em] uppercase text-[#B0121A] block mb-2">
                // OWNER ACCESS
              </span>
              <h3
                className="text-3xl text-white uppercase tracking-wide mb-2"
                style={{ fontFamily: "'Bebas Neue', sans-serif" }}
              >
                UNLOCK PORTFOLIO UPLOADER
              </h3>
              <p className="text-xs text-[#8A8580] mb-6 leading-relaxed">
                Enter your admin PIN to upload new AI videos, reels, website links, or manage existing items.
              </p>

              <form onSubmit={handleUnlock} className="space-y-4">
                <input
                  type="password"
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value);
                    setPinError('');
                  }}
                  placeholder="Enter Admin PIN"
                  autoFocus
                  className="w-full px-4 py-3 bg-[#050203] border border-[#6E0D12]/60 focus:border-[#B0121A] focus:outline-none text-sm font-mono text-white rounded-sm"
                />
                {pinError && <p className="text-xs font-mono text-[#FF2E3B]">{pinError}</p>}

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowPinModal(false)}
                    className="px-4 py-2.5 text-[10.5px] font-mono uppercase tracking-[0.2em] text-[#8A8580] hover:text-white cursor-pointer"
                  >
                    CANCEL
                  </button>
                  <button
                    type="submit"
                    disabled={verifyingPin}
                    className="px-6 py-2.5 border border-[#B0121A] bg-[#B0121A] hover:bg-[#FF2E3B] disabled:opacity-50 text-white text-[10.5px] font-mono uppercase tracking-[0.2em] transition-colors cursor-pointer"
                  >
                    {verifyingPin ? 'CHECKING...' : 'UNLOCK'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= UPLOAD PORTFOLIO ITEM MODAL ================= */}
      <AnimatePresence>
        {showUploadModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
            onClick={() => !uploading && setShowUploadModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl my-8 rounded-xl border border-[#B0121A]/60 bg-[#080304] p-6 sm:p-8 shadow-[0_25px_70px_rgba(0,0,0,0.95)] max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between mb-6">
                <div>
                  <span className="text-[10px] font-mono tracking-[0.3em] uppercase text-[#B0121A] block mb-1">
                    // ADD TO PORTFOLIO (HOSTINGER)
                  </span>
                  <h3
                    className="text-3xl sm:text-4xl text-white uppercase tracking-wide"
                    style={{ fontFamily: "'Bebas Neue', sans-serif" }}
                  >
                    UPLOAD VIDEO, AI REEL OR WEBSITE
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setShowUploadModal(false)}
                  className="text-[#8A8580] hover:text-white text-xl leading-none px-2 py-1 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleCreateItem} className="space-y-5">
                {/* Category Selector */}
                <div>
                  <label className="block text-[10px] font-mono tracking-[0.22em] uppercase text-[#8A8580] mb-2">
                    CATEGORY *
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(['ai-video', 'video', 'website', 'project'] as PortfolioCategory[]).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={`py-2.5 px-3 text-[10px] font-mono tracking-[0.18em] uppercase border rounded-sm transition-colors cursor-pointer ${
                          category === cat
                            ? 'border-[#B0121A] bg-[#B0121A] text-white'
                            : 'border-[#6E0D12]/50 bg-[#050203] text-[#8A8580] hover:text-white'
                        }`}
                      >
                        {CATEGORY_LABELS[cat]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Title */}
                <div>
                  <label className="block text-[10px] font-mono tracking-[0.22em] uppercase text-[#8A8580] mb-2">
                    PROJECT TITLE *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Cinematic AI Perfume Commercial / Luxury Brand Store"
                    className="w-full px-4 py-3 bg-[#050203] border border-[#6E0D12]/50 focus:border-[#B0121A] focus:outline-none text-sm text-white rounded-sm"
                  />
                </div>

                {/* Description */}
                <div>
                  <label className="block text-[10px] font-mono tracking-[0.22em] uppercase text-[#8A8580] mb-2">
                    DESCRIPTION
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Briefly describe what you built, AI tools used, or campaign results..."
                    className="w-full px-4 py-3 bg-[#050203] border border-[#6E0D12]/50 focus:border-[#B0121A] focus:outline-none text-sm text-white rounded-sm resize-none"
                  />
                </div>

                {/* Video File Upload OR Video URL */}
                <div className="p-4 rounded-sm border border-[#6E0D12]/40 bg-[#050203] space-y-3">
                  <label className="block text-[10px] font-mono tracking-[0.22em] uppercase text-[#B0121A]">
                    VIDEO / AI VIDEO (UPLOAD FILE TO HOSTINGER OR PASTE LINK)
                  </label>
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-[#8A8580] file:mr-4 file:py-2 file:px-4 file:border file:border-[#B0121A] file:bg-[#6E0D12]/25 file:text-[#E8DFD8] file:text-[10px] file:font-mono file:uppercase file:tracking-widest hover:file:bg-[#B0121A] file:cursor-pointer"
                  />
                  {videoFile && (
                    <p className="text-[11px] font-mono text-[#E8DFD8]">
                      Selected: {videoFile.name} ({(videoFile.size / (1024 * 1024)).toFixed(1)} MB)
                    </p>
                  )}
                  <input
                    type="url"
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="Or paste YouTube / Shorts / Vimeo / Google Drive / MP4 URL"
                    className="w-full px-3.5 py-2.5 bg-black border border-[#6E0D12]/40 focus:border-[#B0121A] focus:outline-none text-xs text-white rounded-sm"
                  />
                </div>

                {/* Website Link */}
                <div>
                  <label className="block text-[10px] font-mono tracking-[0.22em] uppercase text-[#8A8580] mb-2">
                    WEBSITE / LIVE PROJECT LINK (OPTIONAL)
                  </label>
                  <input
                    type="url"
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full px-4 py-3 bg-[#050203] border border-[#6E0D12]/50 focus:border-[#B0121A] focus:outline-none text-sm text-white rounded-sm"
                  />
                </div>

                {/* Thumbnail Upload OR Thumbnail URL */}
                <div className="p-4 rounded-sm border border-[#6E0D12]/40 bg-[#050203] space-y-3">
                  <label className="block text-[10px] font-mono tracking-[0.22em] uppercase text-[#8A8580]">
                    THUMBNAIL / COVER IMAGE (OPTIONAL — AUTO-DETECTED FOR YOUTUBE)
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setThumbnailFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-[#8A8580] file:mr-4 file:py-2 file:px-4 file:border file:border-[#6E0D12]/70 file:bg-[#120507] file:text-[#E8DFD8] file:text-[10px] file:font-mono file:uppercase file:tracking-widest hover:file:border-[#B0121A] file:cursor-pointer"
                  />
                  <input
                    type="url"
                    value={thumbnailUrl}
                    onChange={(e) => setThumbnailUrl(e.target.value)}
                    placeholder="Or paste Thumbnail Image URL"
                    className="w-full px-3.5 py-2.5 bg-black border border-[#6E0D12]/40 focus:border-[#B0121A] focus:outline-none text-xs text-white rounded-sm"
                  />
                </div>

                {/* Tags */}
                <div>
                  <label className="block text-[10px] font-mono tracking-[0.22em] uppercase text-[#8A8580] mb-2">
                    TOOLS / TAGS (COMMA SEPARATED)
                  </label>
                  <input
                    type="text"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="e.g. Kling AI, Runway Gen-3, CapCut, React, Shopify"
                    className="w-full px-4 py-3 bg-[#050203] border border-[#6E0D12]/50 focus:border-[#B0121A] focus:outline-none text-sm text-white rounded-sm"
                  />
                </div>

                {uploadStatus && (
                  <p className="text-xs font-mono text-[#E8DFD8] animate-pulse">{uploadStatus}</p>
                )}
                {uploadError && (
                  <p className="text-xs font-mono text-[#FF2E3B]">{uploadError}</p>
                )}

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#6E0D12]/30">
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => setShowUploadModal(false)}
                    className="px-4 py-2.5 text-[10.5px] font-mono uppercase tracking-[0.2em] text-[#8A8580] hover:text-white cursor-pointer"
                  >
                    CANCEL
                  </button>
                  <button
                    type="submit"
                    disabled={uploading}
                    className="px-7 py-3 border border-[#B0121A] bg-[#B0121A] hover:bg-[#FF2E3B] disabled:opacity-50 text-white text-[10.5px] font-mono uppercase tracking-[0.24em] transition-colors cursor-pointer"
                  >
                    {uploading ? 'UPLOADING...' : 'PUBLISH TO PORTFOLIO'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= MEDIA PREVIEW LIGHTBOX ================= */}
      <AnimatePresence>
        {previewItem && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setPreviewItem(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl rounded-xl border border-[#B0121A]/60 bg-[#080304] overflow-hidden shadow-[0_25px_80px_rgba(0,0,0,0.95)]"
            >
              {/* Player / Visual */}
              {resolveMediaUrl(previewItem.video_url) ? (
                <div className="aspect-video w-full bg-black">
                  {getEmbedUrl(resolveMediaUrl(previewItem.video_url) || '') ? (
                    <iframe
                      src={getEmbedUrl(resolveMediaUrl(previewItem.video_url) || '') || ''}
                      title={previewItem.title}
                      className="w-full h-full"
                      allow="autoplay; fullscreen; picture-in-picture"
                      allowFullScreen
                    />
                  ) : (
                    <video
                      src={resolveMediaUrl(previewItem.video_url) || ''}
                      controls
                      autoPlay
                      playsInline
                      className="w-full h-full object-contain bg-black"
                    />
                  )}
                </div>
              ) : getAutoThumbnail(previewItem) ? (
                <div className="aspect-video w-full bg-black">
                  <img
                    src={getAutoThumbnail(previewItem) || ''}
                    alt={previewItem.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : null}

              {/* Details */}
              <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-start justify-between gap-6">
                <div>
                  <span className="text-[10px] font-mono tracking-[0.25em] uppercase text-[#B0121A] block mb-1">
                    {CATEGORY_LABELS[previewItem.category]}
                  </span>
                  <h3
                    className="text-3xl sm:text-4xl text-white uppercase tracking-wide mb-2"
                    style={{ fontFamily: "'Bebas Neue', sans-serif" }}
                  >
                    {previewItem.title}
                  </h3>
                  {previewItem.description && (
                    <p
                      className="text-xs sm:text-sm text-[#E8DFD8]/85 leading-relaxed max-w-2xl mb-4"
                      style={{ fontFamily: "'Montserrat', sans-serif" }}
                    >
                      {previewItem.description}
                    </p>
                  )}
                  {previewItem.tags?.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {previewItem.tags.map((t) => (
                        <span
                          key={t}
                          className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-[0.15em] border border-[#6E0D12]/50 bg-[#120507] text-[#E8DFD8]"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex sm:flex-col items-center sm:items-end gap-3 shrink-0">
                  {previewItem.website_url && (
                    <a
                      href={previewItem.website_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-5 py-2.5 border border-[#B0121A] bg-[#B0121A] hover:bg-[#FF2E3B] text-white text-[10.5px] font-mono tracking-[0.2em] uppercase transition-colors"
                    >
                      OPEN WEBSITE ↗
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setPreviewItem(null)}
                    className="px-4 py-2 border border-[#6E0D12]/50 text-[#8A8580] hover:text-white text-[10px] font-mono tracking-[0.2em] uppercase cursor-pointer"
                  >
                    CLOSE ✕
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};

export default PortfolioSection;
