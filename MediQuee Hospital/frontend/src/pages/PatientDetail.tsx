import { 
  ArrowLeft, Phone, Calendar, Activity, Clock, FileCheck, 
  AlertCircle, HeartPulse, Thermometer, Droplets, Stethoscope, 
  ShieldCheck, Pill, FlaskConical, ChevronRight, RefreshCw, 
  Video, CheckCircle2, Plus, Edit3, X,
  Sparkles, User, Stethoscope as ConsultationIcon,
  MapPin, ExternalLink, HeartHandshake
} from "lucide-react"
import { useNavigate, useParams } from "react-router-dom"
import { motion, AnimatePresence } from "framer-motion"
import { useState, useEffect, useCallback } from "react"
import { ConditionLabel } from "@/components/shared/ConditionLabel"
import { EmptyState } from "../components/ui/EmptyState"
import { Skeleton } from "../components/ui/Skeleton"
import { doctorApi, type ClinicalHistoryItem, type ConsultationVitals } from "@/services/doctorApi"
import { API_URL } from "@/services/apiConfig"
import { HospitalCallModal } from "@/components/common/HospitalCallModal"
import { maskPhoneNumber } from "@/services/callApi"

type PatientRecord = {
  id: string;
  fullId: string;
  recordType?: 'OP' | 'VIDEO' | 'LAB' | 'HOME_SAMPLE' | 'HOME_NURSING';
  bookingCategory?: 'ops' | 'video' | 'lab' | 'home_sample' | 'home_nursing';
  name: string;
  age: number | null;
  gender: string | null;
  phone: string;
  place?: string | null;
  lastVisit: string;
  condition: string;
  reason: string;
  doctor: string;
  doctorDesignation?: string;
  doctorSpecialization?: string;
  doctorAvatar?: string;
  department: string;
  time: string;
  date: string;
  status: string;
  fee: number;
  hospitalName?: string;
  opType?: string;
  labBookingDetails?: any;
  nursingBookingDetails?: any;
};

type VisitHistoryItem = {
  id: string;
  date: string;
  time?: string;
  doctor: string;
  department?: string;
  diagnosis: string;
  status: string;
  reason?: string;
  opType?: string;
  fee?: number;
  hasVitals?: boolean;
  vitals?: any;
  hasPrescription?: boolean;
  prescription?: any;
};

export function PatientDetail() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const [activeTab, setActiveTab] = useState<'overview' | 'history' | 'reports'>('overview');

  const [patient, setPatient] = useState<PatientRecord | null>(null);
  const [visits, setVisits] = useState<VisitHistoryItem[]>([]);
  const [clinicalHistory, setClinicalHistory] = useState<ClinicalHistoryItem[]>([]);
  const [latestVitals, setLatestVitals] = useState<ClinicalHistoryItem['vitals'] | null>(null);
  const [prescriptionsList, setPrescriptionsList] = useState<any[]>([]);
  const [labOrdersList, setLabOrdersList] = useState<any[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Vitals recording modal state
  const [isVitalsModalOpen, setIsVitalsModalOpen] = useState(false);
  const [isCallModalOpen, setIsCallModalOpen] = useState(false);
  const [isSavingVitals, setIsSavingVitals] = useState(false);
  const [vitalsForm, setVitalsForm] = useState<{
    systolicBp: string;
    diastolicBp: string;
    pulseRate: string;
    bodyTemperature: string;
    respiratoryRate: string;
    spo2: string;
    weightKg: string;
    heightCm: string;
  }>({
    systolicBp: '',
    diastolicBp: '',
    pulseRate: '',
    bodyTemperature: '',
    respiratoryRate: '',
    spo2: '',
    weightKg: '',
    heightCm: ''
  });

  // Status updating state
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  // Selected visit for expanded modal/preview
  const [selectedVisit, setSelectedVisit] = useState<VisitHistoryItem | null>(null);

  // Uploaded lab report modal preview
  const [reportPreviewUrl, setReportPreviewUrl] = useState<string | null>(null);
  const [reportLoadFailed, setReportLoadFailed] = useState(false);

  const loadPatientData = useCallback(async (showLoading = true) => {
    if (!id) {
      setError("Invalid patient or appointment ID");
      setIsLoading(false);
      return;
    }

    if (showLoading) setIsLoading(true);
    else setIsRefreshing(true);
    setError(null);

    try {
      const data = await doctorApi.getAppointmentById(id);

      if (!data) {
        setError("Patient record could not be found.");
        setIsLoading(false);
        setIsRefreshing(false);
        return;
      }

      // Safe demographic parsing: never allow '--' or 'Unknown'
      const rawAge = data.patientAge;
      let parsedAge: number | null = null;
      if (typeof rawAge === 'number' && rawAge > 0 && rawAge < 125) {
        parsedAge = rawAge;
      } else if (rawAge && typeof rawAge === 'string') {
        const n = parseInt(rawAge.replace(/\D/g, ''), 10);
        if (!isNaN(n) && n > 0 && n < 125) parsedAge = n;
      }

      const rawGender = (data.patientGender || '').trim();
      let parsedGender: string | null = null;
      const lowerGender = rawGender.toLowerCase();
      if (lowerGender && !['unknown', '--', 'n/a', 'na', 'null', 'undefined', ''].includes(lowerGender)) {
        if (lowerGender.startsWith('m')) parsedGender = 'Male';
        else if (lowerGender.startsWith('f')) parsedGender = 'Female';
        else if (lowerGender.startsWith('o')) parsedGender = 'Other';
        else parsedGender = rawGender;
      }

      const displayId = (data.id || id).substring(0, 8).toUpperCase();

      const formattedPatient: PatientRecord = {
        id: displayId,
        fullId: data.id || id,
        recordType: data.recordType || ((data.opType || '').toLowerCase().includes('video') ? 'VIDEO' : 'OP'),
        bookingCategory: data.bookingCategory,
        name: data.patientName || 'Patient',
        age: parsedAge,
        gender: parsedGender,
        phone: data.patientPhone || '',
        place: data.place || null,
        lastVisit: data.date ? new Date(data.date).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Recent',
        condition: data.diseaseName || data.reason || data.opType || 'General Consultation',
        reason: data.reason || data.diseaseName || 'Routine consultation',
        doctor: data.doctorName || 'Doctor',
        doctorDesignation: data.doctorDesignation || '',
        doctorSpecialization: data.doctorSpecialization || '',
        doctorAvatar: data.doctorAvatar || '',
        department: data.departmentName || 'General Medicine',
        time: data.timeSlot || data.slotTime || '10:00 AM',
        date: data.date || '',
        status: data.status || 'WAITING',
        fee: data.fee || 0,
        hospitalName: data.hospitalName || 'MediQuee Hospital',
        opType: data.opType || 'OP Visit',
        labBookingDetails: data.labBookingDetails || null,
        nursingBookingDetails: data.nursingBookingDetails || null
      };

      setPatient(formattedPatient);

      // Pre-populate vitals from appointment if present
      const initialVitals = data.vitals || data.latestVitals || null;
      if (initialVitals) {
        setLatestVitals(initialVitals);
      }

      // Prescriptions and lab orders returned by enhanced getAppointmentById
      if (data.prescriptions && Array.isArray(data.prescriptions)) {
        setPrescriptionsList(data.prescriptions);
      }
      if (data.doctorLabOrders && Array.isArray(data.doctorLabOrders)) {
        setLabOrdersList(data.doctorLabOrders);
      }

      // Populate visits from backend pastVisits
      if (data.pastVisits && Array.isArray(data.pastVisits) && data.pastVisits.length > 0) {
        setVisits(data.pastVisits);
      }

      // Fetch authentic longitudinal clinical history
      const patientPhone = data.patientPhone;
      const patientUserId = data.patientId;
      const isMaskedPhone = typeof patientPhone === 'string' && (patientPhone.includes('•') || patientPhone.includes('*'));
      const searchIdentifier = (!isMaskedPhone && patientPhone) ? patientPhone : patientUserId;

      if (searchIdentifier) {
        try {
          const history = await doctorApi.getPatientClinicalHistory(searchIdentifier);
          if (history && Array.isArray(history) && history.length > 0) {
            setClinicalHistory(history);

            // If not found earlier, find latest vitals
            if (!initialVitals) {
              const foundWithVitals = history.find(h => h.vitals && (
                h.vitals.systolicBp || h.vitals.pulseRate || h.vitals.bodyTemperature || h.vitals.spo2 || h.vitals.weightKg
              ));
              if (foundWithVitals) {
                setLatestVitals(foundWithVitals.vitals);
              }
            }

            // Sync visits if history is larger
            if (history.length >= (data.pastVisits?.length || 0)) {
              setVisits(history.map(h => ({
                id: h.bookingId,
                date: h.date,
                time: h.time,
                doctor: h.doctor?.name || formattedPatient.doctor,
                department: h.department?.name || formattedPatient.department,
                diagnosis: h.prescription?.diagnosis || h.condition || formattedPatient.condition,
                status: h.status,
                reason: h.chiefComplaint,
                opType: h.opType,
                hasVitals: !!h.vitals,
                vitals: h.vitals,
                hasPrescription: !!h.prescription,
                prescription: h.prescription
              })));
            }
          }
        } catch (histErr) {
          console.warn("Could not load secondary clinical history:", histErr);
        }
      }
    } catch (err: any) {
      console.error("Failed to load patient details:", err);
      setError(err.message || "Failed to load patient details.");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [id]);

  useEffect(() => {
    loadPatientData(true);

    // Live background polling every 25 seconds
    const interval = setInterval(() => {
      loadPatientData(false);
    }, 25000);

    return () => clearInterval(interval);
  }, [loadPatientData]);

  // Open modal with existing vitals loaded
  const handleOpenVitalsModal = () => {
    if (latestVitals) {
      setVitalsForm({
        systolicBp: latestVitals.systolicBp ? String(latestVitals.systolicBp) : '',
        diastolicBp: latestVitals.diastolicBp ? String(latestVitals.diastolicBp) : '',
        pulseRate: latestVitals.pulseRate ? String(latestVitals.pulseRate) : '',
        bodyTemperature: latestVitals.bodyTemperature ? String(latestVitals.bodyTemperature) : '',
        respiratoryRate: latestVitals.respiratoryRate ? String(latestVitals.respiratoryRate) : '',
        spo2: latestVitals.spo2 ? String(latestVitals.spo2) : '',
        weightKg: latestVitals.weightKg ? String(latestVitals.weightKg) : '',
        heightCm: latestVitals.heightCm ? String(latestVitals.heightCm) : ''
      });
    } else {
      setVitalsForm({
        systolicBp: '',
        diastolicBp: '',
        pulseRate: '',
        bodyTemperature: '',
        respiratoryRate: '',
        spo2: '',
        weightKg: '',
        heightCm: ''
      });
    }
    setIsVitalsModalOpen(true);
  };

  // Submit vitals to backend
  const handleSaveVitals = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patient?.fullId) return;

    setIsSavingVitals(true);
    try {
      const payload: ConsultationVitals = {
        systolicBp: vitalsForm.systolicBp ? parseInt(vitalsForm.systolicBp, 10) : undefined,
        diastolicBp: vitalsForm.diastolicBp ? parseInt(vitalsForm.diastolicBp, 10) : undefined,
        pulseRate: vitalsForm.pulseRate ? parseInt(vitalsForm.pulseRate, 10) : undefined,
        bodyTemperature: vitalsForm.bodyTemperature ? parseFloat(vitalsForm.bodyTemperature) : undefined,
        respiratoryRate: vitalsForm.respiratoryRate ? parseInt(vitalsForm.respiratoryRate, 10) : undefined,
        spo2: vitalsForm.spo2 ? parseInt(vitalsForm.spo2, 10) : undefined,
        weightKg: vitalsForm.weightKg ? parseFloat(vitalsForm.weightKg) : undefined,
        heightCm: vitalsForm.heightCm ? parseFloat(vitalsForm.heightCm) : undefined
      };

      const savedVitals = await doctorApi.updateVitals(patient.fullId, payload);
      setLatestVitals(savedVitals);
      setIsVitalsModalOpen(false);
      // Refresh to keep history consistent
      loadPatientData(false);
    } catch (err: any) {
      alert(err?.message || "Failed to save patient vitals");
    } finally {
      setIsSavingVitals(false);
    }
  };

  // Quick Status Transition handler
  const handleUpdateStatus = async (newStatus: string) => {
    if (!patient?.fullId || isUpdatingStatus) return;

    setIsUpdatingStatus(true);
    try {
      await doctorApi.updateStatus(patient.fullId, newStatus);
      setPatient(prev => prev ? { ...prev, status: newStatus } : null);
      loadPatientData(false);
    } catch (err: any) {
      alert(err?.message || "Failed to update appointment status");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col bg-[#F8FAFC] min-h-[calc(100vh-80px)] p-4 max-w-2xl mx-auto w-full gap-4">
        <div className="flex items-center justify-between">
          <Skeleton className="w-24 h-8 rounded-xl" />
          <Skeleton className="w-28 h-6 rounded-full" />
        </div>
        <div className="bg-surface rounded-2xl p-5 shadow-sm border border-border flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <Skeleton className="w-14 h-14 rounded-full" />
            <div className="flex flex-col gap-2">
              <Skeleton className="w-40 h-6 rounded-lg" />
              <Skeleton className="w-24 h-4 rounded-lg" />
            </div>
          </div>
          <Skeleton className="w-full h-10 rounded-xl" />
        </div>
        <Skeleton className="w-full h-44 rounded-2xl" />
        <Skeleton className="w-full h-44 rounded-2xl" />
      </div>
    );
  }

  if (error || !patient) {
    return (
      <div className="flex flex-col bg-[#F8FAFC] min-h-[calc(100vh-80px)]">
        <div className="bg-surface px-4 py-3.5 shadow-sm border-b border-border">
          <button 
            onClick={() => navigate(-1)} 
            className="p-1.5 -ml-1 text-foreground hover:bg-gray-100 rounded-lg transition-colors flex items-center gap-2 text-sm font-semibold cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-primary" /> Back
          </button>
        </div>
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="bg-surface rounded-2xl p-8 max-w-md w-full shadow-sm border border-border text-center flex flex-col items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center">
              <AlertCircle className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-bold text-foreground">Patient Record Unavailable</h2>
            <p className="text-xs text-muted leading-relaxed">
              {error || `Details for appointment #${id} could not be loaded.`}
            </p>
            <button
              onClick={() => navigate(-1)}
              className="mt-2 px-5 py-2.5 bg-primary text-white font-semibold rounded-xl text-xs hover:bg-blue-700 transition-colors shadow-sm cursor-pointer"
            >
              Return to Previous Screen
            </button>
          </div>
        </div>
      </div>
    );
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'WAITING':
      case 'PENDING':
      case 'REQUESTED':
      case 'CONFIRMED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
            {status.replace(/_/g, ' ')}
          </span>
        );
      case 'IN_CONSULTATION':
      case 'IN_PROGRESS':
      case 'ASSIGNED':
      case 'SAMPLE_COLLECTED':
      case 'IN_LAB_PROCESSING':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
            {status.replace(/_/g, ' ')}
          </span>
        );
      case 'REPORT_READY':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-teal-50 text-teal-700 border border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800">
            <FileCheck className="w-3 h-3 text-teal-600 dark:text-teal-400" />
            REPORT READY
          </span>
        );
      case 'COMPLETED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
            <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            COMPLETED
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800">
            CANCELLED
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-gray-100 text-foreground border border-border dark:bg-slate-800">
            {status.replace(/_/g, ' ')}
          </span>
        );
    }
  };

  // Clean demographics pill list — NEVER includes '--' or 'Unknown'
  const demographicsPills: string[] = [];
  if (patient.age && patient.age > 0) {
    demographicsPills.push(`${patient.age} yrs`);
  }
  if (patient.gender) {
    demographicsPills.push(patient.gender);
  }
  if (patient.phone) {
    demographicsPills.push(maskPhoneNumber(patient.phone));
  }

  const isVideoConsult = patient.recordType === 'VIDEO' || (patient.opType || '').toLowerCase().includes('video');
  const isLabRecord = patient.recordType === 'LAB' || patient.recordType === 'HOME_SAMPLE' || Boolean(patient.labBookingDetails);
  const isNursingRecord = patient.recordType === 'HOME_NURSING' || Boolean(patient.nursingBookingDetails);
  const isOpConsultation = !isLabRecord && !isNursingRecord;

  // Consolidate all prescriptions across history
  const allPrescriptions = [
    ...prescriptionsList,
    ...clinicalHistory.filter(h => h.prescription).map(h => ({
      id: h.prescription!.id,
      bookingId: h.bookingId,
      date: h.date,
      doctor: h.doctor?.name || 'Doctor',
      diagnosis: h.prescription!.diagnosis,
      clinicalNotes: h.prescription!.clinicalNotes,
      generalAdvice: h.prescription!.generalAdvice,
      followUpDate: h.prescription!.followUpDate,
      items: h.prescription!.items || []
    }))
  ].filter((rx, index, self) => index === self.findIndex(r => r.id === rx.id));

  // Consolidate all lab orders across history
  const allLabOrders = [
    ...labOrdersList,
    ...clinicalHistory.flatMap(h => (h.labOrders || []).map(lo => ({
      id: lo.id,
      bookingId: h.bookingId,
      bookingDate: h.date,
      doctorName: h.doctor?.name || 'Doctor',
      testId: lo.testId,
      testName: lo.testName || 'Diagnostic Lab Investigation',
      category: lo.category || 'General Lab',
      createdAt: lo.createdAt
    })))
  ].filter((lo, index, self) => index === self.findIndex(l => l.id === lo.id));

  const totalReportsCount = allPrescriptions.length + allLabOrders.length;

  return (
    <div className="flex flex-col bg-background min-h-[calc(100vh-80px)] pb-28">
      
      {/* Executive Compact Clinical Header Card */}
      <div className="bg-surface px-4 pt-3.5 pb-4 border-b border-border shadow-xs sticky top-0 z-20">
        <div className="max-w-2xl mx-auto flex flex-col gap-3">
          
          {/* Top navigation row */}
          <div className="flex items-center justify-between">
            <button 
              onClick={() => navigate(-1)} 
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-foreground hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Go back"
            >
              <ArrowLeft className="w-4 h-4 text-primary dark:text-blue-400" />
              <span>Back</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                onClick={() => loadPatientData(false)}
                disabled={isRefreshing}
                className="p-1.5 rounded-lg text-muted hover:text-foreground hover:bg-gray-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
                title="Refresh patient chart"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-primary dark:text-blue-400' : ''}`} />
              </button>

              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-primary dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800 px-2.5 py-0.5 rounded-md uppercase tracking-wider">
                ID: #{patient.id}
              </span>
            </div>
          </div>

          {/* Compact Clinical Profile Header */}
          <div className="flex items-center gap-3.5">
            {/* Avatar with gradient ring */}
            <div className="relative shrink-0">
              <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-500 p-[2px] shadow-sm flex items-center justify-center">
                <div className="w-full h-full rounded-full bg-surface flex items-center justify-center text-primary dark:text-blue-400 font-bold text-xl">
                  {patient.name.charAt(0).toUpperCase()}
                </div>
              </div>
              <span className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full border-2 border-surface ${
                patient.status === 'COMPLETED' ? 'bg-emerald-500' :
                patient.status === 'IN_CONSULTATION' ? 'bg-amber-500' : 'bg-blue-500'
              }`} />
            </div>

            {/* Profile info */}
            <div className="flex-1 min-w-0">
              <h1 className="text-[18px] sm:text-[20px] font-bold text-foreground tracking-tight truncate">
                {patient.name}
              </h1>

              {/* Clean Demographics Row */}
              {demographicsPills.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted mt-0.5">
                  {demographicsPills.map((val, idx) => (
                    <span key={idx} className="flex items-center gap-1.5">
                      <span>{val}</span>
                      {idx < demographicsPills.length - 1 && <span className="text-muted/60">•</span>}
                    </span>
                  ))}
                </div>
              )}

              {/* Service & Status Badges */}
              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                {getStatusBadge(patient.status)}

                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-gray-100 dark:bg-slate-800 text-foreground border border-border/60">
                  {patient.department}
                </span>

                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800">
                  {isVideoConsult ? <Video className="w-3 h-3 text-indigo-600 dark:text-indigo-400" /> : isLabRecord ? <FlaskConical className="w-3 h-3 text-indigo-600 dark:text-indigo-400" /> : isNursingRecord ? <HeartHandshake className="w-3 h-3 text-indigo-600 dark:text-indigo-400" /> : <Stethoscope className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />}
                  {patient.opType}
                </span>
              </div>
            </div>
          </div>

          {/* Quick Actions Row: Call and Status Transition */}
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-border/60">
            {patient.phone ? (
              <button
                type="button"
                onClick={() => setIsCallModalOpen(true)}
                className="flex-1 min-w-[120px] flex items-center justify-center gap-2 px-3 py-2 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/50 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800 rounded-xl text-xs font-bold transition-all active:scale-95 cursor-pointer"
                title="Call Patient"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Call Patient</span>
              </button>
            ) : null}

            {/* Quick Status Advance Control (OP / Video Consultations) */}
            {isOpConsultation && patient.status === 'WAITING' && (
              <button
                onClick={() => handleUpdateStatus('IN_CONSULTATION')}
                disabled={isUpdatingStatus}
                className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold transition-all active:scale-95 shadow-xs cursor-pointer ml-auto"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Start Consult</span>
              </button>
            )}

            {isOpConsultation && patient.status === 'IN_CONSULTATION' && (
              <button
                onClick={() => handleUpdateStatus('COMPLETED')}
                disabled={isUpdatingStatus}
                className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all active:scale-95 shadow-xs cursor-pointer ml-auto"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Complete</span>
              </button>
            )}
          </div>

        </div>
      </div>

      {/* Tabs Bar */}
      <div className="px-4 py-2.5 sticky top-[138px] sm:top-[142px] bg-background/95 backdrop-blur-sm z-10 border-b border-border/50">
        <div className="flex bg-gray-100/80 dark:bg-slate-800/80 p-1 rounded-xl max-w-2xl mx-auto border border-border/60">
          <button 
            onClick={() => setActiveTab('overview')}
            className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
              activeTab === 'overview' 
                ? 'bg-surface text-primary dark:text-blue-400 shadow-xs' 
                : 'text-muted hover:text-foreground'
            }`}
          >
            Overview
          </button>
          <button 
            onClick={() => setActiveTab('history')}
            className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
              activeTab === 'history' 
                ? 'bg-surface text-primary dark:text-blue-400 shadow-xs' 
                : 'text-muted hover:text-foreground'
            }`}
          >
            History ({visits.length})
          </button>
          <button 
            onClick={() => setActiveTab('reports')}
            className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
              activeTab === 'reports' 
                ? 'bg-surface text-primary dark:text-blue-400 shadow-xs' 
                : 'text-muted hover:text-foreground'
            }`}
          >
            Clinical Records ({totalReportsCount})
          </button>
        </div>
      </div>

      {/* Tab Content Body */}
      <div className="px-4 pt-3 flex flex-col gap-3.5 max-w-2xl mx-auto w-full">
        
        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-3.5">
            
            {/* Card 1: Current Consultation / Diagnostic / Nursing Booking Details */}
            <div className="bg-surface p-4 sm:p-5 rounded-2xl shadow-xs border border-border flex flex-col gap-3.5">
              <div className="flex items-center justify-between border-b border-border/60 pb-3">
                <div className="flex items-center gap-2">
                  {isLabRecord ? (
                    <FlaskConical className="w-4 h-4 text-primary dark:text-blue-400" />
                  ) : isNursingRecord ? (
                    <HeartHandshake className="w-4 h-4 text-primary dark:text-blue-400" />
                  ) : (
                    <ConsultationIcon className="w-4 h-4 text-primary dark:text-blue-400" />
                  )}
                  <span className="text-xs font-bold text-foreground uppercase tracking-wider">
                    {isLabRecord
                      ? patient.recordType === 'HOME_SAMPLE'
                        ? 'Home Sample Collection'
                        : 'Diagnostic Lab Booking'
                      : isNursingRecord
                        ? 'Home Nursing Booking'
                        : 'Current Consultation'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-primary dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 px-2.5 py-0.5 rounded-md border border-blue-200/60 dark:border-blue-800">
                    {patient.time}
                  </span>
                  <span className="text-xs font-medium text-muted">
                    {patient.lastVisit}
                  </span>
                </div>
              </div>

              {/* Chief Complaint / Booked Service or Tests */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-semibold text-muted uppercase">
                  {isLabRecord ? 'Booked Diagnostic Tests' : isNursingRecord ? 'Home Nursing Service' : 'Chief Complaint / Condition'}
                </span>
                <div className="p-2.5 bg-background/80 dark:bg-slate-800/70 rounded-xl border border-border/60 flex items-center gap-2">
                  <ConditionLabel name={patient.condition} textClassName="text-[15px] sm:text-[16px] font-bold text-foreground" />
                </div>
                {patient.reason && patient.reason !== patient.condition && (
                  <p className="text-xs text-muted font-medium bg-background/60 dark:bg-slate-800/50 p-2.5 rounded-xl border border-border/50 flex items-start gap-1.5">
                    {(isLabRecord || isNursingRecord) && <MapPin className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />}
                    <span>{patient.reason}</span>
                  </p>
                )}
              </div>

              {/* Lab / Home Sample Specific Breakdown */}
              {patient.labBookingDetails && (
                <div className="flex flex-col gap-2.5 pt-2 border-t border-border/60">
                  {Array.isArray(patient.labBookingDetails.items) && patient.labBookingDetails.items.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[10px] font-bold text-muted uppercase">Ordered Tests ({patient.labBookingDetails.items.length})</span>
                      {patient.labBookingDetails.items.map((item: any) => (
                        <div key={item.id} className="flex items-center justify-between text-xs bg-background/70 dark:bg-slate-800/60 px-3 py-2 rounded-xl border border-border/50">
                          <div className="flex flex-col">
                            <span className="font-bold text-foreground">{item.name}</span>
                            <span className="text-[11px] text-muted">{item.category}{item.sampleType ? ` • Sample: ${item.sampleType}` : ''}</span>
                          </div>
                          <span className="font-bold text-foreground">₹{item.price || 0}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {(patient.labBookingDetails.phlebotomistName || patient.labBookingDetails.reportUrl) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-teal-50/60 dark:bg-teal-950/30 px-3 py-2.5 rounded-xl border border-teal-200/70 dark:border-teal-800/60 text-xs">
                      {patient.labBookingDetails.phlebotomistName && (
                        <div>
                          <span className="text-[10px] font-bold text-teal-800 dark:text-teal-300 uppercase block">Assigned Phlebotomist</span>
                          <span className="font-bold text-foreground">{patient.labBookingDetails.phlebotomistName}</span>
                          {patient.labBookingDetails.phlebotomistPhone && (
                            <span className="text-muted ml-1.5">({patient.labBookingDetails.phlebotomistPhone})</span>
                          )}
                        </div>
                      )}
                      {patient.labBookingDetails.reportUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            const resolved = patient.labBookingDetails.reportUrl.startsWith('http')
                              ? patient.labBookingDetails.reportUrl
                              : `${API_URL}${patient.labBookingDetails.reportUrl.startsWith('/') ? '' : '/'}${patient.labBookingDetails.reportUrl}`;
                            setReportLoadFailed(false);
                            setReportPreviewUrl(resolved);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-bold transition-colors ml-auto cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>View Uploaded Report</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Provider, Service Type & Fee Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2 border-t border-border/60 text-xs">
                <div className="flex flex-col bg-background/80 dark:bg-slate-800/70 p-2.5 rounded-xl border border-border/50">
                  <span className="text-[10px] font-semibold text-muted uppercase">
                    {isLabRecord ? 'Diagnostic Focus' : isNursingRecord ? 'Assigned Nurse' : 'Attending Doctor'}
                  </span>
                  <span className="font-bold text-foreground mt-0.5">{patient.doctor}</span>
                  {patient.doctorSpecialization && (
                    <span className="text-[11px] text-muted">{patient.doctorSpecialization}</span>
                  )}
                </div>

                <div className="flex flex-col bg-background/80 dark:bg-slate-800/70 p-2.5 rounded-xl border border-border/50">
                  <span className="text-[10px] font-semibold text-muted uppercase">Service Type</span>
                  <span className="font-bold text-foreground mt-0.5 flex items-center gap-1">
                    {isVideoConsult ? <Video className="w-3.5 h-3.5 text-primary dark:text-blue-400" /> : isLabRecord ? <FlaskConical className="w-3.5 h-3.5 text-primary dark:text-blue-400" /> : isNursingRecord ? <HeartHandshake className="w-3.5 h-3.5 text-primary dark:text-blue-400" /> : <Stethoscope className="w-3.5 h-3.5 text-primary dark:text-blue-400" />}
                    {patient.opType}
                  </span>
                  <span className="text-[11px] text-muted">{patient.department}</span>
                </div>

                <div className="col-span-2 sm:col-span-1 flex flex-col bg-background/80 dark:bg-slate-800/70 p-2.5 rounded-xl border border-border/50">
                  <span className="text-[10px] font-semibold text-muted uppercase">{isLabRecord || isNursingRecord ? 'Booking Amount' : 'Consultation Fee'}</span>
                  <span className="font-bold text-foreground mt-0.5">₹{patient.fee}</span>
                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">Included in Dashboard</span>
                </div>
              </div>
            </div>

            {/* Card 2: Vitals Baseline Card with Record/Edit Capability */}
            <div className="bg-surface p-4 sm:p-5 rounded-2xl shadow-xs border border-border flex flex-col gap-3">
              <div className="flex items-center justify-between border-b border-border/60 pb-3">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-primary dark:text-blue-400" />
                  <h3 className="font-bold text-xs uppercase tracking-wider text-foreground">
                    Vitals Baseline
                  </h3>
                </div>

                {isOpConsultation && (
                  <button
                    onClick={handleOpenVitalsModal}
                    className="inline-flex items-center gap-1.5 px-3 py-1 bg-primary text-white hover:bg-blue-700 rounded-lg text-xs font-semibold transition-all active:scale-95 shadow-xs cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>{latestVitals ? "Edit Vitals" : "+ Record Vitals"}</span>
                  </button>
                )}
              </div>

              {latestVitals && (latestVitals.systolicBp || latestVitals.pulseRate || latestVitals.bodyTemperature || latestVitals.spo2 || latestVitals.weightKg || latestVitals.heightCm || latestVitals.respiratoryRate) ? (
                <div className="flex flex-col gap-3">
                  {/* Detailed Metric Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {/* Blood Pressure */}
                    {latestVitals.systolicBp ? (
                      <div className="p-3 bg-rose-50/70 dark:bg-rose-950/35 rounded-xl border border-rose-200/70 dark:border-rose-800/60 flex items-center gap-2.5">
                        <HeartPulse className="w-5 h-5 text-rose-500 dark:text-rose-400 shrink-0" />
                        <div className="flex flex-col">
                          <span className="text-[10px] font-bold text-rose-700 dark:text-rose-300 uppercase">Blood Pressure</span>
                          <span className="text-sm font-bold text-foreground">
                            {latestVitals.systolicBp}{latestVitals.diastolicBp ? `/${latestVitals.diastolicBp}` : ''} <span className="text-[10px] font-normal text-muted">mmHg</span>
                          </span>
                        </div>
                      </div>
                    ) : null}

                    {/* Pulse Rate */}
                    {latestVitals.pulseRate ? (
                      <div className="p-3 bg-blue-50/70 dark:bg-blue-950/35 rounded-xl border border-blue-200/70 dark:border-blue-800/60 flex items-center gap-2.5">
                        <Droplets className="w-5 h-5 text-blue-500 dark:text-blue-400 shrink-0" />
                        <div className="flex flex-col">
                          <span className="text-[10px] font-bold text-blue-700 dark:text-blue-300 uppercase">Pulse Rate</span>
                          <span className="text-sm font-bold text-foreground">
                            {latestVitals.pulseRate} <span className="text-[10px] font-normal text-muted">bpm</span>
                          </span>
                        </div>
                      </div>
                    ) : null}

                    {/* Body Temperature */}
                    {latestVitals.bodyTemperature ? (
                      <div className="p-3 bg-amber-50/70 dark:bg-amber-950/35 rounded-xl border border-amber-200/70 dark:border-amber-800/60 flex items-center gap-2.5">
                        <Thermometer className="w-5 h-5 text-amber-500 dark:text-amber-400 shrink-0" />
                        <div className="flex flex-col">
                          <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase">Temperature</span>
                          <span className="text-sm font-bold text-foreground">
                            {latestVitals.bodyTemperature} <span className="text-[10px] font-normal text-muted">°F</span>
                          </span>
                        </div>
                      </div>
                    ) : null}

                    {/* SpO2 */}
                    {latestVitals.spo2 ? (
                      <div className="p-3 bg-emerald-50/70 dark:bg-emerald-950/35 rounded-xl border border-emerald-200/70 dark:border-emerald-800/60 flex items-center gap-2.5">
                        <ShieldCheck className="w-5 h-5 text-emerald-500 dark:text-emerald-400 shrink-0" />
                        <div className="flex flex-col">
                          <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase">SpO2 Oxygen</span>
                          <span className="text-sm font-bold text-foreground">
                            {latestVitals.spo2} <span className="text-[10px] font-normal text-muted">%</span>
                          </span>
                        </div>
                      </div>
                    ) : null}

                    {/* Weight */}
                    {latestVitals.weightKg ? (
                      <div className="p-3 bg-purple-50/70 dark:bg-purple-950/35 rounded-xl border border-purple-200/70 dark:border-purple-800/60 flex items-center gap-2.5">
                        <Activity className="w-5 h-5 text-purple-500 dark:text-purple-400 shrink-0" />
                        <div className="flex flex-col">
                          <span className="text-[10px] font-bold text-purple-700 dark:text-purple-300 uppercase">Weight</span>
                          <span className="text-sm font-bold text-foreground">
                            {latestVitals.weightKg} <span className="text-[10px] font-normal text-muted">kg</span>
                          </span>
                        </div>
                      </div>
                    ) : null}

                    {/* Height */}
                    {latestVitals.heightCm ? (
                      <div className="p-3 bg-indigo-50/70 dark:bg-indigo-950/35 rounded-xl border border-indigo-200/70 dark:border-indigo-800/60 flex items-center gap-2.5">
                        <User className="w-5 h-5 text-indigo-500 dark:text-indigo-400 shrink-0" />
                        <div className="flex flex-col">
                          <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 uppercase">Height</span>
                          <span className="text-sm font-bold text-foreground">
                            {latestVitals.heightCm} <span className="text-[10px] font-normal text-muted">cm</span>
                          </span>
                        </div>
                      </div>
                    ) : null}

                    {/* Respiratory Rate */}
                    {latestVitals.respiratoryRate ? (
                      <div className="p-3 bg-teal-50/70 dark:bg-teal-950/35 rounded-xl border border-teal-200/70 dark:border-teal-800/60 flex items-center gap-2.5">
                        <Activity className="w-5 h-5 text-teal-500 dark:text-teal-400 shrink-0" />
                        <div className="flex flex-col">
                          <span className="text-[10px] font-bold text-teal-700 dark:text-teal-300 uppercase">Resp. Rate</span>
                          <span className="text-sm font-bold text-foreground">
                            {latestVitals.respiratoryRate} <span className="text-[10px] font-normal text-muted">/min</span>
                          </span>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {latestVitals.recordedAt && (
                    <span className="text-[10px] font-medium text-muted text-right">
                      Last recorded on {new Date(latestVitals.recordedAt).toLocaleString('en-US', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  )}
                </div>
              ) : (
                <div className="py-6 flex flex-col items-center text-center gap-2 bg-background/80 dark:bg-slate-800/50 rounded-xl p-4 border border-border/60">
                  <HeartPulse className="w-8 h-8 text-muted/60" />
                  <p className="text-xs font-bold text-foreground">No Baseline Vitals Recorded</p>
                  <p className="text-[11px] text-muted max-w-xs">
                    Vitals recorded by doctor or nurse appear here in real-time.
                  </p>
                  {isOpConsultation && (
                    <button
                      onClick={handleOpenVitalsModal}
                      className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary text-white rounded-lg text-xs font-semibold hover:bg-blue-700 transition-all cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Record Baseline Vitals</span>
                    </button>
                  )}
                </div>
              )}
            </div>

          </motion.div>
        )}

        {/* TAB 2: VISIT HISTORY */}
        {activeTab === 'history' && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold text-muted uppercase tracking-wider">
                All Consultations & Visits ({visits.length})
              </span>
              <span className="text-[11px] text-muted font-medium">Real-time database sync</span>
            </div>

            {visits.length === 0 ? (
              <EmptyState icon={Clock} title="No Visit History" description="Past visits for this patient will appear here." />
            ) : visits.map((visit, i) => (
              <div 
                key={visit.id || i}
                onClick={() => setSelectedVisit(selectedVisit?.id === visit.id ? null : visit)}
                className="bg-surface p-4 rounded-2xl shadow-xs border border-border flex flex-col gap-2.5 transition-all hover:border-primary/40 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-primary dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                      {visit.opType?.toLowerCase().includes('video') ? (
                        <Video className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                      ) : (
                        <Stethoscope className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                      )}
                    </div>
                    <div>
                      <ConditionLabel name={visit.diagnosis} textClassName="font-bold text-foreground text-sm" />
                      {visit.reason && visit.reason !== visit.diagnosis && (
                        <p className="text-xs text-muted mt-0.5 italic">"{visit.reason}"</p>
                      )}
                      <p className="text-xs text-muted font-medium mt-1">
                        Dr. {visit.doctor} • {visit.department || 'General Medicine'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    {getStatusBadge(visit.status)}
                    {visit.fee !== undefined && (
                      <span className="text-xs font-bold text-foreground">₹{visit.fee}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-muted border-t border-border/50 pt-2 mt-0.5">
                  <span className="flex items-center gap-1 font-medium">
                    <Calendar className="w-3 h-3 text-muted/70" />
                    {visit.date} {visit.time ? `• ${visit.time}` : ''}
                  </span>

                  <div className="flex items-center gap-2">
                    {visit.hasVitals && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-[10px] font-semibold border border-rose-200/50 dark:border-rose-800/50">
                        <HeartPulse className="w-2.5 h-2.5" /> Vitals
                      </span>
                    )}
                    {visit.hasPrescription && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold border border-emerald-200/50 dark:border-emerald-800/50">
                        <Pill className="w-2.5 h-2.5" /> Rx
                      </span>
                    )}
                    <ChevronRight className={`w-3.5 h-3.5 text-muted/60 transition-transform ${selectedVisit?.id === visit.id ? 'rotate-90' : ''}`} />
                  </div>
                </div>

                {/* Expanded Details when clicked */}
                {selectedVisit?.id === visit.id && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="pt-2 border-t border-dashed border-border/70 flex flex-col gap-2 text-xs">
                    {visit.vitals && (
                      <div className="bg-background/80 dark:bg-slate-800/70 p-2.5 rounded-xl border border-border/60 flex flex-wrap gap-3 text-foreground">
                        <span className="font-bold">Recorded Vitals:</span>
                        {visit.vitals.systolicBp && <span>BP: {visit.vitals.systolicBp}/{visit.vitals.diastolicBp} mmHg</span>}
                        {visit.vitals.pulseRate && <span>Pulse: {visit.vitals.pulseRate} bpm</span>}
                        {visit.vitals.bodyTemperature && <span>Temp: {visit.vitals.bodyTemperature} °F</span>}
                        {visit.vitals.spo2 && <span>SpO2: {visit.vitals.spo2}%</span>}
                      </div>
                    )}
                    {visit.prescription && (
                      <div className="bg-emerald-50/70 dark:bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-200/70 dark:border-emerald-800/60 flex flex-col gap-1">
                        <span className="font-bold text-emerald-900 dark:text-emerald-200">Diagnosis: {visit.prescription.diagnosis}</span>
                        {visit.prescription.clinicalNotes && (
                          <span className="text-emerald-800 dark:text-emerald-300">Notes: {visit.prescription.clinicalNotes}</span>
                        )}
                      </div>
                    )}
                  </motion.div>
                )}
              </div>
            ))}
          </motion.div>
        )}

        {/* TAB 3: CLINICAL RECORDS */}
        {activeTab === 'reports' && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-4">
            {totalReportsCount === 0 ? (
              <EmptyState 
                icon={FileCheck} 
                title="No Clinical Records Yet" 
                description="Prescriptions and diagnostic lab orders will appear here once issued by the attending doctor." 
              />
            ) : (
              <>
                {/* Issued Prescriptions Section */}
                {allPrescriptions.length > 0 && (
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between px-1">
                      <h3 className="text-xs font-bold text-muted uppercase tracking-wider">
                        Issued Prescriptions ({allPrescriptions.length})
                      </h3>
                      <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-md border border-emerald-200/60 dark:border-emerald-800">
                        Digitally Signed
                      </span>
                    </div>

                    {allPrescriptions.map(rx => (
                      <div key={rx.id || rx.bookingId} className="bg-surface p-4 rounded-2xl shadow-xs border border-border flex flex-col gap-3">
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-sm">
                              <Pill className="w-5 h-5" />
                            </div>
                            <div>
                              <h4 className="font-bold text-foreground text-sm">{rx.diagnosis}</h4>
                              <p className="text-xs text-muted">{rx.doctor} • {rx.date}</p>
                            </div>
                          </div>
                          <span className="text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800 px-2 py-0.5 rounded-md">
                            {rx.items?.length || 0} Medicines
                          </span>
                        </div>

                        {rx.clinicalNotes && (
                          <p className="text-xs text-foreground/90 bg-background/80 dark:bg-slate-800/70 p-2.5 rounded-xl border border-border/60">
                            <b>Clinical Notes:</b> {rx.clinicalNotes}
                          </p>
                        )}

                        {rx.items && rx.items.length > 0 && (
                          <div className="flex flex-col gap-1.5 pt-1 border-t border-border/50">
                            {rx.items.map((item: any, idx: number) => (
                              <div key={item.id || idx} className="flex items-center justify-between text-xs py-1 border-b border-border/40 last:border-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-bold text-foreground">{item.medicineName}</span>
                                  {item.strength && <span className="text-muted text-[11px]">({item.strength})</span>}
                                  <span className="text-[10px] text-muted bg-gray-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">{item.dosageForm}</span>
                                </div>
                                <div className="flex items-center gap-2 text-muted font-medium text-[11px]">
                                  <span>{item.frequency}</span>
                                  <span>•</span>
                                  <span>{item.durationDays}d</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Lab Diagnostic Orders Section */}
                {allLabOrders.length > 0 && (
                  <div className="flex flex-col gap-3 pt-1">
                    <h3 className="text-xs font-bold text-muted uppercase tracking-wider px-1">
                      Ordered Diagnostic Lab Tests ({allLabOrders.length})
                    </h3>

                    {allLabOrders.map(lo => (
                      <div key={lo.id} className="bg-surface p-4 rounded-2xl shadow-xs border border-border flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                            <FlaskConical className="w-5 h-5" />
                          </div>
                          <div>
                            <h4 className="font-bold text-foreground text-sm">{lo.testName}</h4>
                            <p className="text-xs text-muted">{lo.category || 'Diagnostic'} • Ordered by Dr. {lo.doctorName} on {lo.bookingDate}</p>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200/60 dark:border-purple-800 px-2 py-0.5 rounded-md shrink-0">
                          Prescribed
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </motion.div>
        )}
      </div>

      {/* Record / Edit Vitals Modal */}
      <AnimatePresence>
        {isVitalsModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-surface rounded-2xl p-5 max-w-md w-full shadow-xl border border-border flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-primary" />
                  <h3 className="text-base font-bold text-foreground">Record / Update Vitals</h3>
                </div>
                <button
                  onClick={() => setIsVitalsModalOpen(false)}
                  className="p-1.5 rounded-lg text-muted hover:text-foreground hover:bg-gray-100 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveVitals} className="flex flex-col gap-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-foreground block mb-1">Systolic BP (mmHg)</label>
                    <input
                      type="number"
                      placeholder="e.g. 120"
                      value={vitalsForm.systolicBp}
                      onChange={e => setVitalsForm(prev => ({ ...prev, systolicBp: e.target.value }))}
                      className="w-full px-3 py-2 bg-gray-50 border border-border rounded-xl text-xs font-medium text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-foreground block mb-1">Diastolic BP (mmHg)</label>
                    <input
                      type="number"
                      placeholder="e.g. 80"
                      value={vitalsForm.diastolicBp}
                      onChange={e => setVitalsForm(prev => ({ ...prev, diastolicBp: e.target.value }))}
                      className="w-full px-3 py-2 bg-gray-50 border border-border rounded-xl text-xs font-medium text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-foreground block mb-1">Pulse Rate (bpm)</label>
                    <input
                      type="number"
                      placeholder="e.g. 72"
                      value={vitalsForm.pulseRate}
                      onChange={e => setVitalsForm(prev => ({ ...prev, pulseRate: e.target.value }))}
                      className="w-full px-3 py-2 bg-gray-50 border border-border rounded-xl text-xs font-medium text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-foreground block mb-1">Temperature (°F)</label>
                    <input
                      type="number"
                      step="0.1"
                      placeholder="e.g. 98.6"
                      value={vitalsForm.bodyTemperature}
                      onChange={e => setVitalsForm(prev => ({ ...prev, bodyTemperature: e.target.value }))}
                      className="w-full px-3 py-2 bg-gray-50 border border-border rounded-xl text-xs font-medium text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-foreground block mb-1">SpO2 Oxygen (%)</label>
                    <input
                      type="number"
                      placeholder="e.g. 99"
                      value={vitalsForm.spo2}
                      onChange={e => setVitalsForm(prev => ({ ...prev, spo2: e.target.value }))}
                      className="w-full px-3 py-2 bg-gray-50 border border-border rounded-xl text-xs font-medium text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-foreground block mb-1">Resp. Rate (/min)</label>
                    <input
                      type="number"
                      placeholder="e.g. 18"
                      value={vitalsForm.respiratoryRate}
                      onChange={e => setVitalsForm(prev => ({ ...prev, respiratoryRate: e.target.value }))}
                      className="w-full px-3 py-2 bg-gray-50 border border-border rounded-xl text-xs font-medium text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-foreground block mb-1">Weight (kg)</label>
                    <input
                      type="number"
                      step="0.5"
                      placeholder="e.g. 68"
                      value={vitalsForm.weightKg}
                      onChange={e => setVitalsForm(prev => ({ ...prev, weightKg: e.target.value }))}
                      className="w-full px-3 py-2 bg-gray-50 border border-border rounded-xl text-xs font-medium text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-foreground block mb-1">Height (cm)</label>
                    <input
                      type="number"
                      placeholder="e.g. 172"
                      value={vitalsForm.heightCm}
                      onChange={e => setVitalsForm(prev => ({ ...prev, heightCm: e.target.value }))}
                      className="w-full px-3 py-2 bg-gray-50 border border-border rounded-xl text-xs font-medium text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-border mt-1">
                  <button
                    type="button"
                    onClick={() => setIsVitalsModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-muted hover:text-foreground hover:bg-gray-100 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingVitals}
                    className="px-5 py-2 rounded-xl text-xs font-bold bg-primary text-white hover:bg-blue-700 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    {isSavingVitals ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : null}
                    <span>Save Vitals</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Uploaded Report Preview Modal */}
      <AnimatePresence>
        {reportPreviewUrl && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="bg-surface rounded-2xl p-4 sm:p-5 max-w-3xl w-full shadow-2xl border border-border flex flex-col gap-3 max-h-[90vh]"
            >
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <FileCheck className="w-4 h-4 text-teal-600" />
                  <h3 className="text-sm sm:text-base font-bold text-foreground">Uploaded Diagnostic Report</h3>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={reportPreviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 text-[#1B5DF1] hover:bg-blue-100 text-xs font-bold transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Tab</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setReportPreviewUrl(null)}
                    className="p-1.5 rounded-lg text-muted hover:text-foreground hover:bg-gray-100 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-[340px] max-h-[70vh] overflow-auto rounded-xl border border-border bg-gray-50 dark:bg-slate-900 flex items-center justify-center p-2">
                {reportLoadFailed ? (
                  <div className="p-6 text-center max-w-md flex flex-col items-center gap-2.5">
                    <AlertCircle className="w-9 h-9 text-amber-500" />
                    <p className="text-sm font-bold text-foreground">Report File Not Found in Storage</p>
                    <p className="text-xs text-muted leading-relaxed">
                      This file is not present on the local server disk or Supabase Storage bucket yet. If it was uploaded on the production server, run <code className="px-1 py-0.5 bg-gray-200 dark:bg-slate-800 rounded">npm run storage:migrate</code> in the backend or re-upload the report.
                    </p>
                  </div>
                ) : reportPreviewUrl.toLowerCase().includes('.pdf') || reportPreviewUrl.toLowerCase().includes('.html') ? (
                  <iframe
                    src={reportPreviewUrl}
                    sandbox="allow-same-origin allow-popups"
                    className="w-full h-[65vh] border-none rounded-lg bg-white"
                    title="Uploaded Diagnostic Report Preview"
                  />
                ) : (
                  <img
                    src={reportPreviewUrl}
                    alt="Uploaded Diagnostic Report"
                    className="max-w-full max-h-[65vh] object-contain rounded-lg"
                    onError={() => setReportLoadFailed(true)}
                  />
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <HospitalCallModal
        isOpen={isCallModalOpen}
        onClose={() => setIsCallModalOpen(false)}
        bookingId={patient.fullId || patient.id}
        patientName={patient.name}
        patientPhone={patient.phone}
        bookingType={
          patient.recordType === 'HOME_NURSING'
            ? 'NURSING'
            : patient.recordType === 'HOME_SAMPLE'
              ? 'HOME_SAMPLE'
              : patient.recordType === 'LAB'
                ? 'LAB_WALK_IN'
                : patient.recordType === 'VIDEO'
                  ? 'VIDEO'
                  : 'OP'
        }
      />

    </div>
  )
}
