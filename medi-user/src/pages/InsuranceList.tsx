import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  ArrowLeft,
  Shield,
  Search,
  Activity,
  Users,
  HeartPulse,
  ExternalLink,
  RefreshCw,
  AlertCircle,
  Percent,
  ChevronRight,
  X,
  Building2,
  Umbrella,
  CheckCircle2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';

const PRESET_ICON_MAP: Record<string, { Icon: React.ComponentType<{ className?: string }>; bg: string; fg: string }> = {
  '/icons/shield.png': { Icon: Shield, bg: 'from-blue-500/15 to-cyan-500/15', fg: 'text-blue-600' },
  '/icons/heart.png': { Icon: HeartPulse, bg: 'from-rose-500/15 to-pink-500/15', fg: 'text-rose-600' },
  '/icons/hospital.png': { Icon: Building2, bg: 'from-indigo-500/15 to-blue-500/15', fg: 'text-indigo-600' },
  '/icons/activity.png': { Icon: Activity, bg: 'from-emerald-500/15 to-teal-500/15', fg: 'text-emerald-600' },
  '/icons/umbrella.png': { Icon: Umbrella, bg: 'from-violet-500/15 to-purple-500/15', fg: 'text-violet-600' },
};

function resolveInsuranceMediaUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^(https?:\/\/|data:image\/)/i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/uploads/') && /^https?:\/\//i.test(API_BASE_URL)) {
    try {
      return `${new URL(API_BASE_URL).origin}${trimmed}`;
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

export interface InsurancePlan {
  id: string;
  title: string;
  icon?: string | null;
  description: string;
  successRate: number;
  applicationUrl: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

const InsuranceList: React.FC = () => {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [insurances, setInsurances] = useState<InsurancePlan[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<InsurancePlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const markImageFailed = (planId: string, url: string) => {
    const key = `${planId}:${url}`;
    setFailedImages(prev => (prev[key] ? prev : { ...prev, [key]: true }));
  };

  // Horizontal scroll for "Why Health Insurance Matters"
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused || !scrollRef.current) return;
    const interval = setInterval(() => {
      if (scrollRef.current) {
        const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
        if (scrollLeft + clientWidth >= scrollWidth - 1) {
          scrollRef.current.scrollTo({ left: 0, behavior: 'smooth' });
        } else {
          scrollRef.current.scrollBy({ left: 260, behavior: 'smooth' });
        }
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [isPaused]);

  // Fetch Insurances from shared backend API
  const fetchInsurances = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`${API_BASE_URL}/insurance`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setInsurances(json.data);
      } else {
        setError(json.message || 'Failed to fetch insurance options');
      }
    } catch (err) {
      console.error('Error fetching insurances:', err);
      setError('Unable to load insurance offerings. Please check your network and try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInsurances();
  }, []);

  // Filtered plans based on user search
  const filteredInsurance = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return insurances;
    return insurances.filter(item =>
      item.title.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q)
    );
  }, [searchQuery, insurances]);

  const lastClickedPlanRef = useRef<{ id: string; time: number } | null>(null);

  // Notify admin when user opens or touches an insurance plan
  const notifyPlanInteraction = async (item: InsurancePlan) => {
    const token = localStorage.getItem('mediquee_token');
    const now = Date.now();
    const isRapidDuplicate =
      lastClickedPlanRef.current &&
      lastClickedPlanRef.current.id === item.id &&
      now - lastClickedPlanRef.current.time < 3000;

    if (!isRapidDuplicate) {
      lastClickedPlanRef.current = { id: item.id, time: now };
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }
        await fetch(`${API_BASE_URL}/insurance/${item.id}/select`, {
          method: 'POST',
          headers,
        });
      } catch (err) {
        console.error('Failed to notify admin of insurance plan open/touch:', err);
      }
    }
  };

  // Open the insurance plan tile details and notify admin
  const handleOpenPlan = (item: InsurancePlan) => {
    setSelectedPlan(item);
    notifyPlanInteraction(item);
  };

  // Safe external URL handler for Apply button inside details view
  const handleApply = (item: InsurancePlan) => {
    // Notify admin in background if not already notified
    notifyPlanInteraction(item).catch(() => {});

    // Open external insurance application URL safely
    const rawUrl = item.applicationUrl?.trim();
    if (!rawUrl) return;

    let targetUrl = rawUrl;
    if (!/^https?:\/\//i.test(targetUrl)) {
      targetUrl = `https://${targetUrl}`;
    }

    try {
      const parsed = new URL(targetUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        window.open(parsed.href, '_blank', 'noopener,noreferrer');
      }
    } catch (e) {
      console.error('Invalid insurance application URL:', e);
    }
  };

  return (
    <div className="flex flex-col h-full bg-slate-50 relative min-h-screen">
      {/* Header */}
      <div className="bg-gradient-to-r from-[#0055ff] to-[#06b6d4] pt-5 pb-7 px-4 sm:px-6 text-white rounded-b-3xl shrink-0">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center gap-3 mb-5">
            <button
              onClick={() => navigate(-1)}
              className="p-1.5 hover:bg-white/20 rounded-full transition-colors shrink-0"
              aria-label="Go back"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <div className="flex-1">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">Health Insurance</h1>
              <p className="text-xs sm:text-[13px] text-blue-100 mt-1">
                Protect yourself and your family with top health insurance plans and cashless coverage.
              </p>
            </div>
          </div>

          {/* Search Bar */}
          <div className="relative max-w-md md:max-w-2xl mx-auto">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
              <Search className="h-5 w-5 text-slate-400" />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="block w-full pl-12 pr-4 py-3.5 border-0 rounded-2xl bg-white text-slate-900 placeholder-slate-400 focus:ring-2 focus:ring-white/50 shadow-lg text-sm"
              placeholder="Search by insurance title or coverage details..."
            />
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto pb-24 px-4 sm:px-6 pt-6">
        <div className="max-w-7xl mx-auto space-y-8">

          {/* Why Health Insurance Matters (Educational Carousel on mobile, 4-col grid on desktop) */}
          {!searchQuery && (
            <section>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 mb-4">Why Health Insurance Matters</h2>
              <div
                ref={scrollRef}
                onMouseEnter={() => setIsPaused(true)}
                onMouseLeave={() => setIsPaused(false)}
                onTouchStart={() => setIsPaused(true)}
                onTouchEnd={() => setIsPaused(false)}
                className="flex overflow-x-auto lg:grid lg:grid-cols-4 lg:overflow-visible hide-scrollbar gap-3 sm:gap-4 pb-2 -mx-4 px-4 lg:mx-0 lg:px-0 snap-x"
              >
                <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-100 shadow-xs flex flex-col items-center text-center shrink-0 snap-center min-w-[240px] max-w-[260px] lg:min-w-0 lg:max-w-none">
                  <div className="w-12 h-12 rounded-full bg-blue-50 flex items-center justify-center mb-3">
                    <Shield className="w-6 h-6 text-blue-600" />
                  </div>
                  <h3 className="font-bold text-slate-800 text-[13px] sm:text-sm mb-1.5">Financial Protection</h3>
                  <p className="text-[11px] sm:text-xs text-slate-500 leading-relaxed">
                    Reduce the financial burden of unexpected hospitalization and medical treatments.
                  </p>
                </div>
                <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-100 shadow-xs flex flex-col items-center text-center shrink-0 snap-center min-w-[240px] max-w-[260px] lg:min-w-0 lg:max-w-none">
                  <div className="w-12 h-12 rounded-full bg-emerald-50 flex items-center justify-center mb-3">
                    <Activity className="w-6 h-6 text-emerald-600" />
                  </div>
                  <h3 className="font-bold text-slate-800 text-[13px] sm:text-sm mb-1.5">Cashless Treatment</h3>
                  <p className="text-[11px] sm:text-xs text-slate-500 leading-relaxed">
                    Access cashless hospitalization at eligible network hospitals across India.
                  </p>
                </div>
                <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-100 shadow-xs flex flex-col items-center text-center shrink-0 snap-center min-w-[240px] max-w-[260px] lg:min-w-0 lg:max-w-none">
                  <div className="w-12 h-12 rounded-full bg-purple-50 flex items-center justify-center mb-3">
                    <Users className="w-6 h-6 text-purple-600" />
                  </div>
                  <h3 className="font-bold text-slate-800 text-[13px] sm:text-sm mb-1.5">Family Protection</h3>
                  <p className="text-[11px] sm:text-xs text-slate-500 leading-relaxed">
                    Comprehensive family floater policies to safeguard your parents, spouse, and children.
                  </p>
                </div>
                <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-100 shadow-xs flex flex-col items-center text-center shrink-0 snap-center min-w-[240px] max-w-[260px] lg:min-w-0 lg:max-w-none">
                  <div className="w-12 h-12 rounded-full bg-rose-50 flex items-center justify-center mb-3">
                    <HeartPulse className="w-6 h-6 text-rose-600" />
                  </div>
                  <h3 className="font-bold text-slate-800 text-[13px] sm:text-sm mb-1.5">Better Healthcare Access</h3>
                  <p className="text-[11px] sm:text-xs text-slate-500 leading-relaxed">
                    Get pre and post-hospitalization care, day-care procedures, and annual health checkups.
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* Explore Health Insurance Section */}
          <section>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                {searchQuery ? 'Search Results' : 'Explore Health Insurance Plans'}
              </h2>
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="text-[11px] font-bold text-blue-600 hover:text-blue-700"
                >
                  Clear Search
                </button>
              )}
            </div>

            {/* Loading State */}
            {loading && (
              <div className="bg-white rounded-2xl border border-slate-100 p-12 text-center shadow-xs">
                <RefreshCw className="w-8 h-8 text-blue-600 animate-spin mx-auto mb-3" />
                <h3 className="text-[14px] font-bold text-slate-800">Loading insurance options...</h3>
                <p className="text-[12px] text-slate-500 mt-1">Connecting to authoritative insurance records</p>
              </div>
            )}

            {/* Error State with Retry */}
            {!loading && error && (
              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-center shadow-xs">
                <AlertCircle className="w-10 h-10 text-rose-500 mx-auto mb-2.5" />
                <h3 className="text-[15px] font-bold text-rose-900 mb-1">Failed to load insurance plans</h3>
                <p className="text-[12px] text-rose-700 max-w-sm mx-auto mb-4">{error}</p>
                <button
                  onClick={fetchInsurances}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-xs inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {/* Empty State */}
            {!loading && !error && filteredInsurance.length === 0 && (
              <div className="bg-white rounded-2xl border border-slate-100 p-10 text-center shadow-xs">
                <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
                  <Shield className="w-7 h-7" />
                </div>
                <h3 className="text-[15px] font-bold text-slate-800 mb-1">
                  {searchQuery ? 'No matching insurance plans found' : 'No insurance plans available'}
                </h3>
                <p className="text-[12px] text-slate-500 max-w-xs mx-auto">
                  {searchQuery
                    ? `No plans matching "${searchQuery}". Please try another search term.`
                    : 'Check back soon. MediQuee is actively partnering with leading insurance providers.'}
                </p>
              </div>
            )}

            {/* Insurance Cards Grid (Redesigned responsive tiles without Apply button) */}
            {!loading && !error && filteredInsurance.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
                {filteredInsurance.map((item) => {
                  const preset = item.icon ? PRESET_ICON_MAP[item.icon.trim()] : undefined;
                  const resolvedImageUrl = preset ? null : resolveInsuranceMediaUrl(item.icon);
                  const imageFailed = resolvedImageUrl ? Boolean(failedImages[`${item.id}:${resolvedImageUrl}`]) : true;
                  const showUploadedPhoto = Boolean(resolvedImageUrl && !imageFailed);
                  const FallbackIcon = preset?.Icon || Shield;

                  return (
                    <div
                      key={item.id}
                      onClick={() => handleOpenPlan(item)}
                      role="button"
                      tabIndex={0}
                      aria-label={`View details for ${item.title}`}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleOpenPlan(item);
                        }
                      }}
                      className="bg-white rounded-3xl border border-slate-200/80 shadow-sm hover:shadow-xl hover:shadow-blue-900/5 hover:border-blue-300 hover:-translate-y-0.5 transition-all duration-200 cursor-pointer group active:scale-[0.99] overflow-hidden flex flex-col justify-between"
                    >
                      <div>
                        {/* Featured Photo / Brand Showcase Header */}
                        <div className="relative h-40 sm:h-44 w-full bg-gradient-to-br from-slate-50 via-blue-50/70 to-cyan-50/80 border-b border-slate-100 p-4 flex items-center justify-center overflow-hidden">
                          {/* Top Badges Overlay */}
                          <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-10 pointer-events-none">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/90 backdrop-blur-xs text-slate-700 border border-slate-200/80 text-[11px] font-semibold shadow-2xs">
                              <Shield className="w-3 h-3 text-blue-600 shrink-0" />
                              <span>Health Cover</span>
                            </span>
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50/95 backdrop-blur-xs text-emerald-700 border border-emerald-200/80 text-xs font-bold shadow-2xs">
                              <Percent className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span>Success Rate: {item.successRate}%</span>
                            </span>
                          </div>

                          {showUploadedPhoto && resolvedImageUrl ? (
                            <div className="w-full h-full mt-5 rounded-2xl bg-white/95 border border-white/90 shadow-xs flex items-center justify-center p-3 overflow-hidden">
                              <img
                                src={resolvedImageUrl}
                                alt={item.title}
                                className="max-h-full max-w-full w-auto h-auto object-contain rounded-xl transition-transform duration-300 group-hover:scale-105"
                                onError={() => markImageFailed(item.id, resolvedImageUrl)}
                              />
                            </div>
                          ) : (
                            <div className={`mt-5 w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br ${preset?.bg || 'from-blue-500/15 to-cyan-500/15'} border border-white shadow-sm flex items-center justify-center`}>
                              <FallbackIcon className={`w-8 h-8 sm:w-10 sm:h-10 ${preset?.fg || 'text-blue-600'}`} />
                            </div>
                          )}
                        </div>

                        {/* Plan Content */}
                        <div className="p-5 sm:p-6 pb-0">
                          <h3 className="font-extrabold text-slate-900 text-xl sm:text-[22px] leading-snug tracking-tight group-hover:text-blue-600 transition-colors line-clamp-2">
                            {item.title}
                          </h3>

                          <p className="mt-2.5 text-[13px] sm:text-sm text-slate-600 leading-relaxed line-clamp-3">
                            {item.description}
                          </p>

                          <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-600">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100/80 text-slate-700">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              Cashless Hospitals
                            </span>
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100/80 text-slate-700">
                              <Activity className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              Pre &amp; Post Care
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* View Details CTA Footer (Tile shown WITHOUT Apply button) */}
                      <div className="p-5 sm:p-6 pt-4">
                        <div className="w-full px-4 py-3 rounded-2xl bg-blue-50/80 group-hover:bg-blue-600 text-blue-700 group-hover:text-white font-bold text-xs sm:text-[13px] flex items-center justify-between transition-colors">
                          <span>View Plan Details & Benefits</span>
                          <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform shrink-0" />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

        </div>
      </div>

      {/* Plan Details Modal: Displays full details and Apply button when user opens/touches the tile */}
      {selectedPlan && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-labelledby="plan-details-title"
        >
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-100 flex flex-col animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="sticky top-0 bg-white border-b border-slate-100 px-5 py-4 flex items-center justify-between rounded-t-3xl z-10">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-blue-600" />
                <span className="font-bold text-slate-900 text-sm">Insurance Plan Details</span>
              </div>
              <button
                onClick={() => setSelectedPlan(null)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors"
                aria-label="Close details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 sm:p-6 space-y-5">
              {/* Title & Icon */}
              {(() => {
                const modalPreset = selectedPlan.icon ? PRESET_ICON_MAP[selectedPlan.icon.trim()] : undefined;
                const modalImageUrl = modalPreset ? null : resolveInsuranceMediaUrl(selectedPlan.icon);
                const modalImageFailed = modalImageUrl
                  ? Boolean(failedImages[`${selectedPlan.id}:${modalImageUrl}`])
                  : true;
                const ModalFallbackIcon = modalPreset?.Icon || Shield;

                return (
                  <div className="flex items-start gap-4">
                    {modalImageUrl && !modalImageFailed ? (
                      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-center p-2 shrink-0 shadow-xs overflow-hidden">
                        <img
                          src={modalImageUrl}
                          alt={selectedPlan.title}
                          className="max-h-full max-w-full object-contain rounded-xl"
                          onError={() => markImageFailed(selectedPlan.id, modalImageUrl)}
                        />
                      </div>
                    ) : (
                      <div className={`w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-gradient-to-br ${modalPreset?.bg || 'from-blue-500/15 to-cyan-500/15'} border border-blue-100 flex items-center justify-center shrink-0 shadow-xs`}>
                        <ModalFallbackIcon className={`w-9 h-9 ${modalPreset?.fg || 'text-blue-600'}`} />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <h2 id="plan-details-title" className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-snug">
                        {selectedPlan.title}
                      </h2>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100 text-xs font-bold">
                          <Percent className="w-3.5 h-3.5 text-emerald-600" />
                          Success Rate: {selectedPlan.successRate}%
                        </span>
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-100 text-xs font-bold">
                          Cashless Available
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Policy Description */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">Coverage Overview</h4>
                <p className="text-xs text-slate-600 leading-relaxed font-normal">
                  {selectedPlan.description}
                </p>
              </div>

              {/* Highlights & Benefits */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Key Benefits</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="p-3 bg-white rounded-xl border border-slate-200/80 flex items-center gap-2.5">
                    <Activity className="w-4 h-4 text-blue-600 shrink-0" />
                    <span className="font-medium text-slate-700">Cashless Network Hospitals</span>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-200/80 flex items-center gap-2.5">
                    <Shield className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="font-medium text-slate-700">High Claim Settlement Ratio</span>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-200/80 flex items-center gap-2.5">
                    <Users className="w-4 h-4 text-purple-600 shrink-0" />
                    <span className="font-medium text-slate-700">Family Floater Coverage</span>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-200/80 flex items-center gap-2.5">
                    <HeartPulse className="w-4 h-4 text-rose-600 shrink-0" />
                    <span className="font-medium text-slate-700">Pre & Post Hospitalization</span>
                  </div>
                </div>
              </div>

              {/* Action Buttons: Apply Button & Back Button */}
              <div className="pt-3 space-y-2.5 border-t border-slate-100">
                <button
                  onClick={() => handleApply(selectedPlan)}
                  className="w-full py-3.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-98 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-blue-500/25 transition-all"
                  aria-label={`Apply for ${selectedPlan.title}`}
                >
                  <span>Apply for {selectedPlan.title}</span>
                  <ExternalLink className="w-4 h-4 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPlan(null)}
                  className="w-full py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-98 text-slate-700 font-bold text-xs transition-all"
                >
                  Back to Insurance Plans
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default InsuranceList;
