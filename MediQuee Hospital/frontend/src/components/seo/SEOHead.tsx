import { useEffect } from "react";

export interface SEOHeadProps {
  title: string;
  description: string;
  canonicalUrl?: string;
  ogImage?: string;
  ogType?: "website" | "article";
  keywords?: string[];
  noindex?: boolean;
  jsonLd?: Record<string, unknown> | Record<string, unknown>[];
}

function upsertMeta(attr: "name" | "property", key: string, content: string) {
  if (typeof document === "undefined") return;
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertCanonical(href: string) {
  if (typeof document === "undefined") return;
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement("link");
    link.setAttribute("rel", "canonical");
    document.head.appendChild(link);
  }
  link.setAttribute("href", href);
}

export function SEOHead({
  title,
  description,
  canonicalUrl = "https://hospital.mediquee.in/login",
  ogImage = "https://hospital.mediquee.in/og-image.jpg",
  ogType = "website",
  keywords = [
    "MediQuee Hospital",
    "hospital partner portal",
    "clinic queue management",
    "diagnostic lab management",
    "doctor telemedicine India",
    "home nursing portal",
  ],
  noindex = false,
  jsonLd,
}: SEOHeadProps) {
  const fullTitle = title.includes("MediQuee") ? title : `${title} | MediQuee Hospital`;

  useEffect(() => {
    document.title = fullTitle;
    upsertMeta("name", "description", description);
    upsertMeta("name", "keywords", keywords.join(", "));
    const robotsValue = noindex ? "noindex, nofollow" : "index, follow";
    upsertMeta("name", "robots", robotsValue);
    upsertMeta("name", "googlebot", robotsValue);
    upsertCanonical(canonicalUrl);

    upsertMeta("property", "og:site_name", "MediQuee Hospital");
    upsertMeta("property", "og:locale", "en_IN");
    upsertMeta("property", "og:title", fullTitle);
    upsertMeta("property", "og:description", description);
    upsertMeta("property", "og:type", ogType);
    upsertMeta("property", "og:url", canonicalUrl);
    upsertMeta("property", "og:image", ogImage);

    upsertMeta("name", "twitter:card", "summary_large_image");
    upsertMeta("name", "twitter:title", fullTitle);
    upsertMeta("name", "twitter:description", description);
    upsertMeta("name", "twitter:image", ogImage);
  }, [fullTitle, description, canonicalUrl, ogImage, ogType, keywords, noindex]);

  if (!jsonLd) return null;

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(jsonLd)
          .replace(/</g, "\\u003c")
          .replace(/>/g, "\\u003e")
          .replace(/&/g, "\\u0026"),
      }}
    />
  );
}
