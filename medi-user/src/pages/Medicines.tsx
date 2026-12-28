import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Pill } from 'lucide-react';

export default function Medicines() {
  const navigate = useNavigate();

  return (
    <div className="max-w-4xl mx-auto w-full flex flex-col min-h-[calc(100vh-64px)] px-4 sm:px-6 lg:px-8 py-4 sm:py-6 overflow-x-hidden">
      <div className="bg-white sticky top-0 z-20 px-4 sm:px-6 py-4 border border-slate-100 flex items-center shadow-sm rounded-t-2xl">
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Go back"
          className="p-1 -ml-1 mr-3 text-slate-600 hover:text-primary transition-colors rounded-full hover:bg-slate-50 cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Medicines</h1>
      </div>

      <div className="flex-1 p-6 sm:p-10 bg-white border-x border-b border-slate-100 rounded-b-2xl flex flex-col items-center justify-center text-center">
        <div className="w-16 h-16 bg-teal-50 text-teal-600 rounded-2xl flex items-center justify-center mb-4">
          <Pill className="w-8 h-8" />
        </div>
        <h2 className="text-lg sm:text-xl font-bold text-slate-900 mb-2">Pharmacy Catalog Coming Soon</h2>
        <p className="text-sm text-slate-500 max-w-md mb-6">
          Online medicine ordering is currently unavailable. Please consult a doctor or visit a nearby partner hospital to receive an e-prescription.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/specialties?type=doctor')}
            className="px-5 py-2.5 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-primary/90 transition-colors cursor-pointer"
          >
            Consult a Doctor
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="px-5 py-2.5 bg-slate-100 text-slate-700 text-sm font-semibold rounded-xl hover:bg-slate-200 transition-colors cursor-pointer"
          >
            Back to Home
          </button>
        </div>
      </div>
    </div>
  );
}
