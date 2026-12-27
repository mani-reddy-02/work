import { useEffect, useState } from 'react';

interface SplashScreenProps {
  /** Total time in ms before the splash overlay begins fading out. */
  duration?: number;
  /** Called after the fade-out transition completes and the overlay unmounts. */
  onComplete?: () => void;
}

const FADE_OUT_MS = 500;

function isNativeHospitalShell(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    navigator.userAgent.includes('MediQueeHospitalApp')
  );
}

/**
 * Full-viewport animated MediQuee brand splash screen for MediQuee Hospital.
 * Matches the user app emblem zoom-out + wordmark reveal animation while
 * keeping underlying routes mounted, and auto-skips inside the native
 * Android shell (which renders the identical animation natively at launch).
 */
export function SplashScreen({
  duration = 2400,
  onComplete,
}: SplashScreenProps) {
  const skipSplash = isNativeHospitalShell();
  const [fadingOut, setFadingOut] = useState(false);
  const [done, setDone] = useState(skipSplash);
  const logoSrc = `${import.meta.env.BASE_URL}logo.png`;

  useEffect(() => {
    if (skipSplash) {
      onComplete?.();
      return;
    }

    const fadeTimer = window.setTimeout(() => {
      setFadingOut(true);
    }, duration);

    const completeTimer = window.setTimeout(() => {
      setDone(true);
      onComplete?.();
    }, duration + FADE_OUT_MS);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(completeTimer);
    };
  }, [duration, onComplete, skipSplash]);

  if (done) return null;

  return (
    <>
      <style>{`
        @keyframes mqLogoZoomOut {
          0% {
            opacity: 0;
            transform: translateX(124.74%) scale(2);
          }
          18% {
            opacity: 1;
          }
          68% {
            opacity: 1;
            transform: translateX(124.74%) scale(1);
          }
          100% {
            opacity: 1;
            transform: translateX(0) scale(1);
          }
        }

        @keyframes mqTitleReveal {
          0%, 62% {
            opacity: 0;
            transform: translateX(-12px);
          }
          100% {
            opacity: 1;
            transform: translateX(0);
          }
        }

        .mq-logo-part {
          transform-origin: center center;
          animation: mqLogoZoomOut 1.6s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }

        .mq-title-part {
          animation: mqTitleReveal 1.85s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }

        @media (prefers-reduced-motion: reduce) {
          .mq-logo-part,
          .mq-title-part {
            animation: none !important;
            opacity: 1 !important;
            transform: none !important;
          }
        }
      `}</style>

      <div
        role="status"
        aria-label="Loading MediQuee Hospital"
        className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-white px-6 transition-all duration-500 ease-out ${
          fadingOut
            ? 'pointer-events-none invisible opacity-0'
            : 'opacity-100'
        }`}
      >
        <div
          className="flex w-[300px] sm:w-[340px] items-center select-none"
          style={{ aspectRatio: '1024 / 341' }}
        >
          {/* Exact left emblem slice of logo.png (0% -> 28.61%) */}
          <div
            className="mq-logo-part h-full shrink-0 overflow-hidden"
            style={{ width: '28.61%' }}
          >
            <img
              src={logoSrc}
              alt="MediQuee Logo"
              className="h-full max-w-none"
              style={{ width: '349.49%' }}
              draggable={false}
            />
          </div>

          {/* Exact right title + tagline slice of logo.png (28.61% -> 100%) */}
          <div className="mq-title-part h-full flex-1 overflow-hidden">
            <img
              src={logoSrc}
              alt="MediQuee - Healthcare at Your Doorstep"
              className="h-full max-w-none"
              style={{ width: '140.08%', marginLeft: '-40.08%' }}
              draggable={false}
            />
          </div>
        </div>
        <span className="mt-3 text-xs font-semibold tracking-wider uppercase text-[#1769E0]/80">
          Hospital Partner Portal
        </span>
      </div>
    </>
  );
}

export default SplashScreen;
