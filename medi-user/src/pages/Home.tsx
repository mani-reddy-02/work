import { Link, useNavigate, useLocation } from 'react-router-dom';

import { 

  Hospital, Stethoscope, Shield, Home as HomeIcon, 

  TestTube, Activity, Plus, Minus, Bot, Sparkles,

  ChevronRight, CheckCircle2

} from 'lucide-react';

import React, { useState, useEffect } from 'react';

import UpcomingBookingTile from '../components/UpcomingBookingTile';

import { useNotifications } from '../lib/notifications';

import { opAppointmentApi } from '../lib/opAppointmentApi';

import { getDiseaseIconUrl } from '../utils/diseaseIcons';

import { getDepartmentImageUrl } from '../utils/departmentImages';

import PosterCarousel from '../components/PosterCarousel';

import { departmentApi, type DepartmentRecord } from '../lib/hospitalApi';

import { useUIStore } from '../lib/uiStore';

import SEOHead from '../components/SEOHead';



const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';



const FALLBACK_SPECIALISTS = [

  { id: '1', name: 'General Physician', icon: 'Stethoscope', image: '/departments-images/general-medicine.png' },

  { id: '2', name: 'Pediatrics', icon: 'Smile', image: '/departments-images/pediatrics.png' },

  { id: '3', name: 'Cardiology', icon: 'Heart', image: '/departments-images/cardiology.png' },

  { id: '4', name: 'Dermatology', icon: 'Sparkles', image: '/departments-images/dermatology.png' },

  { id: '5', name: 'Neurology', icon: 'Activity', image: '/departments-images/neurology.png' },

  { id: '6', name: 'Orthopedics', icon: 'Shield', image: '/departments-images/orthopedics.png' }

].map((s, idx) => ({

  ...s,

  bg: ['bg-red-50', 'bg-yellow-50', 'bg-blue-50', 'bg-green-50', 'bg-purple-50', 'bg-orange-50'][idx % 6]

}));



const Home = () => {

  const navigate = useNavigate();

  const [expandedFaq, setExpandedFaq] = useState<number | null>(null);

  const { notifications, markAsRead } = useNotifications();

  const location = useLocation();





  const [topSpecialists, setTopSpecialists] = useState<any[]>(FALLBACK_SPECIALISTS);

  const [commonDiseases, setCommonDiseases] = useState<any[]>([]);

  const [isSpecialistsLoading, setIsSpecialistsLoading] = useState(false);

  const [specialistsError, setSpecialistsError] = useState(false);



  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);

  const [isDepartmentsLoading, setIsDepartmentsLoading] = useState(true);

  const { userLocation } = useUIStore();



  const [showBookingPopup, setShowBookingPopup] = useState(false);

  const [bookingData, setBookingData] = useState<any>(null);

  const [hasUpcomingBooking, setHasUpcomingBooking] = useState(false);



  useEffect(() => {

    let mounted = true;
    setIsDepartmentsLoading(true);

    departmentApi.getDepartments({
      hasDoctors: true,
      lat: userLocation.latitude ?? undefined,
      lng: userLocation.longitude ?? undefined,
      radius: userLocation.radiusKm,
      nearbyOnly: userLocation.latitude != null,
    })

      .then((res) => {

        if (!mounted) return;

        if (res.success && Array.isArray(res.data)) {

          // Display only departments actually configured and supported by eligible doctors, grouped by clinical department

          const withDocs = res.data.filter((d: any) => (d.doctorCount ?? 0) > 0);

          const groupedMap = new Map<string, any>();

          for (const d of withDocs) {

            const cleanName = (d.name || '').replace(/\s*\(?\btest\b\)?/gi, '').replace(/\s*-\s*test\b/gi, '').replace(/\s+/g, ' ').trim();

            const key = (cleanName || d.name).toLowerCase();

            const existing = groupedMap.get(key);
            if (!existing) {

              groupedMap.set(key, { ...d, name: cleanName || d.name, hospitalName: undefined });

            } else {
              existing.doctorCount = (existing.doctorCount ?? 0) + (d.doctorCount ?? 0);
              if (d.distance != null && (existing.distance == null || d.distance < existing.distance)) {
                existing.distance = d.distance;
                existing.distanceText = d.distanceText;
              }
            }

          }

          setDepartments(Array.from(groupedMap.values()));

        } else {

          setDepartments([]);

        }

      })

      .catch(() => {

        if (mounted) setDepartments([]);

      })

      .finally(() => {

        if (mounted) setIsDepartmentsLoading(false);

      });

    return () => { mounted = false; };

  }, [userLocation.latitude, userLocation.longitude, userLocation.radiusKm]);



  useEffect(() => {

    let mounted = true;



    opAppointmentApi.fetchDiseases(undefined, undefined, {
      lat: userLocation.latitude ?? undefined,
      lng: userLocation.longitude ?? undefined,
      radius: userLocation.radiusKm,
      nearbyOnly: userLocation.latitude != null
    }).then((res) => {

      if (mounted) {

        if (res.success && res.data) {

          if (res.data.categorical && res.data.categorical.length > 0) {

            const categorical = res.data.categorical.slice(0, 6).map((s: any, idx: number) => ({

              ...s,

              image: getDepartmentImageUrl(s.name, s.icon),

              bg: ['bg-red-50', 'bg-yellow-50', 'bg-blue-50', 'bg-green-50', 'bg-purple-50', 'bg-orange-50'][idx % 6]

            }));

            setTopSpecialists(categorical);

          } else {

            setTopSpecialists([]);

          }

          

          if (res.data.general && res.data.general.length > 0) {

            const general = res.data.general.slice(0, 8).map((d: any, idx: number) => ({

              ...d,

              image: getDiseaseIconUrl(d.name, d.icon),

              bg: ['bg-pink-50', 'bg-cyan-50', 'bg-indigo-50', 'bg-teal-50', 'bg-rose-50', 'bg-sky-50', 'bg-emerald-50', 'bg-amber-50'][idx % 8]

            }));

            setCommonDiseases(general);

          } else {

            setCommonDiseases([]);

          }

          setSpecialistsError(false);

        } else {

          setTopSpecialists([]);

          setCommonDiseases([]);

          setSpecialistsError(false);

        }

        setIsSpecialistsLoading(false);

      }

    }).catch(() => {

      if (mounted) {

        setTopSpecialists([]);

        setCommonDiseases([]);

        setSpecialistsError(false);

        setIsSpecialistsLoading(false);

      }

    });

    return () => { mounted = false; };

  }, [userLocation.latitude, userLocation.longitude, userLocation.radiusKm]);



  const handleUpcomingBookingLoad = (hasBooking: boolean, data?: any) => {

    setHasUpcomingBooking(hasBooking);

  };



  useEffect(() => {

    // Check for real-time BOOKING_CONFIRMED notifications

    const recentBookingNotification = notifications.find(n => 

      n.type === 'BOOKING_CONFIRMED' && 

      !n.read && 

      (new Date().getTime() - new Date(n.createdAt).getTime() < 60000) // Within last 60 seconds

    );



    if (recentBookingNotification) {

      setBookingData({

        serviceType: recentBookingNotification.metadata?.type === 'VIDEO' ? 'Video Consultation' : 

                     recentBookingNotification.metadata?.type === 'OP' ? 'OP Consultation' : 

                     recentBookingNotification.metadata?.type === 'LAB' ? 'Lab Test' : 

                     recentBookingNotification.metadata?.type === 'HOME_SAMPLE' ? 'Home Sample Collection' : 'Home Nursing',

        message: recentBookingNotification.message,

        bookingId: recentBookingNotification.metadata?.bookingId,

        notificationId: recentBookingNotification.id

      });

      setShowBookingPopup(true);

      

      const timer = setTimeout(() => {

        setShowBookingPopup(false);

        markAsRead(recentBookingNotification.id);

      }, 5000);

      return () => clearTimeout(timer);

    }

  }, [notifications]);



  const toggleFaq = (index: number) => {

    setExpandedFaq(expandedFaq === index ? null : index);

  };



  // Poster logic moved to PosterCarousel





  const FALLBACK_FAQS = [

    { q: 'How do I book a video consultation?', a: 'Choose Video Consultation, select a doctor, choose an available slot and confirm your consultation.' },

    { q: 'Are lab samples collected from home?', a: 'Home sample collection can be selected where the service is available.' },

    { q: 'How does cashless insurance work?', a: 'Cashless treatment is available at eligible network hospitals according to the applicable insurance policy terms.' }

  ];



  const [faqs, setFaqs] = useState<{ q: string; a: string }[]>(FALLBACK_FAQS);



  useEffect(() => {

    let active = true;

    fetch(`${API_BASE_URL}/faqs`)

      .then(res => res.json())

      .then(data => {

        if (active && data.success && Array.isArray(data.data) && data.data.length > 0) {

          setFaqs(data.data.slice(0, 5).map((item: any) => ({

            q: item.question,

            a: item.answer

          })));

        }

      })

      .catch((err) => {

        console.warn('Could not load dynamic FAQs, using fallbacks:', err);

      });

    return () => { active = false; };

  }, []);



  const medicalOrgSchema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": "https://mediquee.in/#website",
        "name": "MediQuee",
        "alternateName": ["MediQuee Healthcare", "mediquee.in"],
        "url": "https://mediquee.in/"
      },
      {
        "@type": "MedicalOrganization",
        "@id": "https://mediquee.in/#organization",
        "name": "MediQuee",
        "url": "https://mediquee.in/",
        "logo": {
          "@type": "ImageObject",
          "url": "https://mediquee.in/favicon.png",
          "width": 192,
          "height": 192
        },
        "image": "https://mediquee.in/og-image.jpg",
        "sameAs": [
          "https://www.instagram.com/medi.quee/"
        ],
        "description": "MediQuee (mediquee.in) is a digital healthcare platform in India for in-person hospital outpatient (OP) appointments, verified telemedicine video consultations, home nursing care, and diagnostic lab tests.",
        "telephone": "+91-9014535199",
        "email": "mediqueetech@gmail.com",
        "address": {
          "@type": "PostalAddress",
          "streetAddress": "MS NAGAR, Yemmiganur",
          "addressLocality": "Yemmiganur, Kurnool",
          "addressRegion": "Andhra Pradesh",
          "postalCode": "518360",
          "addressCountry": "IN"
        },
        "areaServed": {
          "@type": "Country",
          "name": "India"
        },
        "availableService": [
          {
            "@type": "MedicalTherapy",
            "name": "Hospital Outpatient (OP) Consultations",
            "description": "In-person appointment booking across certified partner hospitals."
          },
          {
            "@type": "MedicalTherapy",
            "name": "Telemedicine Video Consultations",
            "description": "Remote consultations with verified doctors."
          },
          {
            "@type": "MedicalTest",
            "name": "Diagnostic Pathology & Home Sample Collection",
            "description": "Routine blood, urine, and health checkup panels with doorstep phlebotomy."
          },
          {
            "@type": "MedicalTherapy",
            "name": "Home Nursing Care",
            "description": "Post-discharge clinical nursing and elderly attendant services."
          }
        ]
      }
    ]
  };



  const faqSchema = {

    "@context": "https://schema.org",

    "@type": "FAQPage",

    "mainEntity": faqs.map(item => ({

      "@type": "Question",

      "name": item.q,

      "acceptedAnswer": {

        "@type": "Answer",

        "text": item.a

      }

    }))

  };



  return (

    <>

      <SEOHead
        title="MediQuee — Healthcare at Your Doorstep | Online Doctor Consultation & Hospital OP Booking"
        description="MediQuee (mediquee.in) is an Indian digital healthcare platform to book hospital outpatient (OP) appointments, online video consultations with verified doctors, diagnostic lab tests, and home nursing care across Andhra Pradesh & Telangana."
        canonicalUrl="https://mediquee.in/"
        jsonLd={[medicalOrgSchema, faqSchema]}
      />

      <div 
        className={`w-full min-h-full transition-all ${hasUpcomingBooking ? 'pb-32' : 'pb-8'}`}
        style={{
          background: 'linear-gradient(135deg, #F5F8FD 0%, #EDF5FF 45%, #F8FBFF 100%)',
        }}
      >
        <div className="w-full max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-4 sm:space-y-5 overflow-x-hidden relative">



        {/* Semantic Page Title for Search Crawlers and Patients */}

        <header className="pt-1 pb-1">

          <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">

            Hospital Appointments &amp; Doctor Consultations

          </h1>

          <p className="text-xs sm:text-sm text-slate-500 mt-1">

            Book verified outpatient visits, online video consultations, home nursing, and diagnostic lab tests at your doorstep.

          </p>

        </header>



      {/* Booking Success Popup */}

      {showBookingPopup && (

        <div className="fixed bottom-20 left-4 right-4 md:bottom-8 md:left-auto md:w-96 md:right-8 z-50 animate-in slide-in-from-bottom-5 fade-in duration-300">

          <div className="bg-white rounded-2xl p-4 shadow-[0_8px_30px_rgb(0,0,0,0.12)] border border-green-100 flex items-start gap-3 relative">

            <div className="w-10 h-10 rounded-full bg-green-100 flex items-center justify-center shrink-0">

              <CheckCircle2 className="w-6 h-6 text-green-600" />

            </div>

            <div className="flex-1 pr-4">

              <h3 className="text-sm font-bold text-slate-800">

                {bookingData ? `${bookingData.serviceType} Confirmed!` : 'Booking Confirmed!'}

              </h3>

              {bookingData?.message ? (

                <div className="mt-1 space-y-0.5">

                  <p className="text-xs font-medium text-slate-700 leading-snug">{bookingData.message}</p>

                </div>

              ) : (

                <p className="text-xs text-slate-500 mt-0.5">Your booking has been successfully scheduled. Check My Bookings for details.</p>

              )}

              <button 

                onClick={() => navigate('/bookings')}

                className="text-xs font-bold text-blue-600 mt-2 hover:text-blue-700 inline-block"

              >

                View Details

              </button>

            </div>

          </div>

        </div>

      )}

      {/* 1. FIRST LARGE BOOKING CAROUSEL */}

      <PosterCarousel module="HOME" />



      {/* Quick Services */}

      <section>

        <h2 className="text-base sm:text-lg md:text-xl font-bold mb-3 md:mb-4 text-[#172B4D]">Quick Services</h2>

        

        {/* Primary Large Services */}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 mb-3 sm:mb-4">

          <Link to="/specialties?type=hospital-op" className="relative overflow-hidden bg-white rounded-2xl border border-[#E5EDF7] p-4 flex flex-col justify-between h-[120px] sm:h-[135px] hover:border-blue-200 hover:shadow-sm transition-all group">

            <div className="relative z-10">

              <h3 className="font-bold text-[#172B4D] text-base mb-1 group-hover:text-[#1769E0] transition-colors">OP Booking</h3>

              <p className="text-xs text-slate-500 font-medium">Book in-person hospital visits</p>

            </div>

            <div className="absolute bottom-0 right-0 w-16 h-16 bg-blue-50 rounded-tl-full flex items-end justify-end p-3 py-3.5 group-hover:bg-blue-100 transition-colors">

              <Hospital className="w-7 h-7 text-[#1769E0] -mb-0.5 -mr-0.5" />

            </div>

          </Link>

          

          <Link to="/specialties?type=doctor" className="relative overflow-hidden bg-white rounded-2xl border border-[#E5EDF7] p-4 flex flex-col justify-between h-[120px] sm:h-[135px] hover:border-green-200 hover:shadow-sm transition-all group">

            <div className="relative z-10">

              <h3 className="font-bold text-[#172B4D] text-base mb-1 group-hover:text-emerald-600 transition-colors">Video Consultation</h3>

              <p className="text-xs text-slate-500 font-medium">Connect online with verified doctors</p>

            </div>

            <div className="absolute bottom-0 right-0 w-16 h-16 bg-green-50 rounded-tl-full flex items-end justify-end p-3 py-3.5 group-hover:bg-green-100 transition-colors">

              <Stethoscope className="w-7 h-7 text-green-600 -mb-0.5 -mr-0.5" />

            </div>

          </Link>

        </div>



        {/* Secondary Standard Services */}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 md:gap-4">

            <Link to="/services/insurance" className="flex flex-col items-center p-3.5 sm:p-4 bg-white rounded-2xl border border-[#E5EDF7] gap-2 hover:border-cyan-200 hover:shadow-sm transition-all text-center">

              <div className="w-12 h-12 rounded-2xl bg-cyan-50 flex items-center justify-center shrink-0">

                <Shield className="w-6 h-6 text-cyan-600" />

              </div>

              <span className="text-xs font-semibold text-slate-700 leading-tight">Insurances</span>

            </Link>

            <Link to="/services/home-nursing" className="flex flex-col items-center p-3.5 sm:p-4 bg-white rounded-2xl border border-[#E5EDF7] gap-2 hover:border-pink-200 hover:shadow-sm transition-all text-center">

              <div className="w-12 h-12 rounded-2xl bg-pink-50 flex items-center justify-center shrink-0">

                <HomeIcon className="w-6 h-6 text-pink-600" />

              </div>

              <span className="text-xs font-semibold text-slate-700 leading-tight">Home Nursing</span>

            </Link>

            <Link to="/services/lab-tests" className="flex flex-col items-center p-3.5 sm:p-4 bg-white rounded-2xl border border-[#E5EDF7] gap-2 hover:border-indigo-200 hover:shadow-sm transition-all text-center">

              <div className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center shrink-0">

                <TestTube className="w-6 h-6 text-indigo-600" />

              </div>

              <span className="text-xs font-semibold text-slate-700 leading-tight">Lab Tests</span>

            </Link>

            <Link to="/services/home-sample" className="flex flex-col items-center p-3.5 sm:p-4 bg-white rounded-2xl border border-[#E5EDF7] gap-2 hover:border-orange-200 hover:shadow-sm transition-all text-center">

              <div className="w-12 h-12 rounded-2xl bg-orange-50 flex items-center justify-center shrink-0">

                <Activity className="w-6 h-6 text-orange-600" />

              </div>

              <span className="text-xs font-semibold text-slate-700 leading-tight">Home Sample</span>

            </Link>

        </div>

      </section>





      {/* 2. BROWSE DEPARTMENTS — Direct Doctor Booking (Replaces Previous Emergency Tile) */}

      <section>

        <div className="flex items-center justify-between mb-2.5 sm:mb-3">

          <div>

            <h2 className="text-base sm:text-lg md:text-xl font-bold text-[#172B4D]">Browse Departments</h2>

            <p className="text-xs text-slate-500">Direct doctor consultation by clinical specialty</p>

          </div>

          <Link 

            to="/departments" 

            className="text-[11px] text-[#1769E0] font-semibold cursor-pointer hover:underline flex items-center gap-0.5"

          >

            View All <ChevronRight className="w-3.5 h-3.5" />

          </Link>

        </div>



        {isDepartmentsLoading ? (

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 gap-3.5 sm:gap-4 md:gap-5 w-full">

            {[1, 2, 3, 4, 5, 6].map((i) => (

              <div key={i} className="rounded-2xl bg-slate-100 aspect-[1.74/1] animate-pulse" />

            ))}

          </div>

        ) : departments.length > 0 ? (

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 gap-3.5 sm:gap-4 md:gap-5 w-full">

            {departments.slice(0, 6).map((dept) => {

              const imageUrl = getDepartmentImageUrl(dept.name, dept.icon);

              return (

                <Link

                  key={dept.id}

                  to={`/departments?dept=${encodeURIComponent(dept.id)}`}

                  className="rounded-2xl overflow-hidden shadow-xs hover:shadow-sm hover:-translate-y-0.5 transition-all duration-200 group block focus:outline-hidden focus:ring-2 focus:ring-[#1769E0]/20 bg-white border border-[#E5EDF7]"

                >

                  <img 

                    src={imageUrl} 

                    alt={dept.name} 

                    className="w-full h-auto aspect-[1.74/1] object-contain rounded-2xl group-hover:scale-[1.01] transition-transform duration-200" 

                    onError={(e) => {

                      (e.target as HTMLImageElement).src = '/departments-images/general-medicine.png';

                    }}

                  />

                  <span className="sr-only">{dept.name}</span>

                </Link>

              );

            })}

          </div>

        ) : (

          <div className="bg-white rounded-2xl border border-[#E5EDF7] p-5 text-center text-slate-500 text-xs">

            No departments currently configured with active doctors. Check back soon!

          </div>

        )}

      </section>



      <UpcomingBookingTile onLoad={handleUpcomingBookingLoad} />



      {/* Consult Top Specialists */}

      <section>

        <div className="flex items-center justify-between mb-2.5 sm:mb-3">

          <h2 className="text-base sm:text-lg md:text-xl font-bold text-[#172B4D]">Consult Top Specialists</h2>

          <Link 

            to="/specialties?type=doctor" 

            className="text-[11px] text-[#1769E0] font-semibold cursor-pointer hover:underline flex items-center gap-0.5"

          >

            View All <ChevronRight className="w-3.5 h-3.5" />

          </Link>

        </div>

        {isSpecialistsLoading ? (

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 gap-3.5 sm:gap-4 md:gap-5 w-full">

            {[1, 2, 3, 4].map((i) => (

              <div key={i} className="bg-white rounded-2xl border border-[#E5EDF7] p-4 h-32 animate-pulse flex flex-col items-center justify-center">

                <div className="w-12 h-12 bg-slate-200 rounded-2xl mb-2"></div>

                <div className="h-2.5 w-20 bg-slate-200 rounded mb-2"></div>

                <div className="h-2 w-14 bg-slate-200 rounded"></div>

              </div>

            ))}

          </div>

        ) : specialistsError || topSpecialists.length === 0 ? (

          <div className="bg-white rounded-2xl border border-[#E5EDF7] p-6 text-center text-slate-500 text-xs">

            No specialists currently available. Check back later!

          </div>

        ) : (

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 gap-3.5 sm:gap-4 md:gap-5 w-full">

            {topSpecialists.slice(0, 4).map((specialist) => (

              <Link 

                key={specialist.id} 

                to={`/specialties?type=doctor&category=${encodeURIComponent(specialist.name)}`} 

                className="bg-white rounded-2xl border border-[#E5EDF7] p-4 sm:p-5 flex flex-col items-center text-center shadow-xs hover:shadow-sm hover:-translate-y-0.5 transition-all duration-200 group focus:outline-hidden focus:ring-2 focus:ring-[#1769E0]/20"

              >

                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-blue-50/60 p-2.5 mb-2.5 flex items-center justify-center group-hover:scale-105 transition-transform overflow-hidden shrink-0">

                  <img 

                    src={getDiseaseIconUrl(specialist.name, specialist.icon)} 

                    alt={specialist.name} 

                    className="w-full h-full object-contain" 

                    onError={(e) => {

                      (e.target as HTMLImageElement).src = '/optimized/Blood Test.webp';

                    }}

                  />

                </div>

                <h4 className="text-xs sm:text-sm font-bold text-[#172B4D] mb-1 line-clamp-1 group-hover:text-[#1769E0] transition-colors w-full">

                  {specialist.name}

                </h4>

                <p className="text-[11px] sm:text-xs text-emerald-600 font-bold flex items-center justify-center gap-1.5">

                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block animate-pulse" />

                  Video Call

                </p>

              </Link>

            ))}

          </div>

        )}

      </section>



      {/* MediAI Assistant */}

      <section className="mt-3 mb-1 cursor-pointer transition-transform active:scale-[0.99] group" onClick={() => navigate('/ai')}>

        <div className="relative overflow-hidden bg-gradient-to-r from-[#1769E0] via-[#2563EB] to-[#3B82F6] rounded-2xl p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 shadow-xs hover:shadow-sm transition-all duration-300 border border-blue-400/20">

          <div className="absolute -right-8 -top-8 w-40 h-40 bg-white/10 rounded-full blur-xl pointer-events-none" />

          <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-xs border border-white/25 flex items-center justify-center shrink-0 shadow-2xs">

              <Bot className="w-6 h-6 text-white" />

          </div>

          <div className="min-w-0 flex-1 relative z-10">

              <h4 className="text-white text-sm sm:text-base font-bold mb-0.5 truncate tracking-tight">Chat with MediAI Assistant</h4>

              <p className="text-xs text-blue-100/90 truncate font-medium">Instant symptom checker &amp; health recommendations</p>

          </div>

          <ChevronRight className="w-5 h-5 text-white/80 group-hover:text-white group-hover:translate-x-1 transition-all shrink-0 relative z-10" />

        </div>

      </section>



      {/* FAQ */}

      <section className="mt-2">

        <h2 className="text-base sm:text-lg md:text-xl font-bold mb-3 text-[#172B4D]">Frequently Asked Questions</h2>

        <div className="space-y-2">

            {faqs.map((item, i) => (

                <div key={i} className="bg-white rounded-xl overflow-hidden shadow-xs border border-[#E5EDF7]">

                    <div onClick={() => toggleFaq(i)} className="p-3.5 flex items-center justify-between cursor-pointer hover:bg-slate-50 transition-colors">

                        <span className={`text-[12px] font-bold ${expandedFaq === i ? 'text-[#1769E0]' : 'text-slate-700'}`}>{item.q}</span>

                        {expandedFaq === i ? <Minus className="w-4 h-4 text-[#1769E0] shrink-0" /> : <Plus className="w-4 h-4 text-slate-400 shrink-0" />}

                    </div>

                    {expandedFaq === i && (

                        <div className="px-3.5 pb-3.5 text-[11px] text-slate-500 font-medium leading-relaxed border-t border-slate-50 pt-2 animate-in slide-in-from-top-2 duration-200">

                            {item.a}

                        </div>

                    )}

                </div>

            ))}

        </div>

      </section>

      

        </div>

      </div>

      {/* Desktop-only floating MediAI chat button (homepage only) */}
      <Link
        to="/ai"
        aria-label="Chat with MediAI Assistant"
        title="Chat with MediAI Assistant"
        className="hidden md:flex group fixed bottom-6 right-6 z-40 items-center gap-2.5 focus:outline-none"
      >
        {/* Hover label pill */}
        <span className="pointer-events-none opacity-0 translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200 bg-white/95 backdrop-blur-md text-[#172B4D] text-xs font-bold px-3.5 py-2 rounded-full shadow-[0_8px_24px_rgba(15,23,42,0.12)] border border-blue-100 whitespace-nowrap flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#1769E0]" />
          <span>Ask MediAI</span>
        </span>

        {/* Compact round AI orb */}
        <span className="relative flex items-center justify-center w-13 h-13 rounded-full">
          {/* Soft ambient halo */}
          <span className="absolute inset-0 rounded-full bg-gradient-to-tr from-[#1769E0] to-[#06B6D4] opacity-35 blur-md group-hover:opacity-55 transition-opacity duration-300" />
          {/* Main glossy sphere */}
          <span className="relative flex items-center justify-center w-13 h-13 rounded-full bg-gradient-to-tr from-[#1769E0] via-[#2563EB] to-[#0EA5E9] border-2 border-white shadow-[0_10px_24px_-4px_rgba(23,105,224,0.55)] group-hover:scale-105 group-hover:-translate-y-0.5 group-active:scale-95 transition-all duration-200 overflow-hidden">
            {/* Top glass sheen */}
            <span className="absolute inset-x-1.5 top-0.5 h-4 rounded-full bg-white/25 blur-[1px] pointer-events-none" />
            <Bot className="w-6 h-6 text-white relative z-10 drop-shadow-xs" />
          </span>
          {/* Subtle live AI sparkle badge */}
          <span className="absolute -top-0.5 -right-0.5 w-4.5 h-4.5 rounded-full bg-white shadow-sm border border-blue-100 flex items-center justify-center z-20">
            <Sparkles className="w-2.5 h-2.5 text-[#1769E0]" />
          </span>
        </span>
      </Link>

    </>

  );

};



export default Home;

