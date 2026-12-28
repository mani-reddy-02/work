import { Search, Filter, Calendar, ArrowLeft, Play, FileText, Plus, User, ChevronRight, X, Check, CheckCircle2, RotateCcw, SlidersHorizontal } from "lucide-react"
import { useState, useEffect, useCallback, useRef } from "react"
import { useAuth } from "@/context/AuthContext"
import { motion, AnimatePresence } from "framer-motion"
import { AppointmentDetailModal } from "../components/appointments/AppointmentDetailModal"
import { WalkInModal } from "../components/appointments/WalkInModal"
import { Skeleton } from "../components/ui/Skeleton"
import { EmptyState } from "../components/ui/EmptyState"
import { cn } from "@/lib/utils"
import { useNavigate, useLocation, Navigate } from "react-router-dom"
import { adminApi } from "@/services/adminApi"
import { nurseApi } from "@/services/nurseApi"
import { labApi } from "@/services/labApi"
import { AssignNurseModal } from "../components/appointments/AssignNurseModal"
import { useTranslation } from "react-i18next"
import { useToast } from "@/context/ToastContext"
import {
  collectAtHospitalPayment,
  getHospitalPaymentInfo,
  type PaymentCollectionServiceType,
} from "@/services/paymentCollectionApi"

export function Appointments() {
  const { role } = useAuth();
  const { toast } = useToast();
  const isNonAdminRole =
    role === 'doctor' || role === 'receptionist' || role === 'nurse' || role === 'lab';

  const { t } = useTranslation();
  const location = useLocation();
  const locationState = location.state as { date?: string; status?: string; filter?: string } | undefined;

  const [selectedAppointment, setSelectedAppointment] = useState<any>(null);
  const [selectedFilter, setSelectedFilter] = useState(() => locationState?.filter || 'all');
  const [selectedDate, setSelectedDate] = useState(() => locationState?.date || 'upcoming');
  const [selectedStatus, setSelectedStatus] = useState<string>(() => locationState?.status || 'ALL');
  const [selectedDoctor, setSelectedDoctor] = useState<string>('ALL');
  const [sortOrder, setSortOrder] = useState<'earliest' | 'latest'>('earliest');
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);

  const dateInputRef = useRef<HTMLInputElement>(null);

  const navigate = useNavigate();

  const filterTypes = [
    { id: 'all', label: 'All' },
    { id: 'ops', label: 'OPs' },
    { id: 'video', label: 'Video Consultation' },
    { id: 'lab', label: 'Lab' },
    { id: 'home_sample', label: 'Home Sample Collection' },
    { id: 'home_nursing', label: 'Home Nursing' },
  ];

  const formatDateIST = (dateInput: Date | string) => {
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  };

  // Dynamic 14-day date strip starting from today in IST
  const today = new Date();
  const todayIso = formatDateIST(today);
  const dates = Array.from({ length: 14 }).map((_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    const iso = formatDateIST(d);
    const dayStr = i === 0 ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Kolkata' });
    const dateStr = d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
    return { iso, date: dateStr, day: dayStr };
  });

  // Appointment records
  type Appointment = {
    id: string; mqId: string; patientName: string; patientPhone?: string; time: string; period: string;
    date: string; type: string; doctor: string; status: string; avatar: string;
    isNursing?: boolean; nurseId?: string | null; nurseName?: string | null;
    bookingNumber?: string; serviceName?: string; address?: string;
    fee?: number; paymentStatus?: string; paymentMethod?: string | null; payoutEligible?: boolean;
    category: 'ops' | 'video' | 'lab' | 'home_sample' | 'home_nursing';
  };
  const [appointmentsList, setAppointmentsList] = useState<Appointment[]>([]);
  const [isWalkInModalOpen, setIsWalkInModalOpen] = useState(false);
  const [nurseAssignModalBooking, setNurseAssignModalBooking] = useState<any>(null);

  const fetchBookings = useCallback(async (targetDate: string, silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const filters: any = {};
      if (targetDate === 'upcoming') {
        filters.range = 'upcoming';
      } else if (targetDate === 'all') {
        filters.range = 'all';
      } else {
        filters.date = targetDate;
      }

      const [data, nursingData, labRes] = await Promise.all([
        adminApi.getBookings(filters).catch(() => []),
        nurseApi.getHospitalBookings({ date: targetDate }).catch(() => []),
        labApi.getLabBookings().catch(() => ({ data: [] })),
      ]);

      const mappedOps: Appointment[] = (data || []).map((b: any) => {
        const timeStr = b.timeSlot || b.slotTime || new Date(b.appointmentDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const parts = timeStr.trim().split(' ');
        const isVideo = (b.opType || '').toLowerCase().includes('video');
        return {
          id: b.id,
          mqId: `OP-${b.id.substring(0, 6).toUpperCase()}`,
          patientName: b.patientName || 'Patient',
          patientPhone: b.patientPhone,
          time: parts[0] || '10:00',
          period: parts[1] || 'AM',
          date: formatDateIST(b.appointmentDate) || (b.appointmentDate || '').split('T')[0],
          type: b.opType || b.condition?.name || 'Walk-In',
          doctor: b.doctor?.name || 'Assigned Doctor',
          status: b.status || 'WAITING',
          avatar: b.doctor?.avatar || '',
          isNursing: false,
          fee: b.fee,
          paymentStatus: b.paymentStatus,
          paymentMethod: b.paymentMethod,
          payoutEligible: b.payoutEligible,
          category: isVideo ? 'video' : 'ops',
        };
      });

      const mappedNursing: Appointment[] = (nursingData || []).map((b: any) => {
        const timeParts = (b.timeSlot || '08:00 AM').trim().split(' ');
        return {
          id: b.id,
          mqId: b.mqId || `HN-${b.bookingNumber?.slice(-4) || b.id.substring(0, 6)}`,
          patientName: b.patientName || 'Patient',
          patientPhone: b.patientPhone,
          time: timeParts[0] || '08:00',
          period: timeParts[1] || 'AM',
          date: b.serviceDate ? b.serviceDate.split('T')[0] : '',
          type: `Home Nursing · ${b.serviceName || 'Care'}`,
          doctor: b.nurse?.name ? `Nurse: ${b.nurse.name}` : 'Unassigned Nurse',
          status: b.status || 'CONFIRMED',
          avatar: b.nurse?.avatar || '',
          isNursing: true,
          nurseId: b.nurseId,
          nurseName: b.nurse?.name,
          bookingNumber: b.bookingNumber,
          serviceName: b.serviceName,
          address: b.address,
          fee: b.totalAmount,
          paymentStatus: b.paymentStatus,
          paymentMethod: b.paymentMethod,
          payoutEligible: b.payoutEligible,
          category: 'home_nursing',
        };
      });

      const mappedLab: Appointment[] = (labRes?.data || []).map((b: any) => {
        const isHome = b.bookingType === 'HOME_COLLECTION';
        const testName = b.items?.[0]?.labTest?.platformTest?.name || (isHome ? 'Home Sample Collection' : 'Diagnostic Lab Test');
        const dateStr = formatDateIST(b.collectionDate || b.createdAt);
        const timeSlot = b.collectionTimeSlot || '10:00 AM';
        const timeParts = timeSlot.trim().split(' ');

        let normalizedStatus = 'WAITING';
        if (b.status === 'COMPLETED') {
          normalizedStatus = 'COMPLETED';
        } else if (b.status === 'REPORT_READY') {
          normalizedStatus = isHome ? 'REPORT_READY' : 'COMPLETED';
        } else if (b.status === 'SAMPLE_COLLECTED' || b.status === 'IN_LAB_PROCESSING' || b.status === 'ASSIGNED') {
          normalizedStatus = 'IN_CONSULTATION';
        } else if (b.status === 'CANCELLED') {
          normalizedStatus = 'CANCELLED';
        }

        return {
          id: b.id,
          mqId: `LB-${b.id.substring(0, 6).toUpperCase()}`,
          patientName: b.patient?.name || 'Patient',
          patientPhone: b.patient?.phone,
          time: timeParts[0] || '10:00',
          period: timeParts[1] || 'AM',
          date: dateStr,
          type: isHome ? `Home Sample · ${testName}` : `Lab · ${testName}`,
          doctor: testName,
          status: normalizedStatus,
          avatar: '',
          isNursing: false,
          fee: b.totalAmount,
          paymentStatus: b.paymentStatus,
          paymentMethod: b.paymentMethod,
          payoutEligible: b.payoutEligible,
          category: isHome ? ('home_sample' as const) : ('lab' as const),
          address: b.collectionAddress || undefined,
        };
      }).filter((b: Appointment) => {
        if (targetDate === 'upcoming') {
          return b.date >= todayIso && b.status !== 'CANCELLED';
        }
        if (targetDate === 'all') return true;
        return b.date === targetDate;
      });

      setAppointmentsList([...mappedOps, ...mappedNursing, ...mappedLab]);
    } catch (err) {
      console.error('Failed to fetch bookings:', err);
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [todayIso]);

  useEffect(() => {
    if (location.state) {
      const state = location.state as { date?: string; status?: string; filter?: string };
      if (state.date) setSelectedDate(state.date);
      if (state.filter) setSelectedFilter(state.filter);
      if (state.status) setSelectedStatus(state.status);
    }
  }, [location.state]);

  const lastFetchRef = useRef<number>(0);

  useEffect(() => {
    if (isNonAdminRole) return;
    fetchBookings(selectedDate);
    lastFetchRef.current = Date.now();

    // 12-second live polling for gentle real-time synchronization
    const timer = setInterval(() => {
      fetchBookings(selectedDate, true);
      lastFetchRef.current = Date.now();
    }, 12000);

    const handleThrottledSync = () => {
      // Avoid rapid-fire re-fetching on quick tab switching if fetched within last 8 seconds
      if (Date.now() - lastFetchRef.current > 8000) {
        fetchBookings(selectedDate, true);
        lastFetchRef.current = Date.now();
      }
    };

    const handleFocus = () => handleThrottledSync();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        handleThrottledSync();
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [selectedDate, fetchBookings, isNonAdminRole]);

  // Non-admin roles should be routed to their dedicated appointment/consultation workspaces
  if (role === 'doctor') {
    return <Navigate to="/doctor/ops" replace />;
  }
  if (role === 'receptionist') {
    return <Navigate to="/receptionist/appointments" replace />;
  }
  if (role === 'nurse') {
    return <Navigate to="/nurse/visits" replace />;
  }
  if (role === 'lab') {
    return <Navigate to="/lab/orders" replace />;
  }

  const uniqueDoctors = Array.from(new Set(appointmentsList.map(a => a.doctor).filter(Boolean)));

  const activeFiltersCount = 
    (selectedFilter !== 'all' ? 1 : 0) +
    (selectedStatus !== 'ALL' ? 1 : 0) +
    (selectedDoctor !== 'ALL' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  // Status mapping helpers
  const isWaitingStatus = (status: string) => 
    status === 'WAITING' || status === 'PENDING' || status === 'CONFIRMED' || status === 'REQUESTED';

  const isInConsultStatus = (status: string) =>
    status === 'IN_CONSULTATION' || status === 'IN_PROGRESS' || status === 'ASSIGNED' || status === 'SAMPLE_COLLECTED' || status === 'IN_LAB_PROCESSING';

  const isCompletedStatus = (status: string) =>
    status === 'COMPLETED' || status === 'REPORT_READY';

  const isCancelledStatus = (status: string) =>
    status === 'CANCELLED';

  // Base list filtered strictly by Active Service Category + Doctor + Search query (for the active date)
  const baseFilteredAppointments = appointmentsList.filter(apt => {
    const matchesSearch =
      apt.patientName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      apt.mqId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (apt.patientPhone && apt.patientPhone.includes(searchQuery));
    
    if (!matchesSearch) return false;

    // Filter by doctor
    if (selectedDoctor !== 'ALL') {
      if (apt.doctor !== selectedDoctor) return false;
    }

    // Filter by service category
    if (selectedFilter !== 'all') {
      if (apt.category) {
        if (apt.category !== selectedFilter) return false;
      } else {
        if (selectedFilter === 'video' && !apt.type.toLowerCase().includes('video')) return false;
        if (selectedFilter === 'lab' && !apt.type.toLowerCase().includes('lab')) return false;
        if (selectedFilter === 'home_sample' && !apt.type.toLowerCase().includes('sample')) return false;
        if (selectedFilter === 'home_nursing' && (!apt.isNursing && !apt.type.toLowerCase().includes('nurs'))) return false;
        if (selectedFilter === 'ops' && (apt.isNursing || apt.type.toLowerCase().includes('video') || apt.type.toLowerCase().includes('lab') || apt.type.toLowerCase().includes('sample') || apt.type.toLowerCase().includes('nurs'))) return false;
      }
    }

    return true;
  });

  // Dynamic summary counters strictly synchronized with active category and active date
  const summaryCounts = {
    total: baseFilteredAppointments.length,
    waiting: baseFilteredAppointments.filter(a => isWaitingStatus(a.status)).length,
    inConsult: baseFilteredAppointments.filter(a => isInConsultStatus(a.status)).length,
    completed: baseFilteredAppointments.filter(a => isCompletedStatus(a.status)).length,
  };

  // Final list further filtered by status sub-filter if selected
  const filteredAppointments = baseFilteredAppointments
    .filter(apt => {
      if (selectedStatus === 'WAITING') return isWaitingStatus(apt.status);
      if (selectedStatus === 'IN_CONSULTATION') return isInConsultStatus(apt.status);
      if (selectedStatus === 'COMPLETED') return isCompletedStatus(apt.status);
      if (selectedStatus === 'CANCELLED') return isCancelledStatus(apt.status);
      return true; // 'ALL'
    })
    .sort((a, b) => {
      if (sortOrder === 'latest') {
        return (b.time || '').localeCompare(a.time || '');
      }
      return (a.time || '').localeCompare(b.time || '');
    });

  const getCategoryLabel = (filterId: string) => {
    switch (filterId) {
      case 'ops': return 'OP Consultations';
      case 'video': return 'Video Consultations';
      case 'lab': return 'Lab Orders';
      case 'home_sample': return 'Home Sample Collections';
      case 'home_nursing': return 'Home Nursing Visits';
      default: return 'Appointments & Consultations';
    }
  };

  const getSectionHeading = () => {
    const serviceText = getCategoryLabel(selectedFilter);
    if (selectedDate === 'upcoming') {
      return `Upcoming ${serviceText}`;
    }
    if (selectedDate === 'all') {
      return `All ${serviceText}`;
    }
    if (selectedDate === todayIso) {
      return `Today's ${serviceText}`;
    }
    const dateObj = dates.find(d => d.iso === selectedDate);
    const formattedDate = dateObj ? dateObj.date : selectedDate;
    return `${serviceText} on ${formattedDate}`;
  };

  const updateStatus = async (id: string, newStatus: string) => {
    try {
      const apt = appointmentsList.find(a => a.id === id);
      if (apt?.isNursing) {
        if (newStatus === 'IN_PROGRESS' || newStatus === 'COMPLETED' || newStatus === 'ASSIGNED') {
          await nurseApi.updateVisitStatus(id, newStatus as any);
        }
      } else if (apt?.category === 'home_sample') {
        if (newStatus === 'COMPLETED' || newStatus === 'REPORT_READY') {
          toast("Home sample collections can only be marked completed by the patient after reviewing their report", "error");
          setActiveDropdown(null);
          return;
        }
        let labStatus = newStatus;
        if (newStatus === 'IN_CONSULTATION') labStatus = 'SAMPLE_COLLECTED';
        await labApi.updateLabBookingStatus(id, { status: labStatus }).catch(() => {});
      } else if (apt?.category === 'lab') {
        let labStatus = newStatus;
        if (newStatus === 'COMPLETED') labStatus = 'REPORT_READY';
        if (newStatus === 'IN_CONSULTATION') labStatus = 'SAMPLE_COLLECTED';
        await labApi.updateLabBookingStatus(id, { status: labStatus }).catch(() => {});
      } else {
        await adminApi.updateBookingStatus(id, newStatus);
      }
      fetchBookings(selectedDate, true); // Refresh the list
    } catch (err) {
      console.error(err);
    }
    setActiveDropdown(null);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'CONFIRMED': return 'bg-emerald-50 text-emerald-600';
      case 'PENDING':
      case 'REQUESTED': return 'bg-[#EBF5FF] text-[#1B5DF1]';
      case 'IN_CONSULTATION':
      case 'IN_PROGRESS':
      case 'ASSIGNED': return 'bg-blue-50 text-blue-600';
      case 'REPORT_READY': return 'bg-amber-100 text-amber-800 border border-amber-300';
      case 'COMPLETED': return 'bg-[#0A1A3D] text-white';
      case 'CANCELLED': return 'bg-red-50 text-red-500';
      case 'WAITING': return 'bg-amber-50 text-amber-500';
      default: return 'bg-gray-100 text-gray-600';
    }
  };

  return (
    <div className="flex flex-col bg-background min-h-full pb-8 transition-colors" onClick={() => setActiveDropdown(null)}>
      
      {/* Header Section (Not sticky so appointments get full viewport space on scroll) */}
      <div className="bg-surface pt-5 pb-3 px-4 flex flex-col gap-4 border-b border-border shadow-sm">
        
        {/* Header Block */}
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)} className="p-2 -ml-2 text-foreground hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex-1">
            <h1 className="text-[22px] font-black text-foreground tracking-tight">{t('appointments')}</h1>
          </div>
          <button 
            onClick={() => setIsWalkInModalOpen(true)}
            className="flex items-center gap-1.5 bg-[#1B5DF1] hover:bg-blue-700 text-white px-3 py-2 rounded-xl text-sm font-bold shadow-sm transition-colors active:scale-95"
          >
            <Plus className="w-4 h-4" />
            {t('walk_in_registration', 'Walk-In')}
          </button>
        </div>

        {/* Search Bar & Filter Button */}
        <div className="flex flex-col gap-4">
          <div className="relative group flex items-center">
            <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none text-muted/70 group-focus-within:text-[#1B5DF1] transition-colors">
              <Search className="w-4 h-4" />
            </div>
            <input 
              type="text" 
              placeholder={t('search_placeholder', 'Search by name, ID, or phone...')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-11 pr-24 py-3.5 bg-surface border border-border rounded-[16px] outline-none focus:border-primary focus:ring-4 focus:ring-primary/10 transition-all text-[15px] font-medium text-foreground placeholder:text-muted shadow-sm"
            />
            <button 
              type="button"
              onClick={() => setIsFilterModalOpen(prev => !prev)}
              title={t('filter', 'Filters')}
              className={cn(
                "absolute right-2.5 px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition-all text-xs font-bold active:scale-95",
                activeFiltersCount > 0 
                  ? "bg-[#1B5DF1] text-white shadow-sm" 
                  : "bg-gray-50 hover:bg-blue-50 text-[#1B5DF1] border border-border/80"
              )}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>{t('filter', 'Filters')}</span>
              {activeFiltersCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-surface text-[#1B5DF1] text-[10px] flex items-center justify-center font-black">
                  {activeFiltersCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
          {filterTypes.map((type) => {
            const isActive = selectedFilter === type.id;
            return (
              <button 
                key={type.id}
                onClick={() => setSelectedFilter(type.id)}
                className={cn(
                  "px-5 py-2 rounded-full flex-shrink-0 transition-all active:scale-95 font-bold text-[13px]",
                  isActive ? "bg-primary text-white shadow-md shadow-primary/20" : "bg-surface text-muted border border-border"
                )}
              >
                {type.label}
              </button>
            )
          })}
        </div>

        {/* Date Strip & Interactive Calendar Picker */}
        <div className="flex items-center gap-2.5 mt-0.5">
          {/* Calendar Picker Trigger */}
          <div className="relative flex items-center">
            <input 
              type="date" 
              ref={dateInputRef}
              value={selectedDate !== 'upcoming' && selectedDate !== 'all' ? selectedDate : ''}
              onChange={(e) => {
                if (e.target.value) {
                  setSelectedDate(e.target.value);
                }
              }}
              className="absolute inset-0 opacity-0 pointer-events-none w-full h-full"
              aria-label="Pick date from calendar"
            />
            <button 
              onClick={() => {
                if (dateInputRef.current) {
                  if ('showPicker' in HTMLInputElement.prototype && typeof (dateInputRef.current as any).showPicker === 'function') {
                    (dateInputRef.current as any).showPicker();
                  } else {
                    dateInputRef.current.focus();
                    dateInputRef.current.click();
                  }
                }
              }}
              title="Select custom date from calendar"
              className={cn(
                "flex items-center justify-center w-[52px] h-[52px] rounded-[16px] flex-shrink-0 active:scale-95 transition-all shadow-[0_2px_8px_rgba(0,0,0,0.02)] border",
                selectedDate !== 'upcoming' && selectedDate !== 'all' && !dates.some(d => d.iso === selectedDate)
                  ? "bg-[#1B5DF1] text-white border-[#1B5DF1] shadow-md shadow-[#1B5DF1]/20"
                  : "bg-surface border-border text-[#0A1A3D] hover:bg-gray-50 hover:border-gray-300"
              )}
            >
              <Calendar className={cn("w-5 h-5", selectedDate !== 'upcoming' && selectedDate !== 'all' && !dates.some(d => d.iso === selectedDate) ? "text-white" : "text-primary")} />
            </button>
          </div>

          <div className="flex gap-2.5 overflow-x-auto scrollbar-hide py-1 flex-1">
            <button 
              onClick={() => setSelectedDate('upcoming')}
              className={cn(
                "flex flex-col items-center justify-center min-w-[76px] h-[52px] rounded-[16px] flex-shrink-0 transition-all active:scale-95 px-3 border",
                selectedDate === 'upcoming' 
                  ? "bg-[#1B5DF1] text-white shadow-lg shadow-[#1B5DF1]/30 border-[#1B5DF1]" 
                  : "bg-surface border-border text-[#0A1A3D] hover:bg-gray-50"
              )}
            >
              <span className={cn("text-[13px] font-bold leading-tight", selectedDate === 'upcoming' ? "text-white" : "text-[#0A1A3D]")}>Upcoming</span>
              <span className={cn("text-[10px] font-semibold leading-tight", selectedDate === 'upcoming' ? "text-[#EBF5FF]" : "text-muted/70")}>All Dates</span>
            </button>

            <button 
              onClick={() => setSelectedDate('all')}
              className={cn(
                "flex flex-col items-center justify-center min-w-[66px] h-[52px] rounded-[16px] flex-shrink-0 transition-all active:scale-95 px-3 border",
                selectedDate === 'all' 
                  ? "bg-[#1B5DF1] text-white shadow-lg shadow-[#1B5DF1]/30 border-[#1B5DF1]" 
                  : "bg-surface border-border text-[#0A1A3D] hover:bg-gray-50"
              )}
            >
              <span className={cn("text-[13px] font-bold leading-tight", selectedDate === 'all' ? "text-white" : "text-[#0A1A3D]")}>All</span>
              <span className={cn("text-[10px] font-semibold leading-tight", selectedDate === 'all' ? "text-[#EBF5FF]" : "text-muted/70")}>History</span>
            </button>

            {/* Custom picked date pill if not in standard 14 dates */}
            {selectedDate !== 'upcoming' && selectedDate !== 'all' && !dates.some(d => d.iso === selectedDate) && (
              <button 
                onClick={() => setSelectedDate(selectedDate)}
                className="flex flex-col items-center justify-center min-w-[76px] h-[52px] rounded-[16px] flex-shrink-0 transition-all active:scale-95 px-3 border bg-[#1B5DF1] text-white shadow-lg shadow-[#1B5DF1]/30 border-[#1B5DF1]"
              >
                <span className="text-[12px] font-bold leading-tight truncate max-w-[80px]">
                  {new Date(selectedDate).toLocaleDateString('en-US', { day: 'numeric', month: 'short' })}
                </span>
                <span className="text-[10px] font-semibold text-blue-100 leading-tight">Custom Date</span>
              </button>
            )}

            {dates.map((d) => {
              const isActive = selectedDate === d.iso;
              return (
                <button 
                  key={d.iso}
                  onClick={() => setSelectedDate(d.iso)}
                  className={cn(
                    "flex flex-col items-center justify-center min-w-[56px] h-[52px] rounded-[16px] flex-shrink-0 transition-all active:scale-95 border",
                    isActive 
                      ? "bg-[#1B5DF1] text-white shadow-lg shadow-[#1B5DF1]/30 border-[#1B5DF1]" 
                      : "bg-surface border-border text-muted hover:bg-gray-50"
                  )}
                >
                  <span className={cn("text-[13px] font-bold leading-tight", isActive ? "text-white" : "text-[#0A1A3D]")}>{d.date.split(' ')[0]} {d.date.split(' ')[1]}</span>
                  <span className={cn("text-[11px] font-semibold leading-tight", isActive ? "text-[#EBF5FF]" : "text-muted/70")}>{d.day}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <div className="flex flex-col px-4 pt-5 gap-6">
        
        {/* Summary Block */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-[15px] font-bold text-foreground">
              {getSectionHeading()}
            </h3>
            <span className="text-primary text-[13px] font-bold">
              {filteredAppointments.length} Bookings
            </span>
          </div>

          <div className="bg-surface rounded-[20px] p-2 sm:p-3 flex items-center justify-between border border-border shadow-sm">
            <button 
              onClick={() => setSelectedStatus('ALL')}
              className={cn(
                "flex flex-col items-center flex-1 py-1.5 px-2 rounded-xl transition-all active:scale-95",
                selectedStatus === 'ALL' ? "bg-blue-50/80 ring-1 ring-[#1B5DF1]/30 shadow-sm" : "hover:bg-gray-50"
              )}
              title="Show All Appointments"
            >
              <span className={cn("text-[20px] sm:text-[22px] font-black", selectedStatus === 'ALL' ? "text-[#1B5DF1]" : "text-[#0A1A3D]")}>
                {summaryCounts.total}
              </span>
              <span className="text-[11px] font-bold text-muted">Total</span>
            </button>
            <div className="w-px h-8 bg-gray-100" />
            <button 
              onClick={() => setSelectedStatus('WAITING')}
              className={cn(
                "flex flex-col items-center flex-1 py-1.5 px-2 rounded-xl transition-all active:scale-95",
                selectedStatus === 'WAITING' ? "bg-amber-50/80 ring-1 ring-amber-400/40 shadow-sm" : "hover:bg-gray-50"
              )}
              title="Show Waiting / Pending Appointments"
            >
              <span className={cn("text-[20px] sm:text-[22px] font-black", selectedStatus === 'WAITING' ? "text-amber-600" : "text-[#0A1A3D]")}>
                {summaryCounts.waiting}
              </span>
              <span className="text-[11px] font-bold text-muted">Waiting</span>
            </button>
            <div className="w-px h-8 bg-gray-100" />
            <button 
              onClick={() => setSelectedStatus('IN_CONSULTATION')}
              className={cn(
                "flex flex-col items-center flex-1 py-1.5 px-2 rounded-xl transition-all active:scale-95",
                selectedStatus === 'IN_CONSULTATION' ? "bg-blue-50/80 ring-1 ring-blue-500/40 shadow-sm" : "hover:bg-gray-50"
              )}
              title="Show In Consultation Appointments"
            >
              <span className={cn("text-[20px] sm:text-[22px] font-black", selectedStatus === 'IN_CONSULTATION' ? "text-blue-600" : "text-[#0A1A3D]")}>
                {summaryCounts.inConsult}
              </span>
              <span className="text-[11px] font-bold text-muted">In Consult</span>
            </button>
            <div className="w-px h-8 bg-gray-100" />
            <button 
              onClick={() => setSelectedStatus('COMPLETED')}
              className={cn(
                "flex flex-col items-center flex-1 py-1.5 px-2 rounded-xl transition-all active:scale-95",
                selectedStatus === 'COMPLETED' ? "bg-emerald-50/80 ring-1 ring-emerald-500/40 shadow-sm" : "hover:bg-gray-50"
              )}
              title="Show Completed Appointments"
            >
              <span className={cn("text-[20px] sm:text-[22px] font-black", selectedStatus === 'COMPLETED' ? "text-emerald-600" : "text-[#0A1A3D]")}>
                {summaryCounts.completed}
              </span>
              <span className="text-[11px] font-bold text-muted">Completed</span>
            </button>
          </div>

          {selectedStatus !== 'ALL' && (
            <div className="flex items-center justify-between bg-blue-50/70 border border-blue-100/80 px-3.5 py-1.5 rounded-xl text-xs">
              <span className="font-semibold text-[#1B5DF1]">
                Filtered by status: <span className="uppercase">{selectedStatus === 'WAITING' ? 'Pending / Waiting' : selectedStatus}</span>
              </span>
              <button 
                onClick={() => setSelectedStatus('ALL')}
                className="text-[11px] font-bold text-muted hover:text-primary underline ml-2 cursor-pointer"
              >
                Reset to All
              </button>
            </div>
          )}
        </div>

        {/* Appointment List */}
        <div className="flex flex-col gap-4">
          <h2 className="font-bold text-foreground text-[17px] px-1">Appointment List</h2>

          <div className="flex flex-col relative gap-3">
            <AnimatePresence mode="wait">
              {isLoading && appointmentsList.length === 0 ? (
                <motion.div key="skeletons" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col gap-3">
                  {[1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-32 rounded-2xl bg-surface border border-border" />
                  ))}
                </motion.div>
              ) : filteredAppointments.length > 0 ? (
                <motion.div key="list" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-3">
                  {filteredAppointments.map((apt) => (
                    <div 
                      key={apt.id} 
                      onClick={() => navigate(`/patients/${apt.id}`)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          navigate(`/patients/${apt.id}`);
                        }
                      }}
                      className="flex flex-col bg-surface border border-border hover:border-primary/40 rounded-2xl p-4 shadow-sm hover:shadow-md transition-all cursor-pointer group active:scale-[0.99]"
                      title="Click to view detailed patient profile"
                    >
                      <div className="flex gap-4">
                        {/* Time */}
                        <div className="flex flex-col items-center min-w-[60px] pt-1">
                          <span className="text-[16px] font-black text-foreground leading-none">{apt.time}</span>
                          <span className="text-[11px] font-bold text-muted mt-1">{apt.period}</span>
                          {apt.date && (
                            <span className="text-[10px] font-bold text-primary bg-blue-50 px-1.5 py-0.5 rounded mt-1.5 text-center whitespace-nowrap">
                              {apt.date}
                            </span>
                          )}
                        </div>
                        
                        <div className="flex flex-col flex-1 gap-1 border-l border-border pl-4">
                          {/* Info & Status */}
                          <div className="flex justify-between items-start">
                            <div className="flex flex-col">
                              <div className="flex items-center gap-2">
                                <span className="text-[16px] font-bold text-foreground group-hover:text-primary transition-colors">
                                  {apt.patientName}
                                </span>
                                <ChevronRight className="w-4 h-4 text-muted/50 group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                <span className={cn(
                                  "text-[10px] font-bold px-2 py-0.5 rounded-md border tracking-tight",
                                  apt.category === 'video' ? "bg-purple-50 text-purple-700 border-purple-200/80 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800" :
                                  apt.category === 'lab' ? "bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800" :
                                  apt.category === 'home_sample' ? "bg-teal-50 text-teal-700 border-teal-200/80 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800" :
                                  apt.category === 'home_nursing' ? "bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800" :
                                  "bg-blue-50 text-blue-700 border-blue-200/80 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800"
                                )}>
                                  {apt.category === 'video' ? 'Video' :
                                   apt.category === 'lab' ? 'Lab Test' :
                                   apt.category === 'home_sample' ? 'Home Sample' :
                                   apt.category === 'home_nursing' ? 'Home Nursing' :
                                   'OP'}
                                </span>
                                <span className="text-[12px] font-medium text-muted">ID: {apt.mqId}</span>
                                <span className="w-1 h-1 rounded-full bg-muted/40"></span>
                                <span className="text-[12px] font-medium text-muted">{apt.doctor}</span>
                                <span className="w-1 h-1 rounded-full bg-muted/40"></span>
                                <span className="text-[12px] font-medium text-muted">{apt.type}</span>
                              </div>
                            </div>
                            
                            <div className="relative" onClick={(e) => e.stopPropagation()}>
                              <button 
                                onClick={(e) => { 
                                   e.stopPropagation(); 
                                  setActiveDropdown(activeDropdown === apt.id ? null : apt.id); 
                                }}
                                className={cn(
                                  "px-3 py-1 text-[9px] font-black uppercase tracking-widest rounded-full shrink-0",
                                  getStatusColor(apt.status)
                                )}
                              >
                                {apt.status === 'REPORT_READY' ? 'REPORT READY' : apt.status}
                              </button>

                              {activeDropdown === apt.id && (
                                <div className="absolute top-full right-0 mt-1 w-44 bg-surface rounded-xl shadow-xl border border-border py-1.5 z-50 overflow-hidden">
                                  {['PENDING', 'WAITING', 'IN_CONSULTATION', ...(apt.category === 'home_sample' ? [] : ['COMPLETED']), 'CANCELLED'].map(status => (
                                    <button
                                      key={status}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        updateStatus(apt.id, status);
                                      }}
                                      className="w-full text-left px-4 py-2.5 text-[11px] font-bold uppercase text-[#0A1A3D] hover:bg-[#EBF5FF] hover:text-[#1B5DF1] transition-colors"
                                    >
                                      {status}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Footer Actions */}
                          <div className="flex items-center justify-between mt-3 pt-3 border-t border-border/50 gap-2 flex-wrap">
                            <div className="flex items-center gap-2 text-muted text-[12px] font-semibold flex-wrap">
                              <div className="flex items-center gap-1.5">
                                <FileText className="w-3.5 h-3.5" />
                                <span>
                                  {apt.category === 'home_nursing' 
                                    ? "Home Nursing Visit" 
                                    : apt.category === 'home_sample'
                                      ? "Home Sample Collection"
                                      : apt.category === 'lab'
                                        ? "Diagnostic Lab Order"
                                        : apt.category === 'video'
                                          ? "Video Consultation"
                                          : "Hospital Consultation"}
                                </span>
                              </div>
                              {(() => {
                                const pInfo = getHospitalPaymentInfo({
                                  paymentMethod: apt.paymentMethod,
                                  paymentStatus: apt.paymentStatus,
                                  amount: apt.fee,
                                  status: apt.status,
                                });
                                return (
                                  <span className={cn("px-2 py-0.5 rounded-md text-[10px] font-bold", pInfo.badgeClass)}>
                                    {pInfo.shortLabel}
                                    {apt.fee ? ` · ₹${Math.round(apt.fee)}` : ''}
                                  </span>
                                );
                              })()}
                            </div>
                            
                            <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                              {(() => {
                                const pInfo = getHospitalPaymentInfo({
                                  paymentMethod: apt.paymentMethod,
                                  paymentStatus: apt.paymentStatus,
                                  amount: apt.fee,
                                  status: apt.status,
                                });
                                if (!pInfo.needsCollection) return null;
                                const serviceTypeMap: Record<Appointment['category'], PaymentCollectionServiceType> = {
                                  ops: 'OP_BOOKING',
                                  video: 'VIDEO_CONSULTATION',
                                  lab: 'LAB_BOOKING',
                                  home_sample: 'HOME_SAMPLE',
                                  home_nursing: 'HOME_NURSING',
                                };
                                return (
                                  <button
                                    onClick={async (e) => {
                                      e.stopPropagation();
                                      if (!window.confirm(`Mark ₹${Math.round(apt.fee || 0)} Pay at Hospital payment as collected?`)) return;
                                      try {
                                        await collectAtHospitalPayment(serviceTypeMap[apt.category], apt.id);
                                        setAppointmentsList(prev =>
                                          prev.map(item =>
                                            item.id === apt.id ? { ...item, paymentStatus: 'PAID' } : item
                                          )
                                        );
                                        toast('Payment marked as collected at hospital', 'success');
                                      } catch (err: any) {
                                        toast(err.message || 'Failed to mark payment collected', 'error');
                                      }
                                    }}
                                    className="flex items-center gap-1 font-bold text-[11px] sm:text-[12px] px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white transition-all shadow-xs active:scale-95 cursor-pointer"
                                    title="Confirm Cash / UPI payment collected at hospital"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Mark Paid
                                  </button>
                                );
                              })()}
                              {apt.isNursing ? (
                                <div className="flex items-center gap-2">
                                  {apt.status !== 'COMPLETED' && apt.status !== 'CANCELLED' && (
                                    <button
                                      onClick={async (e) => {
                                        e.stopPropagation();
                                        await updateStatus(apt.id, 'COMPLETED');
                                      }}
                                      className="flex items-center gap-1.5 font-bold text-[12px] sm:text-[13px] px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 transition-all shadow-sm active:scale-95"
                                      title="Mark this home nursing visit as completed"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      Complete
                                    </button>
                                  )}
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setNurseAssignModalBooking({
                                        id: apt.id,
                                        bookingNumber: apt.bookingNumber || apt.mqId,
                                        patientName: apt.patientName,
                                        patientPhone: apt.patientPhone,
                                        serviceName: apt.serviceName || apt.type,
                                        date: apt.date,
                                        time: `${apt.time} ${apt.period}`,
                                        address: apt.address,
                                        nurseId: apt.nurseId,
                                        nurseName: apt.nurseName,
                                      });
                                    }}
                                    className={cn(
                                      "flex items-center gap-1.5 font-bold text-[12px] sm:text-[13px] px-3.5 py-1.5 rounded-xl transition-all active:scale-95",
                                      apt.nurseId 
                                        ? "text-[#1B5DF1] border border-[#1B5DF1]/20 hover:bg-[#EBF5FF]" 
                                        : "bg-[#1B5DF1] text-white hover:bg-blue-700 shadow-sm"
                                    )}
                                  >
                                    <User className="w-3.5 h-3.5" />
                                    {apt.nurseId ? "Change Nurse" : "Assign Nurse"}
                                  </button>
                                </div>
                              ) : (
                                <button 
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    navigate(`/patients/${apt.id}`);
                                  }}
                                  className="flex items-center gap-1.5 text-[#1B5DF1] font-bold text-[12px] sm:text-[13px] px-3.5 py-1.5 rounded-xl border border-[#1B5DF1]/20 hover:bg-[#EBF5FF] transition-colors active:scale-95"
                                  title="View Detailed Patient Record"
                                >
                                  <User className="w-3.5 h-3.5" />
                                  Patient View
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </motion.div>
              ) : (
                <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="py-12 flex flex-col items-center gap-3">
                  <EmptyState 
                    icon={Search}
                    title="No Patients Found"
                    description={
                      selectedDate === 'upcoming'
                        ? "No upcoming bookings match the current filter. Completed visits from past dates are in All History."
                        : "Try adjusting your filters or search query."
                    }
                  />
                  {selectedDate === 'upcoming' && (
                    <button
                      onClick={() => setSelectedDate('all')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#1B5DF1] border border-blue-200 text-xs font-bold transition-colors active:scale-95 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Show All Dates (History)</span>
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Filter Popover Modal */}
      <AnimatePresence>
        {isFilterModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-surface rounded-3xl p-6 w-full max-w-md shadow-2xl border border-border flex flex-col gap-5 max-h-[90vh] overflow-y-auto"
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-blue-50 text-[#1B5DF1] rounded-xl">
                    <SlidersHorizontal className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[#0A1A3D]">Filter Appointments</h3>
                    <p className="text-xs text-muted">Refine the queue by status, service, or doctor</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsFilterModalOpen(false)}
                  className="p-2 hover:bg-gray-100 rounded-full text-muted/70 hover:text-foreground/80 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Status Filter */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-bold text-foreground/80 uppercase tracking-wider">Status</label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'ALL', label: 'All Statuses' },
                    { id: 'WAITING', label: 'Waiting / Pending' },
                    { id: 'IN_CONSULTATION', label: 'In Consultation' },
                    { id: 'COMPLETED', label: 'Completed' },
                    { id: 'CANCELLED', label: 'Cancelled' }
                  ].map((st) => (
                    <button
                      key={st.id}
                      onClick={() => setSelectedStatus(st.id)}
                      className={cn(
                        "px-3 py-2 rounded-xl text-xs font-bold transition-all text-left flex items-center justify-between border",
                        selectedStatus === st.id
                          ? "bg-[#1B5DF1] text-white border-[#1B5DF1] shadow-sm"
                          : "bg-gray-50 hover:bg-gray-100 text-foreground/80 border-border"
                      )}
                    >
                      <span>{st.label}</span>
                      {selectedStatus === st.id && <Check className="w-3.5 h-3.5" />}
                    </button>
                  ))}
                </div>
              </div>

              {/* Service Type Filter */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-bold text-foreground/80 uppercase tracking-wider">Service Type</label>
                <div className="flex flex-wrap gap-1.5">
                  {filterTypes.map((type) => (
                    <button
                      key={type.id}
                      onClick={() => setSelectedFilter(type.id)}
                      className={cn(
                        "px-3 py-1.5 rounded-xl text-xs font-bold transition-all border",
                        selectedFilter === type.id
                          ? "bg-[#1B5DF1] text-white border-[#1B5DF1]"
                          : "bg-gray-50 hover:bg-gray-100 text-foreground/80 border-border"
                      )}
                    >
                      {type.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Doctor Filter */}
              {uniqueDoctors.length > 0 && (
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-bold text-foreground/80 uppercase tracking-wider">Assigned Doctor</label>
                  <select
                    value={selectedDoctor}
                    onChange={(e) => setSelectedDoctor(e.target.value)}
                    className="w-full bg-gray-50 border border-border text-foreground text-sm font-medium rounded-xl p-2.5 outline-none focus:border-[#1B5DF1] focus:ring-2 focus:ring-[#1B5DF1]/10"
                  >
                    <option value="ALL">All Doctors</option>
                    {uniqueDoctors.map((doc) => (
                      <option key={doc} value={doc}>{doc}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* Sort Order */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-bold text-foreground/80 uppercase tracking-wider">Sort by Time</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setSortOrder('earliest')}
                    className={cn(
                      "px-3 py-2 rounded-xl text-xs font-bold border transition-all text-center",
                      sortOrder === 'earliest'
                        ? "bg-[#1B5DF1] text-white border-[#1B5DF1]"
                        : "bg-gray-50 hover:bg-gray-100 text-foreground/80 border-border"
                    )}
                  >
                    Earliest First
                  </button>
                  <button
                    onClick={() => setSortOrder('latest')}
                    className={cn(
                      "px-3 py-2 rounded-xl text-xs font-bold border transition-all text-center",
                      sortOrder === 'latest'
                        ? "bg-[#1B5DF1] text-white border-[#1B5DF1]"
                        : "bg-gray-50 hover:bg-gray-100 text-foreground/80 border-border"
                    )}
                  >
                    Latest First
                  </button>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-between pt-3 border-t border-border gap-3">
                <button
                  onClick={() => {
                    setSelectedFilter('all');
                    setSelectedStatus('ALL');
                    setSelectedDoctor('ALL');
                    setSortOrder('earliest');
                    setSearchQuery('');
                  }}
                  className="flex items-center gap-1.5 text-xs font-bold text-muted hover:text-red-500 py-2 px-3 rounded-xl hover:bg-red-50 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset All
                </button>
                <button
                  onClick={() => setIsFilterModalOpen(false)}
                  className="px-5 py-2.5 bg-[#1B5DF1] text-white text-xs font-bold rounded-xl hover:bg-blue-700 shadow-md shadow-[#1B5DF1]/20 transition-all"
                >
                  Apply & Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AppointmentDetailModal 
        isOpen={!!selectedAppointment}
        onClose={() => setSelectedAppointment(null)}
        appointment={selectedAppointment}
        onUpdateStatus={updateStatus}
      />
      <WalkInModal 
        isOpen={isWalkInModalOpen}
        onClose={() => setIsWalkInModalOpen(false)}
        onSuccess={() => fetchBookings(selectedDate)}
      />
      <AssignNurseModal
        isOpen={!!nurseAssignModalBooking}
        onClose={() => setNurseAssignModalBooking(null)}
        booking={nurseAssignModalBooking}
        onAssigned={() => fetchBookings(selectedDate)}
      />
    </div>
  )
}
