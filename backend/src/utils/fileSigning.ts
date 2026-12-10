import crypto from 'crypto';
import path from 'path';
import { env } from '../config/env';

export type StorageBucket = 'reports' | 'licenses' | 'avatars' | 'attachments' | 'icons';

export const PRIVATE_BUCKETS = new Set<StorageBucket>(['reports', 'licenses', 'attachments']);

const ALLOWED_DOCUMENT_MIME: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
};

/**
 * Validates extension, MIME type, size (<= 10MB), and binary magic header for user-uploaded PDF/JPEG/PNG documents.
 */
export function validateUploadedDocument(
  fileBuffer: Buffer,
  options: { mimeType?: string; fileName?: string; maxBytes?: number }
): { ok: true; ext: string; mimeType: string } | { ok: false; message: string } {
  const maxBytes = options.maxBytes ?? 10 * 1024 * 1024;
  if (!fileBuffer || fileBuffer.length === 0) {
    return { ok: false, message: 'Uploaded file is empty.' };
  }
  if (fileBuffer.length > maxBytes) {
    return { ok: false, message: `File size exceeds maximum permitted limit of ${Math.round(maxBytes / (1024 * 1024))}MB.` };
  }

  const normalizedMime = (options.mimeType || '').toLowerCase().split(';')[0].trim();
  const rawExt = options.fileName ? path.extname(options.fileName).toLowerCase() : '';
  const allowedExts = new Set(['.pdf', '.jpg', '.jpeg', '.png']);

  let resolvedExt = '';
  if (normalizedMime && ALLOWED_DOCUMENT_MIME[normalizedMime]) {
    resolvedExt = ALLOWED_DOCUMENT_MIME[normalizedMime];
  } else if (rawExt && allowedExts.has(rawExt)) {
    resolvedExt = rawExt;
  } else {
    return { ok: false, message: 'Invalid file type. Only PDF, JPEG, and PNG files are allowed.' };
  }

  if (rawExt && !allowedExts.has(rawExt)) {
    return { ok: false, message: 'Invalid file extension. Only .pdf, .jpg, .jpeg, and .png are allowed.' };
  }

  const isPdf = fileBuffer.length >= 4 && fileBuffer.toString('ascii', 0, 4) === '%PDF';
  const isPng =
    fileBuffer.length >= 8 &&
    fileBuffer[0] === 0x89 &&
    fileBuffer[1] === 0x50 &&
    fileBuffer[2] === 0x4e &&
    fileBuffer[3] === 0x47;
  const isJpg =
    fileBuffer.length >= 3 &&
    fileBuffer[0] === 0xff &&
    fileBuffer[1] === 0xd8 &&
    fileBuffer[2] === 0xff;

  if (resolvedExt === '.pdf' && !isPdf) {
    return { ok: false, message: 'Invalid PDF file signature.' };
  }
  if ((resolvedExt === '.jpg' || resolvedExt === '.jpeg') && !isJpg) {
    return { ok: false, message: 'Invalid JPEG file signature.' };
  }
  if (resolvedExt === '.png' && !isPng) {
    return { ok: false, message: 'Invalid PNG file signature.' };
  }

  const canonicalMime =
    resolvedExt === '.pdf'
      ? 'application/pdf'
      : resolvedExt === '.png'
        ? 'image/png'
        : 'image/jpeg';

  return { ok: true, ext: resolvedExt, mimeType: canonicalMime };
}

function getSigningSecret(): string {
  return (env.JWT_SECRET || process.env.JWT_SECRET || '').trim();
}

/**
 * Extracts private bucket and safe basename if the input refers to a protected MediQuee file.
 */
export function parsePrivateFileReference(rawUrl: string): { bucket: StorageBucket; fileName: string } | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;

  const trimmed = rawUrl.trim();
  const matchLocal = trimmed.match(/^\/?uploads\/(reports|licenses|attachments)\/([^?#]+)(?:\?.*)?$/i);
  if (matchLocal) {
    return {
      bucket: matchLocal[1].toLowerCase() as StorageBucket,
      fileName: decodeURIComponent(path.basename(matchLocal[2])),
    };
  }

  const matchSupabase = trimmed.match(
    /^https?:\/\/[^/]+\/storage\/v1\/object\/(?:public|sign)\/(reports|licenses|attachments)\/([^?#]+)(?:\?.*)?$/i
  );
  if (matchSupabase) {
    return {
      bucket: matchSupabase[1].toLowerCase() as StorageBucket,
      fileName: decodeURIComponent(path.basename(matchSupabase[2])),
    };
  }

  return null;
}

/**
 * Generates an HMAC-SHA256 signature for short-lived private file access.
 */
export function computeFileSignature(bucket: StorageBucket, fileName: string, expUnixSec: number): string {
  const secret = getSigningSecret();
  if (!secret) {
    throw new Error('Server signing secret not configured');
  }
  return crypto
    .createHmac('sha256', secret)
    .update(`${bucket}:${fileName}:${expUnixSec}`)
    .digest('hex');
}

/**
 * Verifies short-lived HMAC-SHA256 signature and expiration for a private file.
 */
export function verifyPrivateFileSignature(
  bucket: StorageBucket,
  fileName: string,
  expParam: unknown,
  sigParam: unknown
): boolean {
  if (!PRIVATE_BUCKETS.has(bucket)) return false;

  const expStr = Array.isArray(expParam) ? String(expParam[0] || '') : String(expParam || '');
  const sigStr = Array.isArray(sigParam) ? String(sigParam[0] || '') : String(sigParam || '');
  if (!/^\d+$/.test(expStr) || !/^[a-f0-9]{64}$/i.test(sigStr)) {
    return false;
  }

  const expUnixSec = Number.parseInt(expStr, 10);
  if (!Number.isFinite(expUnixSec) || Math.floor(Date.now() / 1000) > expUnixSec) {
    return false;
  }

  try {
    const expected = computeFileSignature(bucket, fileName, expUnixSec);
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(sigStr.toLowerCase(), 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/**
 * Converts a private bucket URL or /uploads/<private>/<file> path into a signed short-lived /uploads/<bucket>/<file>?exp=...&sig=... URL.
 * Leaves public URLs (such as avatars or icons) untouched.
 */
export function signPrivateFileUrl(rawUrl: string, ttlSeconds = 7200): string {
  const parsed = parsePrivateFileReference(rawUrl);
  if (!parsed) return rawUrl;

  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = computeFileSignature(parsed.bucket, parsed.fileName, exp);
  return `/uploads/${parsed.bucket}/${encodeURIComponent(parsed.fileName)}?exp=${exp}&sig=${sig}`;
}

/**
 * Walks authenticated API response objects and signs any private file URL strings for short-lived browser viewing.
 */
export function signPrivateUrlsInPayload(payload: unknown, ttlSeconds = 7200): unknown {
  if (!payload) return payload;
  if (typeof payload === 'string') {
    return parsePrivateFileReference(payload) ? signPrivateFileUrl(payload, ttlSeconds) : payload;
  }
  if (Array.isArray(payload)) {
    return payload.map((item) => signPrivateUrlsInPayload(item, ttlSeconds));
  }
  if (payload instanceof Date) {
    return payload;
  }
  if (typeof payload === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(payload as Record<string, unknown>)) {
      if (typeof val === 'string' && (key === 'fileUrl' || key === 'reportUrl' || key === 'paymentProofUrl' || key === 'licenseDocumentUrl' || key === 'labLicenseDocumentUrl' || key === 'url')) {
        out[key] = signPrivateFileUrl(val, ttlSeconds);
      } else if (val && typeof val === 'object') {
        out[key] = signPrivateUrlsInPayload(val, ttlSeconds);
      } else {
        out[key] = val;
      }
    }
    return out;
  }
  return payload;
}
