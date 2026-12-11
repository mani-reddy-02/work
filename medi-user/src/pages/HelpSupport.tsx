import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  HelpCircle,
  Phone,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  Mail,
  X,
  Send,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
} from 'lucide-react';
import { useAuth } from '../lib/auth';

const PROBLEM_CATEGORIES = [
  'Booking / Appointment Issue',
  'Payment / Refund Problem',
  'Video Consultation Issue',
  'Diagnostic Lab / Home Sample',
  'Home Nursing Care',
  'Medical Reports / Records',
  'Account / Login Issue',
  'App / Technical Bug',
  'Other',
];

const faqs = [
  {
    question: 'How do I book an appointment?',
    answer: 'You can book an appointment by navigating to the "Hospitals" or "Doctors" section, selecting your preferred doctor or facility, choosing an available time slot, and confirming your booking.'
  },
  {
    question: 'How do I cancel an appointment?',
    answer: 'To cancel an appointment, go to the "My Bookings" section, find the appointment you wish to cancel, and click the "Cancel Booking" button. Note that cancellation policies may apply depending on the hospital or doctor.'
  },
  {
    question: 'How do I book a lab test?',
    answer: 'Go to the "Lab Tests" section from the Home screen. Browse the available tests, add them to your cart, and proceed to checkout to schedule a home sample collection or a visit to the lab.'
  },
  {
    question: 'How does Home Nursing work?',
    answer: 'The Home Nursing service allows you to request professional nurses for at-home care. Select "Home Nursing" from the Home screen, choose the type of care required, and a nurse will be assigned to you based on availability.'
  },
  {
    question: 'How do I access my health reports?',
    answer: 'You can access all your digital health records and test results by visiting the "Health Records" section in your Profile, or by clicking "Reports" under the Quick Services menu.'
  }
];

export default function HelpSupport() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [category, setCategory] = useState(PROBLEM_CATEGORIES[0]);
  const [reporterName, setReporterName] = useState('');
  const [reporterContact, setReporterContact] = useState('');
  const [bookingRef, setBookingRef] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState('');
  const [submittedMailto, setSubmittedMailto] = useState('');
  const [copied, setCopied] = useState(false);

  const toggleFaq = (index: number) => {
    setOpenFaqIndex(openFaqIndex === index ? null : index);
  };

  const openReportModal = () => {
    setReporterName((prev) => prev || user?.name || '');
    setReporterContact((prev) => prev || user?.email || user?.phone || '');
    setFormError('');
    setSubmittedMailto('');
    setCopied(false);
    setIsReportOpen(true);
  };

  const closeReportModal = () => {
    setIsReportOpen(false);
    setFormError('');
  };

  const buildReportEmail = () => {
    const trimmedRef = bookingRef.trim();
    const subject = `[MediQuee Problem Report] ${category}${trimmedRef ? ` (${trimmedRef})` : ''}`;
    const bodyText = [
      `Issue Category: ${category}`,
      `Name: ${reporterName.trim() || user?.name || 'Not provided'}`,
      `Phone / Email: ${reporterContact.trim() || user?.email || user?.phone || 'Not provided'}`,
      `Booking / Payment ID: ${trimmedRef || 'N/A'}`,
      '',
      'Problem Description:',
      description.trim(),
    ].join('\n');

    const mailtoHref = `mailto:mediqueetech@gmail.com?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(bodyText)}`;

    return { subject, bodyText, mailtoHref };
  };

  const handleSubmitReport = (e: React.FormEvent) => {
    e.preventDefault();
    if (description.trim().length < 10) {
      setFormError('Please describe the problem in at least 10 characters.');
      return;
    }

    setFormError('');
    const { mailtoHref } = buildReportEmail();
    setSubmittedMailto(mailtoHref);
    window.location.href = mailtoHref;
  };

  const handleCopyDetails = async () => {
    const { subject, bodyText } = buildReportEmail();
    const fullText = `To: mediqueetech@gmail.com\nSubject: ${subject}\n\n${bodyText}`;
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setFormError('Unable to copy automatically. Please use "Open Mail App" below.');
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-slate-50 overflow-x-hidden">
      <div className="bg-white sticky top-0 z-20 border-b border-slate-100 shadow-sm">
        <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center">
          <button 
            onClick={() => navigate('/profile')} 
            className="p-1 -ml-1 mr-3 text-slate-600 hover:text-blue-600 transition-colors rounded-full hover:bg-slate-50 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex-1">Help & Support</h1>
        </div>
      </div>

      <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto w-full flex-1">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
          <a href="tel:8331045500" className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm flex flex-col items-center justify-center gap-2 hover:border-blue-200 hover:shadow-md transition-all cursor-pointer">
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-500 flex items-center justify-center">
              <Phone className="w-6 h-6" />
            </div>
            <span className="font-bold text-slate-900 text-sm sm:text-base">Call Support</span>
            <span className="text-xs sm:text-sm text-blue-600 font-semibold">8331045500</span>
          </a>
          
          <button
            type="button"
            onClick={openReportModal}
            className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm flex flex-col items-center justify-center gap-2 hover:border-orange-200 hover:shadow-md transition-all cursor-pointer"
          >
            <div className="w-12 h-12 rounded-xl bg-orange-50 text-orange-500 flex items-center justify-center">
              <MessageSquare className="w-6 h-6" />
            </div>
            <span className="font-bold text-slate-900 text-sm sm:text-base">Report a Problem</span>
            <span className="text-xs sm:text-sm text-slate-500">Email mediqueetech@gmail.com</span>
          </button>
        </div>

        {isReportOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-problem-title"
          >
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
                    <Mail className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <h2 id="report-problem-title" className="text-base font-bold text-slate-900">
                      Report a Problem
                    </h2>
                    <p className="text-xs text-slate-500">
                      Send directly to mediqueetech@gmail.com
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeReportModal}
                  aria-label="Close problem report dialog"
                  className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {submittedMailto ? (
                <div className="p-5 sm:p-6 space-y-4">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="text-sm text-emerald-900">
                      <p className="font-semibold">Email draft prepared for MediQuee Support</p>
                      <p className="text-emerald-700 mt-1 text-xs leading-relaxed">
                        Your mail app should open with your problem details addressed to{' '}
                        <span className="font-semibold">mediqueetech@gmail.com</span>. If it did not open automatically, click below or copy the details.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <a
                      href={submittedMailto}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
                    >
                      <Mail className="w-4 h-4" />
                      Open Mail App
                    </a>
                    <button
                      type="button"
                      onClick={handleCopyDetails}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold transition-colors cursor-pointer"
                    >
                      {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                      {copied ? 'Copied Details' : 'Copy Details'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setSubmittedMailto('')}
                      className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      Edit details
                    </button>
                    <button
                      type="button"
                      onClick={closeReportModal}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitReport} className="p-5 sm:p-6 space-y-4">
                  {formError && (
                    <div className="bg-red-50 border border-red-200 rounded-xl p-3 flex items-center gap-2 text-xs sm:text-sm text-red-700">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <div>
                    <label htmlFor="report-category" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Problem Category
                    </label>
                    <select
                      id="report-category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    >
                      {PROBLEM_CATEGORIES.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="report-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Your Name
                      </label>
                      <input
                        id="report-name"
                        type="text"
                        value={reporterName}
                        onChange={(e) => setReporterName(e.target.value)}
                        placeholder="Full name"
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label htmlFor="report-contact" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Phone or Email
                      </label>
                      <input
                        id="report-contact"
                        type="text"
                        value={reporterContact}
                        onChange={(e) => setReporterContact(e.target.value)}
                        placeholder="10-digit mobile or email"
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="report-booking-ref" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Booking / Payment ID <span className="text-slate-400 font-normal">(Optional)</span>
                    </label>
                    <input
                      id="report-booking-ref"
                      type="text"
                      value={bookingRef}
                      onChange={(e) => setBookingRef(e.target.value)}
                      placeholder="e.g. Booking ID or transaction reference"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label htmlFor="report-description" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Describe the Problem <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      id="report-description"
                      rows={4}
                      required
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Tell us what happened, which doctor/hospital/service was selected, and any error shown..."
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={closeReportModal}
                      className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                      Send via Mail
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-slate-100 flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-blue-500" />
            <h2 className="font-bold text-base sm:text-lg text-slate-900">Frequently Asked Questions</h2>
          </div>
          
          <div className="divide-y divide-slate-100">
            {faqs.map((faq, index) => (
              <div key={index} className="bg-white">
                <button 
                  onClick={() => toggleFaq(index)}
                  className="w-full text-left p-4 sm:p-5 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors focus:outline-none cursor-pointer"
                >
                  <span className="font-semibold text-slate-900 text-sm sm:text-base leading-snug">{faq.question}</span>
                  {openFaqIndex === index ? (
                    <ChevronUp className="w-5 h-5 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-5 h-5 text-slate-400 shrink-0" />
                  )}
                </button>
                {openFaqIndex === index && (
                  <div className="px-4 sm:px-5 pb-5 text-xs sm:text-sm text-slate-600 leading-relaxed bg-slate-50/50">
                    {faq.answer}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-center gap-3 text-center text-slate-500 pb-8">
          <Mail className="w-5 h-5 text-slate-400" />
          <p className="text-xs sm:text-sm font-medium">Still need help?<br/>Call us at <a href="tel:8331045500" className="text-blue-500 hover:underline font-bold">8331045500</a> or Email <a href="mailto:mediqueetech@gmail.com" className="text-blue-500 hover:underline font-semibold">mediqueetech@gmail.com</a></p>
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-400 pt-2 border-t border-slate-200/60 w-full justify-center">
            <Link to="/pricing" className="hover:text-blue-600 transition-colors">Pricing</Link>
            <span>•</span>
            <Link to="/contact" className="hover:text-blue-600 transition-colors">Contact Us</Link>
            <span>•</span>
            <Link to="/privacy" className="hover:text-blue-600 transition-colors">Privacy Policy</Link>
            <span>•</span>
            <Link to="/terms" className="hover:text-blue-600 transition-colors">Terms &amp; Conditions</Link>
            <span>•</span>
            <Link to="/refund-policy" className="hover:text-blue-600 transition-colors">Refund &amp; Cancellation Policy</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
