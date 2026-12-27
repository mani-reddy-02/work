import { useMemo } from "react";
import { useLocation } from "react-router-dom";
import { SEOHead } from "./SEOHead";

interface RouteSeoMeta {
  title: string;
  description: string;
  canonicalPath?: string;
  noindex?: boolean;
  breadcrumbName?: string;
}

const HOSPITAL_PORTAL_ORIGIN = "https://hospital.mediquee.in";

const PUBLIC_ROUTE_META: Record<string, RouteSeoMeta> = {
  "/login": {
    title: "MediQuee Hospital — Partner Portal for Clinics & Labs",
    description:
      "Sign in to the official MediQuee partner portal for hospitals, specialist doctors, nurses, receptionists, and diagnostic laboratories.",
    canonicalPath: "/login",
    breadcrumbName: "Partner Sign In",
  },
  "/register": {
    title: "Hospital & Diagnostic Lab Onboarding | MediQuee Hospital",
    description:
      "Register your hospital, multi-specialty clinic, or diagnostic lab on MediQuee to manage OP appointments, telemedicine, lab orders, and payouts.",
    canonicalPath: "/register",
    breadcrumbName: "Partner Onboarding Registration",
  },
  "/terms-of-service": {
    title: "Partner Terms of Service | MediQuee Hospital",
    description:
      "Read MediQuee partner facility verification, clinical accountability, financial settlements, and DPDPA compliance terms of service.",
    canonicalPath: "/terms-of-service",
    breadcrumbName: "Terms of Service",
  },
  "/privacy-policy": {
    title: "Partner Privacy & Data Governance Policy | MediQuee Hospital",
    description:
      "Learn how MediQuee Hospital enforces role-based access control, DPDPA 2023 safeguards, and NMC Telemedicine privacy compliance.",
    canonicalPath: "/privacy-policy",
    breadcrumbName: "Privacy Policy",
  },
  "/forgot-password": {
    title: "Reset Partner Password | MediQuee Hospital",
    description: "Verify via WhatsApp OTP to reset your MediQuee Hospital partner portal password.",
    canonicalPath: "/forgot-password",
    noindex: true,
  },
};

export function RouteSeo() {
  const { pathname } = useLocation();

  const meta = useMemo(() => {
    const cleanPath = pathname.replace(/\/+$/, "") || "/";
    const matched = PUBLIC_ROUTE_META[cleanPath];

    if (matched) {
      const canonicalUrl = `${HOSPITAL_PORTAL_ORIGIN}${matched.canonicalPath || cleanPath}`;
      const jsonLd = !matched.noindex
        ? {
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "WebPage",
                "@id": `${canonicalUrl}#webpage`,
                url: canonicalUrl,
                name: matched.title,
                description: matched.description,
                isPartOf: { "@id": `${HOSPITAL_PORTAL_ORIGIN}/#website` },
                about: { "@id": "https://mediquee.in/#organization" },
                inLanguage: "en-IN",
              },
              ...(matched.breadcrumbName
                ? [
                    {
                      "@type": "BreadcrumbList",
                      itemListElement: [
                        {
                          "@type": "ListItem",
                          position: 1,
                          name: "MediQuee Hospital Portal",
                          item: `${HOSPITAL_PORTAL_ORIGIN}/login`,
                        },
                        ...(cleanPath !== "/login"
                          ? [
                              {
                                "@type": "ListItem",
                                position: 2,
                                name: matched.breadcrumbName,
                                item: canonicalUrl,
                              },
                            ]
                          : []),
                      ],
                    },
                  ]
                : []),
            ],
          }
        : undefined;

      return {
        ...matched,
        canonicalUrl,
        jsonLd,
      };
    }

    // Authenticated clinical/operational workspaces must never be indexed by search engines
    return {
      title: "Clinical Workspace | MediQuee Hospital",
      description:
        "Authenticated hospital, doctor, nurse, receptionist, and diagnostic lab workspace on MediQuee.",
      canonicalUrl: `${HOSPITAL_PORTAL_ORIGIN}${cleanPath === "/" ? "/login" : cleanPath}`,
      noindex: true,
      jsonLd: undefined,
    };
  }, [pathname]);

  return (
    <SEOHead
      title={meta.title}
      description={meta.description}
      canonicalUrl={meta.canonicalUrl}
      noindex={Boolean(meta.noindex)}
      jsonLd={meta.jsonLd}
    />
  );
}
