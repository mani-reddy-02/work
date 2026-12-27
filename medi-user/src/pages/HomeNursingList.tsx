import { useState, useMemo, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Search,
  Building,
  Building2,
  Star,
  CheckCircle,
  Activity,
  Users,
  FileText,
  Stethoscope,
  Syringe,
  Clock,
  MapPin,
  Smartphone,
  User,
  Home,
  ClipboardList,
  CheckSquare,
  CreditCard,
  AlertCircle,
  Loader2,
  Calendar,
  Heart,
  FileCheck,
  ChevronRight,
  Check,
  Plus
} from 'lucide-react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import HowItWorks from '../components/HowItWorks';
import { useProfile } from '../lib/profile';
import {
  homeNursingApi,
  type NursingServiceRecord,
  type NursingProviderRecord,
  type NurseRecord,
  type NursingSlot,
} from '../lib/homeNursingApi';
import { profileApi } from '../lib/profileApi';
import { paymentApi } from '../services/paymentService';
import PrePaymentReviewsSummary from '../components/PrePaymentReviewsSummary';
import ProviderReviewsModal from '../components/ProviderReviewsModal';
import { useUIStore } from '../lib/uiStore';
import { scrollToTop } from '../utils/scroll';
import PaymentMethodSelector from '../components/PaymentMethodSelector';
import { getPaymentDisplayInfo, type CheckoutPaymentMethod } from '../lib/paymentDisplay';

const mockHospitals: NursingProviderRecord[] = [];

const mockServices: NursingServiceRecord[] = [];

const homeNursingStepsData = [
  { id: '01', title: 'Customer', desc: 'Customer submits a home nursing request.', icon: User },
  { id: '02', title: 'MediQuee App', desc: 'The request is submitted through the MediQuee app.', icon: Smartphone },
  { id: '03', title: 'Nursing Request', desc: "The customer's nursing requirements are shared with registered hospitals.", icon: FileText },
  { id: '04', title: 'Hospital Receives Request', desc: 'Registered hospitals receive the home nursing request.', icon: Building },
  { id: '05', title: 'Hospital Accepts', desc: 'The hospital reviews and accepts the nursing request.', icon: CheckSquare },
  { id: '06', title: 'Nurse Assigned', desc: 'The hospital arranges a suitable nurse for the patient.', icon: ClipboardList },
  { id: '07', title: 'Nurse Visits Home', desc: "The assigned nurse reaches the patient's home.", icon: Home },
  { id: '08', title: 'Service Completed', desc: 'The requested nursing service is completed.', icon: CheckCircle },
  { id: '09', title: 'Customer Feedback', desc: 'The customer provides feedback about the service.', icon: Star },
  { id: '10', title: 'Payment / Settlement', desc: 'The service payment or settlement is completed.', icon: CreditCard },
];

const getCategoryIcon = (category: string) => {
  switch (category.toLowerCase()) {
    case 'elderly care':
      return Users;
    case 'post-op recovery':
    case 'critical care':
      return Activity;
    case 'clinical procedures':
      return Syringe;
    default:
      return Stethoscope;
  }
};

const getTomorrowDateString = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const HomeNursingList = () => {
  const navigate = useNavigate();
  const { profile, updateProfile } = useProfile();
  const { userLocation, setNearbyRadiusKm } = useUIStore();

  const [savedAddresses, setSavedAddresses] = useState<any[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [isOtherAddress, setIsOtherAddress] = useState(false);
  const [customAddressType, setCustomAddressType] = useState<'Home' | 'Work' | 'Other'>('Home');
  const [saveAddressToProfile, setSaveAddressToProfile] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const handleAddressSelected = (addr: any) => {
    const formatted = [addr.street, addr.city, addr.state, addr.pincode].filter(Boolean).join(', ');
    setPatientDetails((prev) => ({
      ...prev,
      address: formatted,
      city: addr.city || userLocation.city || prev.city || 'Hyderabad',
      pincode: addr.pincode || '',
    }));
  };

  useEffect(() => {
    if (profile?.address) {
      try {
        const parsed = JSON.parse(profile.address);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSavedAddresses(parsed);
          if (!selectedAddressId && !isOtherAddress) {
            setSelectedAddressId(parsed[0].id);
            handleAddressSelected(parsed[0]);
          }
          return;
        }
        if (Array.isArray(parsed)) {
          setSavedAddresses([]);
          setIsOtherAddress(true);
          return;
        }
      } catch {
        const fallbackAddr = [
          {
            id: 'default-1',
            type: 'Home',
            street: profile.address,
            city: userLocation.city || '',
            state: '',
            pincode: '',
          },
        ];
        setSavedAddresses(fallbackAddr);
        if (!selectedAddressId && !isOtherAddress) {
          setSelectedAddressId('default-1');
          handleAddressSelected(fallbackAddr[0]);
        }
        return;
      }
    }
    setSavedAddresses([]);
    setIsOtherAddress(true);
  }, [profile.address]);

  const [viewState, setViewState] = useState<
    'SERVICES' | 'HOSPITALS' | 'FORM' | 'SUMMARY' | 'CONFIRMED'
  >('SERVICES');
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (container) {
      try {
        container.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      } catch {
        container.scrollTop = 0;
      }
      container.scrollTop = 0;
    }
    scrollToTop();
  }, [viewState]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('All Services');

  // Real data state
  const [services, setServices] = useState<NursingServiceRecord[]>(mockServices);
  const [categories, setCategories] = useState<string[]>([
    'All Services',
    'General Care',
    'Elderly Care',
    'Post-Op Recovery',
    'Clinical Procedures',
  ]);
  const [hospitals, setHospitals] = useState<NursingProviderRecord[]>(mockHospitals);
  const [availableSlots, setAvailableSlots] = useState<NursingSlot[]>([]);
  const [availableDates, setAvailableDates] = useState<{ label: string; date: string }[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);

  const [selectedHospital, setSelectedHospital] = useState<any>(null);
  const [selectedService, setSelectedService] = useState<any>(null);
  const [reviewModalHospital, setReviewModalHospital] = useState<NursingProviderRecord | null>(null);

  const [searchParams] = useSearchParams();
  const paramPatientName = searchParams.get('patientName');
  const paramPatientPhone = searchParams.get('patientPhone');

  const [patientDetails, setPatientDetails] = useState({
    name: paramPatientName || '',
    phone: paramPatientPhone || '',
    email: '',
    date: getTomorrowDateString(),
    time: '10:00 AM - 12:00 PM',
    address: '',
    city: userLocation.city || 'Hyderabad',
    pincode: '',
    notes: '',
  });

  const [confirmedBooking, setConfirmedBooking] = useState<any>(null);
  const [paymentMethod, setPaymentMethod] = useState<CheckoutPaymentMethod>('ONLINE');

  // 1. Load active services and categories from backend based on user location
  useEffect(() => {
    const fetchServices = async () => {
      try {
        const [servRes, catRes] = await Promise.all([
          homeNursingApi.getServices({
            lat: userLocation.latitude ?? undefined,
            lng: userLocation.longitude ?? undefined,
            radius: userLocation.radiusKm,
            nearbyOnly: true
          }),
          homeNursingApi.getCategories(),
        ]);
        if (servRes.success && servRes.data) {
          setServices(servRes.data);
        } else {
          setServices([]);
        }
        if (catRes.success && catRes.data && catRes.data.length > 0) {
          setCategories(catRes.data);
        }
      } catch (err) {
        setServices([]);
      }
    };

    fetchServices();

    // Prefill profile data if logged in
    profileApi.getProfile().then((res) => {
      if (res.success && res.data) {
        setPatientDetails((prev) => ({
          ...prev,
          name: prev.name || res.data?.name || '',
          phone: prev.phone || res.data?.phone || '',
          email: prev.email || res.data?.email || '',
        }));
      }
    });
  }, []);

  // Filtered services
  const filteredServices = useMemo(() => {
    let list = services;
    if (selectedCategory && selectedCategory !== 'All Services') {
      list = list.filter(
        (s) => (s?.category || '').toLowerCase() === selectedCategory.toLowerCase()
      );
    }
    const q = searchQuery.toLowerCase().trim();
    if (!q) return list;
    return list.filter(
      (s) =>
        (s?.name || (s as any)?.serviceName || (s as any)?.title || '').toLowerCase().includes(q) ||
        (s?.description && typeof s.description === 'string' && s.description.toLowerCase().includes(q)) ||
        (s?.category && typeof s.category === 'string' && s.category.toLowerCase().includes(q))
    );
  }, [services, selectedCategory, searchQuery]);

  // Filtered hospitals
  const filteredHospitals = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return hospitals;
    return hospitals.filter(
      (h) =>
        (h?.hospitalName || h?.name || (h as any)?.title || '').toLowerCase().includes(q) ||
        (h?.location || h?.address || '').toLowerCase().includes(q)
    );
  }, [hospitals, searchQuery]);

  // Handle Select Service -> fetch offering providers
  const handleSelectService = (service: any) => {
    setSelectedService(service);
    setViewState('HOSPITALS');
    setSearchQuery('');

    // Load live hospital offerings from backend based on user location
    homeNursingApi
      .getServiceProviders(service.id, {
        lat: userLocation.latitude ?? undefined,
        lng: userLocation.longitude ?? undefined,
        radius: userLocation.radiusKm,
        nearbyOnly: true
      })
      .then((res) => {
        if (res.success && res.data && res.data.length > 0) {
          setHospitals(res.data);
        } else {
          setHospitals([]);
        }
      })
      .catch(() => {
        setHospitals([]);
      });
  };

  // Handle Select Hospital -> fetch real availability
  const handleSelectHospital = async (hospital: any) => {
    setSelectedHospital(hospital);
    setViewState('FORM');

    if (selectedService?.id && hospital.id) {
      try {
        const availRes = await homeNursingApi.getAvailability(
          selectedService.id,
          hospital.id,
          patientDetails.date
        );
        if (availRes.success && availRes.data) {
          setAvailableSlots(availRes.data.slots);
          setAvailableDates(availRes.data.availableDates);
          const firstAvailable = availRes.data.slots.find((s) => s.available);
          if (firstAvailable) {
            setPatientDetails((prev) => ({ ...prev, time: firstAvailable.slot }));
          }
        }
      } catch (err) {
        // Keep standard default slots
      }
    }
  };

  const handlePatientChange = (e: any) => {
    setPatientDetails((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmitForm = async (e: any) => {
    e.preventDefault();
    setFormError(null);
    setBookingError(null);

    if (!patientDetails.address.trim()) {
      setFormError('Please select or enter a service address.');
      return;
    }

    if (isOtherAddress && saveAddressToProfile && localStorage.getItem('mediquee_token')) {
      const newEntry = {
        id: Date.now().toString(),
        type: customAddressType,
        street: patientDetails.address.trim(),
        city: patientDetails.city.trim() || userLocation.city || '',
        state: '',
        pincode: patientDetails.pincode.trim(),
      };
      const updatedAddresses = [...savedAddresses, newEntry];
      setSavedAddresses(updatedAddresses);
      setSelectedAddressId(newEntry.id);
      setIsOtherAddress(false);
      handleAddressSelected(newEntry);
      try {
        await updateProfile({ address: JSON.stringify(updatedAddresses) });
      } catch {
        // Non-blocking profile save
      }
    }

    setViewState('SUMMARY');
  };

  // Checkout & Booking Creation (Pay Online or Pay at Hospital)
  const handleProceedToPayU = async () => {
    setIsSubmitting(true);
    setBookingError(null);

    const token = localStorage.getItem('mediquee_token');
    if (!token) {
      setIsSubmitting(false);
      setBookingError('Please sign in to your account to complete your home nursing booking.');
      return;
    }

    try {
      const payload = {
        serviceId: selectedService?.id || '',
        hospitalId: selectedHospital?.id || '',
        patientName: patientDetails.name.trim(),
        patientPhone: patientDetails.phone.trim(),
        patientEmail: patientDetails.email.trim() || undefined,
        serviceDate: patientDetails.date,
        timeSlot: patientDetails.time || '10:00 AM - 12:00 PM',
        address: patientDetails.address.trim(),
        city: patientDetails.city.trim() || undefined,
        pincode: patientDetails.pincode.trim() || undefined,
        notes: patientDetails.notes.trim() || undefined,
        paymentMethod: paymentMethod === 'PAY_AT_HOSPITAL' ? 'PAY_AT_HOSPITAL' : 'ONLINE',
      };

      const res = await homeNursingApi.createBooking(payload);

      if (res.success && res.data) {
        const createdBooking = res.data;
        const numPrice = calculatedPriceNumber || 0;

        if (paymentMethod !== 'PAY_AT_HOSPITAL' && numPrice > 0 && createdBooking?.id) {
          await paymentApi.initiatePayment({
            serviceType: 'HOME_NURSING',
            bookingId: createdBooking.id,
            patientName: patientDetails.name.trim(),
            patientPhone: patientDetails.phone.trim(),
            patientEmail: patientDetails.email.trim() || undefined,
            serviceName: `Home Nursing - ${selectedService?.name || 'Healthcare Service'}`,
            onSuccess: () => {
              setConfirmedBooking({ ...createdBooking, paymentStatus: 'PAID', paymentMethod: 'ONLINE' });
              setViewState('CONFIRMED');
              setIsSubmitting(false);
            },
            onFailure: (errMsg) => {
              setBookingError(`Payment failed or cancelled: ${errMsg}. You can retry your online payment below.`);
              setIsSubmitting(false);
            },
          });
          return;
        }

        setConfirmedBooking(createdBooking);
        setViewState('CONFIRMED');
      } else {
        const errorMsg = res.error || 'Failed to complete home nursing booking. Please try again.';
        setBookingError(errorMsg);
      }
    } catch (err: any) {
      const errorMsg = err.message || 'Error communicating with server. Please try again.';
      setBookingError(errorMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const calculatedPriceNumber =
    selectedHospital?.numericPrice ||
    (selectedHospital?.price
      ? Number(String(selectedHospital.price).replace(/[^0-9]/g, ''))
      : 0) ||
    0;

  const formattedDisplayPrice = `₹${calculatedPriceNumber.toLocaleString('en-IN')}`;

  return (
    <div className="flex flex-col h-full bg-slate-50 relative">
      {/* Header */}
      <div className="bg-gradient-to-r from-[#0055ff] to-[#06b6d4] pt-4 pb-6 px-4 text-white rounded-b-3xl shrink-0 shadow-md">
        {!searchFocused && (
          <div className="flex items-center gap-3 mb-6">
            <button
              onClick={() => {
                if (viewState === 'SERVICES') {
                  if (window.history.state && window.history.state.idx > 0) navigate(-1);
                  else navigate('/');
                } else if (viewState === 'HOSPITALS') setViewState('SERVICES');
                else if (viewState === 'FORM') setViewState('HOSPITALS');
                else if (viewState === 'SUMMARY') setViewState('FORM');
                else if (viewState === 'CONFIRMED') setViewState('SERVICES');
              }}
              className="p-1 hover:bg-white/20 rounded-full transition-colors"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <div className="flex-1">
              <h1 className="text-xl font-bold">Home Nursing</h1>
              <p className="text-[11px] text-blue-100 mt-1">
                Get trusted nursing care delivered to your home.
              </p>
            </div>
          </div>
        )}

        {(viewState === 'HOSPITALS' || viewState === 'SERVICES') && (
          <div className="relative max-w-md md:max-w-xl mx-auto">
            {searchFocused ? (
              <button 
                onClick={() => { setSearchFocused(false); setSearchQuery(''); }}
                className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-500 hover:text-slate-800 z-10"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            ) : (
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                <Search className="h-5 w-5 text-slate-400" />
              </div>
            )}
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => setSearchFocused(true)}
              className="block w-full pl-12 pr-4 py-3 border-0 rounded-2xl bg-white text-slate-900 placeholder-slate-400 focus:ring-2 focus:ring-white/50 shadow-lg text-[13px]"
              placeholder={
                viewState === 'SERVICES'
                  ? 'Search for services...'
                  : 'Search by hospital name...'
              }
            />
          </div>
        )}
      </div>

      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto pb-24 px-4 pt-6">
        <div className="max-w-md md:max-w-5xl mx-auto space-y-6">
          {/* VIEW: SERVICES */}
          {viewState === 'SERVICES' && (
            <>
              {!searchFocused && (
                <div className="-mx-4 md:mx-0">
                  <HowItWorks
                    title="How Home Nursing Works"
                    steps={homeNursingStepsData}
                    className="rounded-2xl shadow-sm mb-6"
                  />
                </div>
              )}

              {/* Category Pills */}
              <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-none">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                      selectedCategory === cat
                        ? 'bg-[#0055ff] text-white shadow-sm shadow-blue-500/30'
                        : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <section>
                <h2 className="text-base sm:text-lg md:text-xl font-bold text-slate-900 mb-4">Select Nursing Service</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                  {filteredServices.map((service) => {
                    const ServiceIcon = getCategoryIcon(service.category);
                    return (
                      <div
                        key={service.id}
                        className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex flex-col hover:border-blue-300 transition-colors cursor-pointer"
                        onClick={() => handleSelectService(service)}
                      >
                        <div className="flex items-start gap-3 mb-3">
                          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                            <ServiceIcon className="w-5 h-5" />
                          </div>
                          <div className="flex-1">
                            <h3 className="font-bold text-slate-800 text-[14px]">
                              {service.name || (service as any).serviceName || (service as any).title || 'Nursing Service'}
                            </h3>
                            <div className="flex items-center gap-3 text-[11px] text-slate-500 font-medium mt-1">
                              <span className="flex items-center gap-1">
                                <Clock className="w-3 h-3" /> {service.duration}
                              </span>
                              {service.availableProvidersCount !== undefined && (
                                <span className="text-emerald-600 font-semibold">
                                  {service.availableProvidersCount} Hospital(s) available
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="text-right">
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-500 font-medium leading-relaxed mb-4">
                          {service.description || (service as any).desc}
                        </p>
                        <button
                          onClick={() => handleSelectService(service)}
                          className="w-full mt-auto flex items-center justify-center gap-2 bg-[#0055ff] text-white py-2.5 rounded-xl text-[12px] font-bold hover:bg-blue-600 transition-colors shadow-md shadow-blue-500/20"
                        >
                          Select Service
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {/* VIEW: HOSPITALS */}
          {viewState === 'HOSPITALS' && (
            <section className="animate-in fade-in zoom-in-95 duration-300">
              <h2 className="text-[16px] font-bold text-slate-900 mb-4">
                {searchFocused && !searchQuery.trim()
                  ? 'Popular Hospitals'
                  : 'Select Hospital / Nurse'}
              </h2>
              {!(searchFocused && !searchQuery.trim()) && (
                <p className="text-[12px] text-slate-500 mb-4 font-medium">
                  For <span className="font-bold text-slate-700">{selectedService?.name}</span>
                </p>
              )}

              {isLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-6 h-6 animate-spin text-[#0055ff]" />
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                  {searchQuery.trim() && filteredHospitals.length === 0 ? (
                    <div className="text-center py-8">
                      <p className="text-[14px] text-slate-500 font-bold">
                        No matching hospitals found
                      </p>
                    </div>
                  ) : (
                    filteredHospitals.map((hospital, idx) => (
                      <div
                        key={hospital.id || (hospital as any).hospitalId || `hosp-${idx}`}
                        className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex flex-col gap-3 hover:border-blue-300 cursor-pointer"
                        onClick={() => handleSelectHospital(hospital)}
                      >
                        <div className="flex items-start gap-3">
                          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                            <Building className="w-6 h-6" />
                          </div>
                          <div className="flex-1">
                            <h3 className="font-bold text-slate-800 text-[14px]">
                              {hospital.hospitalName || hospital.name}
                            </h3>
                            <p className="text-[11px] text-slate-500 font-medium flex items-center gap-1 mt-0.5">
                              <MapPin className="w-3 h-3" /> {hospital.location}
                            </p>
                            {hospital.serviceArea && (
                              <p className="text-[10px] text-slate-400 mt-0.5">
                                Covers: {hospital.serviceArea}
                              </p>
                            )}
                          </div>
                          <div className="text-right">
                            {hospital.rating ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setReviewModalHospital(hospital);
                                }}
                                className="flex items-center gap-1 bg-amber-50 hover:bg-amber-100 text-amber-800 px-2 py-1 rounded-md text-xs font-bold justify-end mb-1 border border-amber-200 transition-colors cursor-pointer"
                                title="Click to view hospital reviews"
                              >
                                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                                <span>{Number(hospital.rating).toFixed(1)}</span>
                                {hospital.reviewCount ? (
                                  <span className="text-[10px] text-amber-700 font-medium">({hospital.reviewCount})</span>
                                ) : null}
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-400 font-medium block mb-1">No reviews yet</span>
                            )}
                            <span className="text-[14px] font-black text-[#0055ff]">
                              {hospital.price}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <span className="bg-emerald-50 text-emerald-600 text-[10px] px-2 py-1 rounded-full font-bold flex items-center gap-1">
                            <CheckCircle className="w-3 h-3" /> Registered Hospital
                          </span>
                        </div>

                        <button
                          onClick={() => handleSelectHospital(hospital)}
                          className="w-full mt-2 flex items-center justify-center gap-2 bg-white text-[#0055ff] border-[1.5px] border-[#0055ff]/20 py-2.5 rounded-xl text-[12px] font-bold hover:bg-blue-50 transition-colors"
                        >
                          Select
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>
          )}

          {/* VIEW: FORM */}
          {viewState === 'FORM' && (
            <section className="animate-in fade-in zoom-in-95 duration-300">
              <h2 className="text-[18px] font-black text-slate-900 mb-1">Patient Details & Date</h2>
              <p className="text-[12px] text-slate-500 font-medium mb-6">
                Please provide the required details for the home nursing service.
              </p>

              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 mb-6">
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide mb-1">Selected Service</p>
                <p className="text-[14px] font-black text-slate-800">{selectedService?.name}</p>
                <div className="flex items-center gap-2 mt-2">
                  <Building2 className="w-4 h-4 text-slate-400" />
                  <p className="text-[12px] font-bold text-slate-600">
                    {selectedHospital?.hospitalName || selectedHospital?.name}
                  </p>
                </div>
                <div className="mt-3 inline-flex px-2 py-1 bg-blue-50 text-blue-700 rounded-md font-bold text-[12px]">
                  {formattedDisplayPrice}
                </div>
              </div>


              <form onSubmit={handleSubmitForm} className="space-y-6">
                
                <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-4">
                  <div className="flex items-center gap-2 border-b border-slate-50 pb-3 mb-2">
                    <User className="w-4 h-4 text-blue-600" />
                    <h3 className="text-[13px] font-bold text-slate-800">Personal Information</h3>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                      Patient Name *
                    </label>
                    <input
                      name="name"
                      value={patientDetails.name}
                      onChange={handlePatientChange}
                      required
                      type="text"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-[13px] font-medium text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                      placeholder="Enter patient name"
                    />
                  </div>
                </div>
                <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-4">
                  <div className="flex items-center gap-2 border-b border-slate-50 pb-3 mb-2">
                    <Calendar className="w-4 h-4 text-blue-600" />
                    <h3 className="text-[13px] font-bold text-slate-800">Date & Time</h3>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                        Preferred Date *
                      </label>
                      <input
                        name="date"
                        value={patientDetails.date}
                        onChange={handlePatientChange}
                        required
                        type="date"
                        min={new Date().toISOString().split('T')[0]}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-[13px] font-medium text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                        Preferred Time *
                      </label>
                      <input
                        name="time"
                        value={patientDetails.time}
                        onChange={handlePatientChange}
                        required
                        type="text"
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-[13px] font-medium text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                        placeholder="e.g. 10:00 AM - 12:00 PM"
                      />
                    </div>
                  </div>

                  {/* Available Slots Pills (if loaded) */}
                  {availableSlots.filter(s => s.available).length > 0 && (
                    <div className="pt-2">
                      <label className="block text-[11px] font-bold text-slate-700 mb-2">
                        Available Shift Slots
                      </label>
                      <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
                        {availableSlots.filter(s => s.available).map((s) => (
                          <button
                            key={s.slot}
                            type="button"
                            onClick={() => setPatientDetails((p) => ({ ...p, time: s.slot }))}
                            className={`px-2 py-3 rounded-xl text-[12px] font-bold border transition-all duration-200 flex items-center justify-center ${
                              patientDetails.time === s.slot
                                ? 'bg-blue-50 border-[#0055ff] text-[#0055ff] shadow-sm ring-1 ring-blue-600'
                                : 'bg-white border-slate-200 text-slate-700 hover:border-blue-300 hover:bg-slate-50'
                            }`}
                          >
                            {s.slot}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-50 pb-3 mb-2 gap-2">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-blue-600" />
                      <h3 className="text-[13px] font-bold text-slate-800">Service Address Setting</h3>
                    </div>
                    <Link
                      to="/profile/addresses"
                      className="text-[11px] font-bold text-blue-600 hover:text-blue-700 hover:underline"
                    >
                      Manage Saved
                    </Link>
                  </div>

                  {formError && (
                    <div className="bg-rose-50 border border-rose-200 text-rose-700 px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                    {savedAddresses.map((addr) => (
                      <div
                        key={addr.id}
                        onClick={() => {
                          setSelectedAddressId(addr.id);
                          setIsOtherAddress(false);
                          setFormError(null);
                          handleAddressSelected(addr);
                        }}
                        className={`p-4 rounded-xl border cursor-pointer transition-all ${
                          selectedAddressId === addr.id && !isOtherAddress
                            ? 'border-blue-500 bg-blue-50/50 shadow-sm'
                            : 'border-slate-200 hover:border-blue-300'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div className="mt-0.5">
                            {selectedAddressId === addr.id && !isOtherAddress ? (
                              <div className="w-4 h-4 rounded-full bg-blue-500 text-white flex items-center justify-center">
                                <Check className="w-3 h-3" />
                              </div>
                            ) : (
                              <div className="w-4 h-4 rounded-full border-2 border-slate-300" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-[13px] font-bold text-slate-900">{addr.type}</h4>
                            <p className="text-[12px] text-slate-600 mt-1 break-words">{addr.street}</p>
                            {(addr.city || addr.state || addr.pincode) && (
                              <p className="text-[12px] text-slate-600">
                                {[addr.city, addr.state, addr.pincode].filter(Boolean).join(', ')}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}

                    <div
                      onClick={() => {
                        setSelectedAddressId(null);
                        setIsOtherAddress(true);
                        setFormError(null);
                        setPatientDetails((p) => ({
                          ...p,
                          address: '',
                          city: userLocation.city || p.city || 'Hyderabad',
                          pincode: '',
                        }));
                      }}
                      className={`p-4 rounded-xl border cursor-pointer transition-all flex items-center gap-3 ${
                        isOtherAddress
                          ? 'border-blue-500 bg-blue-50/50 shadow-sm'
                          : 'border-slate-200 hover:border-blue-300'
                      }`}
                    >
                      <div className="mt-0.5">
                        {isOtherAddress ? (
                          <div className="w-4 h-4 rounded-full bg-blue-500 text-white flex items-center justify-center">
                            <Check className="w-3 h-3" />
                          </div>
                        ) : (
                          <Plus className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                      <span className="text-[13px] font-bold text-slate-700">
                        {savedAddresses.length === 0 ? 'Add Address' : 'Use Other Address'}
                      </span>
                    </div>
                  </div>

                  {isOtherAddress && (
                    <div className="pt-3 border-t border-slate-100 space-y-3">
                      <div>
                        <span className="block text-[11px] font-bold text-slate-700 mb-1.5">Address Label</span>
                        <div className="flex items-center gap-2">
                          {(['Home', 'Work', 'Other'] as const).map((label) => (
                            <button
                              key={label}
                              type="button"
                              onClick={() => setCustomAddressType(label)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                customAddressType === label
                                  ? 'bg-blue-50 border-blue-500 text-blue-700'
                                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                          Full Address *
                        </label>
                        <textarea
                          name="address"
                          value={patientDetails.address}
                          onChange={handlePatientChange}
                          required
                          rows={2}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-[13px] font-medium text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none resize-none transition-all"
                          placeholder="Enter full address"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                            City *
                          </label>
                          <input
                            name="city"
                            value={patientDetails.city}
                            onChange={handlePatientChange}
                            required
                            type="text"
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-[13px] font-medium text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                            placeholder="Enter city"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                            Pincode
                          </label>
                          <input
                            name="pincode"
                            value={patientDetails.pincode}
                            onChange={handlePatientChange}
                            type="text"
                            maxLength={10}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-[13px] font-medium text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                            placeholder="6-digit pincode"
                          />
                        </div>
                      </div>

                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer pt-0.5">
                        <input
                          type="checkbox"
                          checked={saveAddressToProfile}
                          onChange={(e) => setSaveAddressToProfile(e.target.checked)}
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span>Save this address to my profile for future bookings</span>
                      </label>
                    </div>
                  )}
                </div>

                <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-4">
                  <div className="flex items-center gap-2 border-b border-slate-50 pb-3 mb-2">
                    <MapPin className="w-4 h-4 text-blue-600" />
                    <h3 className="text-[13px] font-bold text-slate-800">Contact Details</h3>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                      Phone Number *
                    </label>
                    <input
                      name="phone"
                      value={patientDetails.phone}
                      onChange={handlePatientChange}
                      required
                      type="tel"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-[13px] font-medium text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                      placeholder="Enter phone number"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                      Additional Requirements
                    </label>
                    <textarea
                      name="notes"
                      value={patientDetails.notes}
                      onChange={handlePatientChange}
                      rows={2}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-[13px] font-medium text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none resize-none transition-all"
                      placeholder="Any specific needs..."
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="w-full flex items-center justify-center bg-[#0055ff] text-white py-3.5 rounded-xl text-[13px] font-bold hover:bg-blue-600 transition-all shadow-lg shadow-blue-500/30"
                  >
                    Proceed to Summary
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewState('SERVICES')}
                    className="w-full mt-3 flex items-center justify-center bg-white text-slate-700 border border-slate-200 py-3.5 rounded-xl text-[13px] font-bold hover:bg-slate-50 transition-all"
                  >
                    Back to Services
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* VIEW: SUMMARY */}
          {viewState === 'SUMMARY' && (
            <section className="animate-in fade-in zoom-in-95 duration-300">
              <h2 className="text-[18px] font-black text-slate-900 mb-4">Review Your Booking</h2>

              {bookingError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 p-4 rounded-xl text-[13px] font-medium mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                    <span className="leading-snug">{bookingError}</span>
                  </div>
                  {(!localStorage.getItem('mediquee_token') ||
                    bookingError.toLowerCase().includes('sign in') ||
                    bookingError.toLowerCase().includes('log in') ||
                    bookingError.toLowerCase().includes('authentication')) && (
                    <button
                      type="button"
                      onClick={() => navigate('/login', { state: { from: '/services/home-nursing' } })}
                      className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold shrink-0 transition-colors cursor-pointer self-start sm:self-auto"
                    >
                      Sign In Now
                    </button>
                  )}
                </div>
              )}

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm mb-5 overflow-hidden">
                <div className="p-5 bg-slate-50/50 border-b border-slate-100 flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                    <Heart className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-[11px] font-bold text-slate-400 mb-0.5 tracking-wide uppercase">Nursing Service</p>
                    <p className="text-[14px] font-black text-slate-900">{selectedService?.name}</p>
                  </div>
                </div>

                <div className="p-5 space-y-5">
                  <div className="flex items-start gap-3">
                    <Building2 className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[11px] font-bold text-slate-400 mb-0.5 tracking-wide uppercase">Hospital / Provider</p>
                      <p className="text-[13px] font-bold text-slate-800">
                        {selectedHospital?.hospitalName || selectedHospital?.name}
                      </p>
                    </div>
                  </div>
                  
                  <div className="flex items-start gap-3">
                    <Calendar className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[11px] font-bold text-slate-400 mb-0.5 tracking-wide uppercase">Date & Time</p>
                      <p className="text-[13px] font-bold text-slate-800">
                        {patientDetails.date || 'Not set'} <span className="text-slate-300 mx-1">•</span> {patientDetails.time || 'Not set'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <User className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[11px] font-bold text-slate-400 mb-0.5 tracking-wide uppercase">Patient</p>
                      <p className="text-[13px] font-bold text-slate-800">
                        {patientDetails.name || 'Not set'}
                      </p>
                      <p className="text-[11px] font-medium text-slate-500 mt-0.5">+91 {patientDetails.phone}</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                    <MapPin className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <p className="text-[11px] font-bold text-slate-500 tracking-wide uppercase">Care Location</p>
                        <button
                          type="button"
                          onClick={() => setViewState('FORM')}
                          className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                        >
                          Change Address
                        </button>
                      </div>
                      <p className="text-[12px] font-bold text-slate-800 leading-snug">
                        {patientDetails.address || 'Not set'}
                      </p>
                      {(patientDetails.city || patientDetails.pincode) && (
                        <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                          {[patientDetails.city, patientDetails.pincode].filter(Boolean).join(' - ')}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Provider Reviews & Ratings Section (Pre-Payment Review Stage) */}
              {selectedHospital && (
                <div className="mb-5">
                  <PrePaymentReviewsSummary
                    targetType="HOSPITAL"
                    targetId={selectedHospital.id}
                    providerName={selectedHospital.hospitalName || selectedHospital.name}
                    rating={selectedHospital.rating}
                    reviewCount={selectedHospital.reviewCount}
                    defaultVisibleCount={2}
                  />
                </div>
              )}

              {/* Payment Method Selector */}
              <div className="mb-5">
                <PaymentMethodSelector
                  value={paymentMethod}
                  onChange={setPaymentMethod}
                  amount={calculatedPriceNumber}
                  disabled={isSubmitting}
                  payAtHospitalDescription="Pay directly via Cash or UPI during the home nursing visit or at hospital counter."
                />
              </div>

              {/* Price Breakdown */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm mb-5 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-24 h-24 bg-blue-50 rounded-bl-full -mr-4 -mt-4 opacity-50 pointer-events-none"></div>
                <h3 className="font-black text-slate-900 text-[14px] mb-4 flex items-center gap-2 relative z-10">
                  <FileCheck className="w-4 h-4 text-blue-600" /> Payment Summary
                </h3>
                <div className="space-y-3 relative z-10">
                  <div className="flex justify-between items-center text-[13px]">
                    <span className="font-medium text-slate-600">Service Fee</span>
                    <span className="font-bold text-slate-800">{formattedDisplayPrice}</span>
                  </div>
                  <div className="h-[1px] w-full border-t border-dashed border-slate-200 my-2"></div>
                  <div className="flex justify-between items-end">
                    <div>
                      <span className="block text-[11px] font-bold text-slate-400 mb-0.5 uppercase tracking-wide">
                        {paymentMethod === 'PAY_AT_HOSPITAL' ? 'Payable at Hospital / Visit' : 'Total Payable'}
                      </span>
                    </div>
                    <span className="text-blue-600 font-black text-[20px] tracking-tight">{formattedDisplayPrice}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleProceedToPayU}
                  className="w-full flex items-center justify-center gap-2 bg-[#0055ff] text-white py-3.5 rounded-xl text-[13px] font-bold hover:bg-blue-600 transition-all shadow-lg shadow-blue-500/30 disabled:opacity-60 cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {paymentMethod === 'PAY_AT_HOSPITAL'
                          ? 'Confirming Booking...'
                          : 'Redirecting to Payment...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <CreditCard className="w-4 h-4" />
                      <span>
                        {paymentMethod === 'PAY_AT_HOSPITAL' && calculatedPriceNumber > 0
                          ? `Confirm Booking (Pay at Hospital ${formattedDisplayPrice})`
                          : calculatedPriceNumber > 0
                          ? `Confirm & Pay Online (${formattedDisplayPrice})`
                          : 'Confirm Booking'}
                      </span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setViewState('FORM')}
                  className="w-full flex items-center justify-center bg-white text-slate-700 border border-slate-200 py-3.5 rounded-xl text-[13px] font-bold hover:bg-slate-50 transition-all disabled:opacity-60 cursor-pointer"
                >
                  Back / Edit Details
                </button>
              </div>
            </section>
          )}

          {/* VIEW: CONFIRMED */}
          {viewState === 'CONFIRMED' && (
            <section className="animate-in fade-in zoom-in-95 duration-300 text-center pt-4">
              <div className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-5 border-4 border-white shadow-sm">
                <CheckCircle className="w-10 h-10 text-emerald-600" />
              </div>
              <h2 className="text-[20px] font-black text-slate-900 mb-2">Booking Confirmed</h2>
              <p className="text-[12px] text-slate-500 font-medium mb-6">
                Your home nursing service has been successfully booked.
              </p>

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm text-left mb-6">
                <div className="flex justify-between items-center pb-3 border-b border-slate-100 mb-3">
                  <span className="text-[11px] font-bold text-slate-500">Booking ID</span>
                  <span className="text-[13px] font-black text-slate-900">
                    {confirmedBooking?.bookingNumber || 'MQ-HN-001'}
                  </span>
                </div>
                <div className="flex justify-between items-center pb-3 border-b border-slate-100 mb-3">
                  <span className="text-[11px] font-bold text-slate-500">Service</span>
                  <span className="text-[13px] font-bold text-slate-800">
                    {selectedService?.name}
                  </span>
                </div>
                <div className="flex justify-between items-center pb-3 border-b border-slate-100 mb-3">
                  <span className="text-[11px] font-bold text-slate-500">Hospital</span>
                  <span className="text-[13px] font-bold text-slate-800">
                    {confirmedBooking?.hospitalName ||
                      selectedHospital?.hospitalName ||
                      selectedHospital?.name}
                  </span>
                </div>
                <div className="flex justify-between items-center pb-3 border-b border-slate-100 mb-3">
                  <span className="text-[11px] font-bold text-slate-500">Patient</span>
                  <span className="text-[13px] font-bold text-slate-800">
                    {patientDetails.name}
                  </span>
                </div>
                <div className="flex justify-between items-center pb-3 border-b border-slate-100 mb-3">
                  <span className="text-[11px] font-bold text-slate-500">Date & Time</span>
                  <span className="text-[13px] font-bold text-slate-800">
                    {patientDetails.date}, {patientDetails.time}
                  </span>
                </div>
                {(() => {
                  const pInfo = getPaymentDisplayInfo({
                    paymentMethod: confirmedBooking?.paymentMethod || paymentMethod,
                    paymentStatus: confirmedBooking?.paymentStatus,
                    amount: confirmedBooking?.totalAmount ?? calculatedPriceNumber,
                    status: confirmedBooking?.status,
                  });
                  return (
                    <div className="flex justify-between items-center pb-3 border-b border-slate-100 mb-3">
                      <span className="text-[11px] font-bold text-slate-500">Payment Status</span>
                      <span className={`px-2 py-1 rounded-md text-[10px] font-bold ${pInfo.badgeClass}`}>
                        {pInfo.detailLabel}
                      </span>
                    </div>
                  );
                })()}
                <div className="flex justify-between items-center">
                  <span className="text-[11px] font-bold text-slate-500">Amount</span>
                  <span className="text-[15px] font-black text-blue-600">
                    {formattedDisplayPrice}
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                {confirmedBooking?.id && (
                  <button
                    onClick={() => navigate(`/booking/${confirmedBooking.id}`)}
                    className="w-full flex items-center justify-center bg-[#0055ff] text-white py-3.5 rounded-xl text-[13px] font-bold hover:bg-blue-600 transition-colors shadow-lg shadow-blue-500/30"
                  >
                    View Booking Details
                  </button>
                )}
                <button
                  onClick={() => navigate('/my-bookings')}
                  className="w-full flex items-center justify-center bg-blue-50 text-[#0055ff] py-3.5 rounded-xl text-[13px] font-bold hover:bg-blue-100 transition-colors"
                >
                  Go to My Bookings
                </button>
                <button
                  onClick={() => navigate('/?bookingSuccess=true')}
                  className="w-full flex items-center justify-center bg-white text-slate-700 border border-slate-200 py-3.5 rounded-xl text-[13px] font-bold hover:bg-slate-50 transition-colors"
                >
                  Back to Home
                </button>
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Provider Reviews Modal */}
      {reviewModalHospital && (
        <ProviderReviewsModal
          isOpen={!!reviewModalHospital}
          onClose={() => setReviewModalHospital(null)}
          targetType="HOSPITAL"
          targetId={reviewModalHospital.id}
          providerName={reviewModalHospital.hospitalName || reviewModalHospital.name || 'Hospital'}
          onSelectProvider={() => {
            handleSelectHospital(reviewModalHospital);
            setReviewModalHospital(null);
          }}
        />
      )}
    </div>
  );
};

export default HomeNursingList;
