import { enToTe } from './translations';

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&rarr;/g, '→')
    .replace(/&larr;/g, '←')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"');
}

function normalizeWhitespace(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

const exactMap = new Map<string, string>();
const lowerMap = new Map<string, string>();

for (const [rawKey, value] of Object.entries(enToTe)) {
  if (!rawKey || !value) continue;
  const cleanedKey = normalizeWhitespace(decodeHtmlEntities(rawKey));
  if (!cleanedKey) continue;
  if (!exactMap.has(cleanedKey)) exactMap.set(cleanedKey, value);
  const lower = cleanedKey.toLowerCase();
  if (!lowerMap.has(lower)) lowerMap.set(lower, value);
  if (rawKey !== cleanedKey) {
    if (!exactMap.has(rawKey)) exactMap.set(rawKey, value);
    const rawLower = rawKey.toLowerCase();
    if (!lowerMap.has(rawLower)) lowerMap.set(rawLower, value);
  }
}

const MONTH_MAP: Record<string, string> = {
  jan: 'జన',
  january: 'జనవరి',
  feb: 'ఫిబ్ర',
  february: 'ఫిబ్రవరి',
  mar: 'మార్చి',
  march: 'మార్చి',
  apr: 'ఏప్రి',
  april: 'ఏప్రిల్',
  may: 'మే',
  jun: 'జూన్',
  june: 'జూన్',
  jul: 'జులై',
  july: 'జులై',
  aug: 'ఆగ',
  august: 'ఆగస్టు',
  sep: 'సెప్టెం',
  sept: 'సెప్టెం',
  september: 'సెప్టెంబర్',
  oct: 'అక్టో',
  october: 'అక్టోబర్',
  nov: 'నవం',
  november: 'నవంబర్',
  dec: 'డిసెం',
  december: 'డిసెంబర్',
};

function isNonTranslatableToken(text: string): boolean {
  if (!/[A-Za-z]/.test(text)) return true;
  if (/[\u0C00-\u0C7F]/.test(text)) return true; // already contains Telugu
  if (/^(https?:\/\/|mailto:|tel:|\/[a-z0-9/_.-]+)$/i.test(text)) return true;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return true; // email address
  if (/^(MQ|LB)-[A-Z0-9-]+$/i.test(text)) return true; // booking codes
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(text)) return true; // UUID / truncated ID
  return false;
}

function directLookup(candidate: string): string | undefined {
  const norm = normalizeWhitespace(candidate);
  if (!norm) return undefined;
  return exactMap.get(norm) ?? lowerMap.get(norm.toLowerCase());
}

function translateCore(text: string): string {
  const norm = normalizeWhitespace(text);
  if (!norm || isNonTranslatableToken(norm)) return norm;

  // 1. Exact or case-insensitive direct match
  const direct = directLookup(norm);
  if (direct) return direct;

  // 2. Leading symbol / trailing punctuation wrapper match (e.g. "Date:", "Address *", "See More Diseases →")
  const affixMatch = norm.match(/^([•✓💡🔄🔒→←"\s]*)([\s\S]*?)([:.!?,*→←↑✓"\s]*)$/);
  if (affixMatch) {
    const [, leadSym, bare, trailSym] = affixMatch;
    if (bare && (leadSym || trailSym)) {
      const bareHit = directLookup(bare);
      if (bareHit) {
        return `${leadSym}${bareHit}${trailSym}`;
      }
    }
  }

  // 3. Dynamic UI template patterns
  const stepMatch = norm.match(/^Step\s+(\d+)\s+of\s+(\d+)(?::\s*(.+))?$/i);
  if (stepMatch) {
    const [, cur, total, rest] = stepMatch;
    if (rest) {
      const teRest = directLookup(rest) || translateCore(rest);
      return `దశ ${cur} / ${total}: ${teRest}`;
    }
    return `దశ ${cur} / ${total}`;
  }

  const resendMatch = norm.match(/^Resend\s+(?:code\s+)?in\s+(\d+s?)$/i);
  if (resendMatch) {
    return `${resendMatch[1]} లో మళ్లీ పంపండి`;
  }

  const resendParenMatch = norm.match(/^Resend\s*\((\d+s)\)$/i);
  if (resendParenMatch) {
    return `మళ్లీ పంపండి (${resendParenMatch[1]})`;
  }

  const drPrefixMatch = norm.match(/^Dr\.\s+(.+)$/);
  if (drPrefixMatch && !directLookup(norm)) {
    return `డా. ${drPrefixMatch[1]}`;
  }

  // 4. Date strings like "9 Dec", "9 Dec 2026", "Dec 9, 2026"
  const dayMonthMatch = norm.match(/^(\d{1,2})\s+(Jan|January|Feb|February|Mar|March|Apr|April|May|Jun|June|Jul|July|Aug|August|Sep|Sept|September|Oct|October|Nov|November|Dec|December)(?:\s+(\d{4}))?$/i);
  if (dayMonthMatch) {
    const [, day, mon, yr] = dayMonthMatch;
    const teMon = MONTH_MAP[mon.toLowerCase()];
    if (teMon) return yr ? `${day} ${teMon} ${yr}` : `${day} ${teMon}`;
  }

  const monthDayMatch = norm.match(/^(Jan|January|Feb|February|Mar|March|Apr|April|May|Jun|June|Jul|July|Aug|August|Sep|Sept|September|Oct|October|Nov|November|Dec|December)\s+(\d{1,2}),?(?:\s+(\d{4}))?$/i);
  if (monthDayMatch) {
    const [, mon, day, yr] = monthDayMatch;
    const teMon = MONTH_MAP[mon.toLowerCase()];
    if (teMon) return yr ? `${teMon} ${day}, ${yr}` : `${teMon} ${day}`;
  }

  // 5. Numeric + unit / noun label (e.g. "16 Total", "100 km", "15 mins", "24 hrs", "1 page", "4 Hospitals")
  const numUnitMatch = norm.match(/^([+\-₹]?\d+(?:[.,–\-]\d+)?\+?)\s+([A-Za-z][A-Za-z0-9\s()/&-]*)$/);
  if (numUnitMatch) {
    const [, numPart, rest] = numUnitMatch;
    const translatedRest = directLookup(rest) ?? translateCore(rest);
    if (translatedRest !== rest) {
      return `${numPart} ${translatedRest}`;
    }
  }

  // 6. Parenthetical split (e.g. "100 km (Wide)", "₹0 (Free)", "Expand Radius (100 km)")
  const parenMatch = norm.match(/^(.+?)\s*\(([^)]+)\)(.*)$/);
  if (parenMatch) {
    const [, outerLeft, inner, outerRight] = parenMatch;
    const teLeft = translateCore(outerLeft);
    const teInner = translateCore(inner);
    const teRight = outerRight ? translateCore(outerRight) : '';
    if (teLeft !== outerLeft || teInner !== inner || teRight !== outerRight) {
      return `${teLeft} (${teInner})${teRight}`;
    }
  }

  // 7. Bullet or pipe separated segments ("Report Ready • Awaiting Completion")
  if (norm.includes(' • ')) {
    const parts = norm.split(' • ');
    const translatedParts = parts.map((p) => translateCore(p));
    if (translatedParts.some((tp, idx) => tp !== normalizeWhitespace(parts[idx]))) {
      return translatedParts.join(' • ');
    }
  }

  // 7b. Comma-separated city/state or location pairs ("Tirupati, Andhra Pradesh")
  if (norm.includes(', ')) {
    const parts = norm.split(', ');
    if (parts.length <= 3) {
      const translatedParts = parts.map((p) => directLookup(p) ?? translateCore(p));
      if (translatedParts.every((tp, idx) => tp !== normalizeWhitespace(parts[idx]))) {
        return translatedParts.join(', ');
      }
    }
  }

  // 8. Colon split ("Condition: Fever", "Success Rate: 98%")
  const colonIdx = norm.indexOf(': ');
  if (colonIdx > 0 && colonIdx < 45) {
    const left = norm.slice(0, colonIdx).trim();
    const right = norm.slice(colonIdx + 2).trim();
    const teLeft = directLookup(left) ?? translateCore(left);
    if (teLeft !== left) {
      const teRight = directLookup(right) ?? translateCore(right);
      return `${teLeft}: ${teRight}`;
    }
  }

  return norm;
}

/**
 * Translates an arbitrary DOM text string from English to Telugu while preserving surrounding whitespace.
 */
export function translateTextToTelugu(raw: string): string {
  if (!raw) return raw;
  const wsMatch = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!wsMatch) return raw;
  const [, leading, core, trailing] = wsMatch;
  if (!core) return raw;

  const translated = translateCore(core);
  if (translated === normalizeWhitespace(core)) {
    return raw;
  }
  return `${leading}${translated}${trailing}`;
}
