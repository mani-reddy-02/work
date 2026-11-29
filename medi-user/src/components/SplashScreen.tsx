import { useEffect, useState } from 'react';

interface SplashScreenProps {
  /** Total time in ms before the splash overlay begins fading out. */
  duration?: number;
  /** Called after the fade-out transition completes and the overlay unmounts. */
  onComplete?: () => void;
}

const FADE_OUT_MS = 500;

/**
 * Full-viewport animated MediQuee brand splash screen.
 * Keeps underlying routes mounted for SEO/hydration while zooming out the
 * exact emblem from `/logo.png` first and revealing the wordmark + tagline.
 */
export function SplashScreen({
  duration = 2400,
  onComplete,
}: SplashScreenProps) {
  const [fadingOut, setFadingOut] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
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
  }, [duration, onComplete]);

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
        aria-label="Loading MediQuee"
        className={`fixed inset-0 z-[9999] flex items-center justify-center bg-white px-6 transition-all duration-500 ease-out ${
          fadingOut
            ? 'pointer-events-none invisible opacity-0'
            : 'opacity-100'
        }`}
      >
        <div
          className="flex w-[300px] sm:w-[340px] items-center select-none"
          style={{ aspectRatio: '1024 / 341' }}
        >
          {/* Exact left emblem slice of /logo.png (0% -> 28.61%) */}
          <div
            className="mq-logo-part h-full shrink-0 overflow-hidden"
            style={{ width: '28.61%' }}
          >
            <img
              src="/logo.png"
              alt="MediQuee Logo"
              className="h-full max-w-none"
              style={{ width: '349.49%' }}
              draggable={false}
            />
          </div>

          {/* Exact right title + tagline slice of /logo.png (28.61% -> 100%) */}
          <div className="mq-title-part h-full flex-1 overflow-hidden">
            <img
              src="/logo.png"
              alt="MediQuee - Healthcare at Your Doorstep"
              className="h-full max-w-none"
              style={{ width: '140.08%', marginLeft: '-40.08%' }}
              draggable={false}
            />
          </div>
        </div>
      </div>
    </>
  );
}

export default SplashScreen;
