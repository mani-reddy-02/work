import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

interface RouteSeoMeta {
  title: string;
  description: string;
  canonicalPath?: string;
  noindex?: boolean;
}

const DEFAULT_META: RouteSeoMeta = {
  title: 'MediQuee — Healthcare at Your Doorstep | Online Doctor Consultation & Hospital OP Booking',
  description:
    'MediQuee (mediquee.in) is an Indian digital healthcare platform to book hospital outpatient (OP) appointments, online video consultations with verified doctors, diagnostic lab tests, and home nursing care across Andhra Pradesh & Telangana.',
  canonicalPath: '/',
};

const ROUTE_META: Record<string, RouteSeoMeta> = {
  '/': DEFAULT_META,
  '/services': {
    title: 'Healthcare Services — OP Booking, Video Consults, Lab Tests & Home Nursing | MediQuee',
    description:
      'Explore all MediQuee healthcare services: hospital OP slot booking, online doctor video consultations, diagnostic lab tests, home sample collection, and home nursing care.',
  },
  '/specialties': {
    title: 'Book Specialist Doctors & Partner Hospitals | MediQuee',
    description:
      'Find verified partner hospitals and specialist doctors for priority outpatient (OP) appointments or online video consultations on MediQuee.',
  },
  '/departments': {
    title: 'Clinical Departments & Medical Conditions | MediQuee',
    description:
      'Browse clinical departments including Cardiology, Pediatrics, Dermatology, Orthopedics, Gynecology, Neurology, and General Medicine on MediQuee.',
  },
  '/services/lab-tests': {
    title: 'Diagnostic Lab Tests & Health Packages | MediQuee',
    description:
      'Book blood panels, radiology scans, and preventive health checkups at accredited partner diagnostic laboratories with digital reports on MediQuee.',
  },
  '/services/home-sample': {
    title: 'Home Blood Sample Collection & Phlebotomy | MediQuee',
    description:
      'Schedule doorstep diagnostic sample collection by trained phlebotomists with online lab reports delivered to your MediQuee Health Records.',
  },
  '/services/home-nursing': {
    title: 'Certified Home Nursing Care Packages | MediQuee',
    description:
      'Book trained home nursing visits for post-operative care, injections, wound dressing, vitals monitoring, and elder care via MediQuee.',
  },
  '/services/insurance': {
    title: 'Cashless Health Insurance Network & Assistance | MediQuee',
    description:
      'Check partner hospital cashless health insurance and TPA coverage support on MediQuee.',
  },
  '/services/bmi': {
    title: 'BMI & Health Risk Calculator | MediQuee',
    description:
      'Calculate your Body Mass Index (BMI) and get guided wellness and specialist consultation options on MediQuee.',
  },
  '/ai': {
    title: 'MediQuee AI Health Assistant & Symptom Triage | MediQuee',
    description:
      'Use MediQuee AI for general health education and guidance to the right clinical specialty before booking a doctor.',
  },
  '/medicines': {
    title: 'Medicines & Pharmacy Support | MediQuee',
    description:
      'Access prescribed medication guidance and pharmacy services integrated with your MediQuee consultations.',
  },
  '/pricing': {
    title: 'Transparent Consultation & Lab Fee Overview (INR) | MediQuee',
    description:
      'Review MediQuee pricing transparency: hospital OP fees, telemedicine consultation charges, lab tests, and home nursing rates displayed upfront in INR.',
  },
  '/help': {
    title: 'Help & Patient Support | MediQuee',
    description:
      'Get answers on OP bookings, video consultations, lab reports, refunds, and patient support on MediQuee.',
  },
  '/contact': {
    title: 'Contact MediQuee Healthcare Support',
    description:
      'Reach MediQuee customer care and hospital partner onboarding support via phone or email.',
  },
  '/terms': {
    title: 'Terms & Conditions | MediQuee',
    description: 'Read the Terms and Conditions governing patient bookings and healthcare services on MediQuee.',
  },
  '/privacy': {
    title: 'Privacy Policy & Data Protection | MediQuee',
    description: 'Learn how MediQuee protects patient health records, medical reports, and personal data.',
  },
  '/deletion': {
    title: 'Account & Data Deletion Policy | MediQuee',
    description: 'Learn how MediQuee protects patient health records and handles account deletion requests.',
    canonicalPath: '/privacy',
  },
  '/refund-policy': {
    title: 'Refund & Cancellation Policy | MediQuee',
    description: 'Review MediQuee cancellation timelines and refund eligibility for OP, video, lab, and nursing bookings.',
  },
};

const NOINDEX_PREFIXES = [
  '/login',
  '/register',
  '/forgot-password',
  '/bookings',
  '/booking',
  '/video-consultation',
  '/payment',
  '/reports',
  '/profile',
  '/family',
  '/notifications',
];

function upsertMeta(selector: string, attrs: Record<string, string>, content: string) {
  let el = document.head.querySelector(selector) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    Object.entries(attrs).forEach(([k, v]) => el!.setAttribute(k, v));
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

export default function RouteSeo() {
  const { pathname, search } = useLocation();

  useEffect(() => {
    const isNoindex = NOINDEX_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
    const matched = ROUTE_META[pathname] || DEFAULT_META;

    let title = matched.title;
    let description = matched.description;
    let canonicalPath = matched.canonicalPath || pathname || '/';

    if (pathname === '/specialties') {
      const params = new URLSearchParams(search);
      const type = params.get('type');
      if (type === 'hospital-op') {
        title = 'Hospital Outpatient (OP) Slot Booking | MediQuee';
        description = 'Book priority hospital OP appointments with live queue status across partner hospitals on MediQuee.';
        canonicalPath = '/specialties?type=hospital-op';
      } else if (type === 'doctor') {
        title = 'Online Video Consultation with Specialist Doctors | MediQuee';
        description = 'Consult verified specialist doctors online via encrypted HD video and get digital e-prescriptions on MediQuee.';
        canonicalPath = '/specialties?type=doctor';
      }
    }

    const canonicalUrl = `https://mediquee.in${canonicalPath}`;
    const robotsValue = isNoindex || matched.noindex
      ? 'noindex, nofollow'
      : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';

    document.title = title;
    upsertMeta('meta[name="description"]', { name: 'description' }, description);
    upsertMeta('meta[name="robots"]', { name: 'robots' }, robotsValue);
    upsertCanonical(canonicalUrl);
    upsertMeta('meta[property="og:title"]', { property: 'og:title' }, title);
    upsertMeta('meta[property="og:description"]', { property: 'og:description' }, description);
    upsertMeta('meta[property="og:url"]', { property: 'og:url' }, canonicalUrl);
    upsertMeta('meta[name="twitter:title"]', { name: 'twitter:title' }, title);
    upsertMeta('meta[name="twitter:description"]', { name: 'twitter:description' }, description);
  }, [pathname, search]);

  return null;
}
