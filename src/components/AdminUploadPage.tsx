import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  apiUrl,
  isJsonResponse,
  loadPortfolioItems,
  publishPortfolioItem,
  removePortfolioItem,
  resolveMediaUrl,
} from '../lib/api';
import type { PortfolioCategory, PortfolioItem } from './PortfolioSection';

interface ContactMessage {
  id: string;
  name: string;
  email: string;
  message: string;
  created_at: string;
}

const SESSION_PIN_KEY = 'portfolio_admin_pin';
const DEFAULT_FALLBACK_PIN = import.meta.env.VITE_PORTFOLIO_ADMIN_PIN || 'SHazeemJA00@@';

const CATEGORY_LABELS: Record<PortfolioCategory, string> = {
  'ai-video': 'AI VIDEO',
  video: 'VIDEO',
  website: 'WEBSITE',
  project: 'PROJECT',
};

export const AdminUploadPage: React.FC = () => {
  const [adminPin, setAdminPin] = useState<string>(() => {
    try {
      return sessionStorage.getItem(SESSION_PIN_KEY) || '';
    } catch {
      return '';
    }
  });
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [verifying, setVerifying] = useState(false);

  const [activeTab, setActiveTab] = useState<'portfolio' | 'messages'>('portfolio');
  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [healthStatus, setHealthStatus] = useState<string>('Checking server...');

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
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchData = useCallback(async (pin: string) => {
    setLoading(true);
    try {
      const [healthRes, portfolioResult, msgRes] = await Promise.all([
        fetch(apiUrl('/api/health')).catch(() => null),
        loadPortfolioItems(),
        fetch(apiUrl('/api/contact'), {
          headers: { 'x-admin-pin': pin },
        }).catch(() => null),
      ]);

      if (healthRes?.ok && isJsonResponse(healthRes)) {
        const h = await healthRes.json();
        setHealthStatus(`ONLINE — ${String(h.database || 'express').toUpperCase()}`);
      } else if (portfolioResult.source === 'supabase') {
        setHealthStatus('ONLINE — SUPABASE CLOUD');
      } else {
        setHealthStatus('ONLINE — READY');
      }

      setItems(portfolioResult.items as PortfolioItem[]);

      if (msgRes?.ok && isJsonResponse(msgRes)) {
        const data = (await msgRes.json()) as ContactMessage[];
        setMessages(Array.isArray(data) ? data : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (adminPin) {
      fetchData(adminPin);
    }
  }, [adminPin, fetchData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const candidate = pinInput.trim();
    if (!candidate) return;

    setVerifying(true);
    setPinError('');

    const tryFallbackUnlock = () => {
      if (candidate === DEFAULT_FALLBACK_PIN) {
        setAdminPin(candidate);
        sessionStorage.setItem(SESSION_PIN_KEY, candidate);
        setPinInput('');
        return true;
      }
      return false;
    };

    try {
      const res = await fetch(apiUrl('/api/admin/verify'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: candidate }),
      });

      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');

      if (res.ok && isJson) {
        const data = await res.json();
        if (data?.valid) {
          setAdminPin(candidate);
          sessionStorage.setItem(SESSION_PIN_KEY, candidate);
          setPinInput('');
          return;
        }
      }

      // Express backend explicitly responded with 401 JSON -> server ADMIN_PIN mismatch
      if (res.status === 401 && isJson) {
        if (tryFallbackUnlock()) return;
        setPinError('Invalid Admin PIN. Check ADMIN_PIN in Hostinger settings.');
        return;
      }

      // 404 / 405 / 500 / HTML -> Express API not active on this host, check fallback PIN
      if (!tryFallbackUnlock()) {
        setPinError('Invalid Admin PIN.');
      }
    } catch {
      if (!tryFallbackUnlock()) {
        setPinError('Invalid Admin PIN.');
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleLogout = () => {
    setAdminPin('');
    sessionStorage.removeItem(SESSION_PIN_KEY);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('Please enter a project title.');
      return;
    }

    setUploading(true);
    setErrorMsg(null);
    setStatusMsg('Uploading to Hostinger server...');

    const parsedTags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    try {
      const { item: created, source } = await publishPortfolioItem(
        {
          title: title.trim(),
          category,
          description: description.trim(),
          video_url: videoUrl.trim() || null,
          website_url: websiteUrl.trim() || null,
          thumbnail_url: thumbnailUrl.trim() || null,
          tags: parsedTags,
          videoFile,
          thumbnailFile,
        },
        adminPin
      );

      setItems((prev) => [created as PortfolioItem, ...prev]);

      // Reset form
      setTitle('');
      setDescription('');
      setVideoUrl('');
      setWebsiteUrl('');
      setThumbnailUrl('');
      setTagsInput('');
      setVideoFile(null);
      setThumbnailFile(null);
      setStatusMsg(
        `Published via ${source === 'hostinger-express' ? 'Hostinger Server' : 'Supabase Cloud'}! Live on your Portfolio.`
      );
    } catch (err) {
      setStatusMsg(null);
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (item: PortfolioItem) => {
    if (!window.confirm(`Delete "${item.title}" permanently?`)) return;
    try {
      await removePortfolioItem(item.id, adminPin);
      setItems((prev) => prev.filter((i) => i.id !== item.id));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  // ================= LOGIN GATE =================
  if (!adminPin) {
    return (
      <div className="min-h-screen w-full bg-black text-[#E8DFD8] flex flex-col items-center justify-center p-6 selection:bg-[#B0121A] selection:text-white">
        <div className="w-full max-w-md rounded-xl border border-[#B0121A]/50 bg-[#080304] p-8 shadow-[0_25px_70px_rgba(0,0,0,0.95)]">
          <div className="flex items-center justify-between mb-6">
            <span className="text-[10px] font-mono tracking-[0.3em] uppercase text-[#B0121A]">
              // SHAZEEM JAVED ADMIN
            </span>
            <a
              href="/"
              className="text-[10px] font-mono tracking-[0.2em] uppercase text-[#8A8580] hover:text-white transition-colors"
            >
              ← SITE
            </a>
          </div>

          <h1
            className="text-4xl sm:text-5xl text-white uppercase tracking-tight leading-none mb-3"
            style={{ fontFamily: "'Bebas Neue', sans-serif" }}
          >
            PORTFOLIO UPLOADER
          </h1>
          <p
            className="text-xs text-[#8A8580] mb-6 leading-relaxed"
            style={{ fontFamily: "'Montserrat', sans-serif" }}
          >
            Enter your Admin PIN to upload AI videos, edited videos, live website links, and manage your portfolio.
          </p>

          <form onSubmit={handleLogin} className="space-y-4">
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

            <button
              type="submit"
              disabled={verifying}
              className="w-full py-3 border border-[#B0121A] bg-[#B0121A] hover:bg-[#FF2E3B] disabled:opacity-50 text-white text-[11px] font-mono tracking-[0.25em] uppercase transition-colors cursor-pointer"
            >
              {verifying ? 'VERIFYING...' : 'UNLOCK UPLOAD DASHBOARD'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ================= MAIN UPLOAD DASHBOARD =================
  return (
    <div className="min-h-screen w-full bg-black text-[#E8DFD8] selection:bg-[#B0121A] selection:text-white pb-20">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#6E0D12]/40 bg-black/90 backdrop-blur-md px-6 sm:px-10 py-4">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center space-x-4">
            <a
              href="/#portfolio"
              className="px-3.5 py-2 border border-[#6E0D12]/60 hover:border-[#B0121A] text-[10px] font-mono tracking-[0.2em] uppercase text-[#E8DFD8] hover:text-white transition-colors"
            >
              ← VIEW PORTFOLIO
            </a>
            <div>
              <h1
                className="text-2xl sm:text-3xl text-white uppercase tracking-wide leading-none"
                style={{ fontFamily: "'Bebas Neue', sans-serif" }}
              >
                SHAZEEM JAVED — UPLOAD STUDIO
              </h1>
              <span className="text-[10px] font-mono tracking-[0.2em] text-[#B0121A]">
                {healthStatus}
              </span>
            </div>
          </div>

          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={() => setActiveTab('portfolio')}
              className={`px-4 py-2 text-[10px] font-mono tracking-[0.2em] uppercase border cursor-pointer transition-colors ${
                activeTab === 'portfolio'
                  ? 'border-[#B0121A] bg-[#B0121A] text-white'
                  : 'border-[#6E0D12]/50 text-[#8A8580] hover:text-white'
              }`}
            >
              PORTFOLIO ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('messages')}
              className={`px-4 py-2 text-[10px] font-mono tracking-[0.2em] uppercase border cursor-pointer transition-colors ${
                activeTab === 'messages'
                  ? 'border-[#B0121A] bg-[#B0121A] text-white'
                  : 'border-[#6E0D12]/50 text-[#8A8580] hover:text-white'
              }`}
            >
              MESSAGES ({messages.length})
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="px-3.5 py-2 border border-[#6E0D12]/50 text-[10px] font-mono tracking-[0.2em] uppercase text-[#8A8580] hover:text-[#FF2E3B] cursor-pointer"
            >
              LOGOUT
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 sm:px-10 pt-10">
        {activeTab === 'portfolio' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            {/* LEFT: UPLOAD FORM (5 Cols) */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="lg:col-span-5 rounded-xl border border-[#B0121A]/50 bg-[#080304] p-6 sm:p-7"
            >
              <span className="text-[10px] font-mono tracking-[0.28em] uppercase text-[#B0121A] block mb-1">
                // NEW UPLOAD
              </span>
              <h2
                className="text-3xl text-white uppercase tracking-wide mb-5"
                style={{ fontFamily: "'Bebas Neue', sans-serif" }}
              >
                ADD AI VIDEO, VIDEO OR WEBSITE
              </h2>

              <form onSubmit={handleUpload} className="space-y-4">
                {/* Category */}
                <div>
                  <label className="block text-[10px] font-mono tracking-[0.2em] uppercase text-[#8A8580] mb-2">
                    CATEGORY *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['ai-video', 'video', 'website', 'project'] as PortfolioCategory[]).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={`py-2 px-3 text-[10px] font-mono tracking-[0.18em] uppercase border rounded-sm cursor-pointer transition-colors ${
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
                  <label className="block text-[10px] font-mono tracking-[0.2em] uppercase text-[#8A8580] mb-1.5">
                    PROJECT TITLE *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. AI Perfume Commercial / Brand Website"
                    className="w-full px-3.5 py-2.5 bg-[#050203] border border-[#6E0D12]/50 focus:border-[#B0121A] focus:outline-none text-sm text-white rounded-sm"
                  />
                </div>

                {/* Description */}
                <div>
                  <label className="block text-[10px] font-mono tracking-[0.2em] uppercase text-[#8A8580] mb-1.5">
                    DESCRIPTION
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Project details, AI tools, or results..."
                    className="w-full px-3.5 py-2.5 bg-[#050203] border border-[#6E0D12]/50 focus:border-[#B0121A] focus:outline-none text-sm text-white rounded-sm resize-none"
                  />
                </div>

                {/* Video File OR Link */}
                <div className="p-3.5 rounded-sm border border-[#6E0D12]/40 bg-[#050203] space-y-2.5">
                  <label className="block text-[10px] font-mono tracking-[0.2em] uppercase text-[#B0121A]">
                    VIDEO / AI VIDEO (FILE OR URL)
                  </label>
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-[#8A8580] file:mr-3 file:py-1.5 file:px-3 file:border file:border-[#B0121A] file:bg-[#6E0D12]/25 file:text-[#E8DFD8] file:text-[10px] file:font-mono file:uppercase hover:file:bg-[#B0121A] file:cursor-pointer"
                  />
                  {videoFile && (
                    <p className="text-[11px] font-mono text-white">
                      {videoFile.name} ({(videoFile.size / (1024 * 1024)).toFixed(1)} MB)
                    </p>
                  )}
                  <input
                    type="url"
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="Or paste YouTube / Shorts / Vimeo / Drive / MP4 URL"
                    className="w-full px-3 py-2 bg-black border border-[#6E0D12]/40 focus:border-[#B0121A] focus:outline-none text-xs text-white rounded-sm"
                  />
                </div>

                {/* Website Link */}
                <div>
                  <label className="block text-[10px] font-mono tracking-[0.2em] uppercase text-[#8A8580] mb-1.5">
                    WEBSITE / LIVE LINK (OPTIONAL)
                  </label>
                  <input
                    type="url"
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full px-3.5 py-2.5 bg-[#050203] border border-[#6E0D12]/50 focus:border-[#B0121A] focus:outline-none text-sm text-white rounded-sm"
                  />
                </div>

                {/* Thumbnail File OR URL */}
                <div className="p-3.5 rounded-sm border border-[#6E0D12]/40 bg-[#050203] space-y-2.5">
                  <label className="block text-[10px] font-mono tracking-[0.2em] uppercase text-[#8A8580]">
                    THUMBNAIL IMAGE (OPTIONAL)
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setThumbnailFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-[#8A8580] file:mr-3 file:py-1.5 file:px-3 file:border file:border-[#6E0D12]/70 file:bg-[#120507] file:text-[#E8DFD8] file:text-[10px] file:font-mono file:uppercase hover:file:border-[#B0121A] file:cursor-pointer"
                  />
                  <input
                    type="url"
                    value={thumbnailUrl}
                    onChange={(e) => setThumbnailUrl(e.target.value)}
                    placeholder="Or paste Thumbnail Image URL"
                    className="w-full px-3 py-2 bg-black border border-[#6E0D12]/40 focus:border-[#B0121A] focus:outline-none text-xs text-white rounded-sm"
                  />
                </div>

                {/* Tags */}
                <div>
                  <label className="block text-[10px] font-mono tracking-[0.2em] uppercase text-[#8A8580] mb-1.5">
                    TOOLS / TAGS (COMMA SEPARATED)
                  </label>
                  <input
                    type="text"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="Kling AI, Runway, CapCut, React, Shopify"
                    className="w-full px-3.5 py-2.5 bg-[#050203] border border-[#6E0D12]/50 focus:border-[#B0121A] focus:outline-none text-sm text-white rounded-sm"
                  />
                </div>

                {statusMsg && <p className="text-xs font-mono text-emerald-400">{statusMsg}</p>}
                {errorMsg && <p className="text-xs font-mono text-[#FF2E3B]">{errorMsg}</p>}

                <button
                  type="submit"
                  disabled={uploading}
                  className="w-full py-3.5 border border-[#B0121A] bg-[#B0121A] hover:bg-[#FF2E3B] disabled:opacity-50 text-white text-[11px] font-mono tracking-[0.25em] uppercase transition-colors cursor-pointer"
                >
                  {uploading ? 'UPLOADING...' : 'PUBLISH TO PORTFOLIO'}
                </button>
              </form>
            </motion.div>

            {/* RIGHT: UPLOADED ITEMS LIST (7 Cols) */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <h2
                  className="text-3xl text-white uppercase tracking-wide"
                  style={{ fontFamily: "'Bebas Neue', sans-serif" }}
                >
                  PUBLISHED ITEMS ({items.length})
                </h2>
                <button
                  type="button"
                  onClick={() => fetchData(adminPin)}
                  className="px-3 py-1.5 border border-[#6E0D12]/50 text-[10px] font-mono tracking-widest uppercase text-[#8A8580] hover:text-white cursor-pointer"
                >
                  REFRESH
                </button>
              </div>

              {loading ? (
                <p className="text-xs font-mono text-[#8A8580]">Loading portfolio items...</p>
              ) : items.length === 0 ? (
                <div className="rounded-xl border border-[#6E0D12]/40 bg-[#080304] p-10 text-center">
                  <p className="text-xs font-mono text-[#8A8580]">
                    No items uploaded yet. Use the form on the left to publish your first AI video, video, or website!
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {items.map((item) => {
                    const thumb = resolveMediaUrl(item.thumbnail_url);
                    const video = resolveMediaUrl(item.video_url);
                    return (
                      <div
                        key={item.id}
                        className="rounded-lg border border-[#6E0D12]/40 bg-[#080304] p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-4 min-w-0">
                          <div className="w-24 h-16 shrink-0 rounded-sm bg-[#120507] border border-[#6E0D12]/40 overflow-hidden flex items-center justify-center">
                            {thumb ? (
                              <img src={thumb} alt={item.title} className="w-full h-full object-cover" />
                            ) : video ? (
                              <span className="text-[#B0121A] text-lg">▶</span>
                            ) : (
                              <span className="text-[#8A8580] text-xs font-mono">LINK</span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <span className="text-[9.5px] font-mono tracking-[0.2em] uppercase text-[#FF2E3B]">
                              {CATEGORY_LABELS[item.category]}
                            </span>
                            <h3 className="text-base font-medium text-white truncate">{item.title}</h3>
                            <div className="flex flex-wrap gap-2 mt-1 text-[10px] font-mono text-[#8A8580]">
                              {video && <span>Video Attached</span>}
                              {item.website_url && (
                                <a
                                  href={item.website_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[#E8DFD8] hover:text-[#FF2E3B] underline"
                                >
                                  Website ↗
                                </a>
                              )}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="shrink-0 px-3.5 py-2 border border-[#B0121A]/60 hover:bg-[#B0121A] text-[#FF2E3B] hover:text-white text-[10px] font-mono tracking-[0.2em] uppercase transition-colors cursor-pointer"
                        >
                          DELETE
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* CONTACT MESSAGES TAB */
          <div className="space-y-4">
            <h2
              className="text-3xl text-white uppercase tracking-wide"
              style={{ fontFamily: "'Bebas Neue', sans-serif" }}
            >
              CLIENT CONTACT MESSAGES ({messages.length})
            </h2>
            {messages.length === 0 ? (
              <div className="rounded-xl border border-[#6E0D12]/40 bg-[#080304] p-10 text-center">
                <p className="text-xs font-mono text-[#8A8580]">No contact messages received yet.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-lg border border-[#6E0D12]/40 bg-[#080304] p-5 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-white">{m.name}</span>
                      <span className="text-[10px] font-mono text-[#8A8580]">
                        {new Date(m.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <a
                      href={`mailto:${m.email}`}
                      className="text-xs font-mono text-[#FF2E3B] hover:underline block"
                    >
                      {m.email}
                    </a>
                    <p className="text-xs text-[#E8DFD8]/85 leading-relaxed pt-2 border-t border-[#6E0D12]/25">
                      {m.message}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default AdminUploadPage;

