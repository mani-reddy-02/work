import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { storageService, StorageBucket } from '../services/storage.service';

const DEFAULT_ICONS_DIR = path.join(process.cwd(), 'uploads/icons');
const MAX_ICON_BYTES = 1024 * 1024; // 1 MB cap
const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB cap

const EXT_TO_MIME: Record<'.png' | '.jpg' | '.webp', string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
};

function badIconError(message: string): Error & { statusCode: number; code: string } {
  const err = new Error(message) as Error & { statusCode: number; code: string };
  err.statusCode = 400;
  err.code = 'INVALID_ICON';
  return err;
}

function detectAllowedImageExt(buf: Buffer): '.png' | '.jpg' | '.webp' | null {
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return '.png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return '.jpg';
  }
  if (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return '.webp';
  }
  return null;
}

function parseImageDataUri(
  dataUri: string,
  maxBytes: number,
  label: string
): { fileBuffer: Buffer; ext: '.png' | '.jpg' | '.webp'; mimeType: string } {
  if (/^data:image\/svg/i.test(dataUri) || !/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(dataUri)) {
    throw badIconError(`Unsupported ${label} format. Only PNG, JPEG, and WebP data URIs are allowed.`);
  }

  const commaIdx = dataUri.indexOf(',');
  const base64Body = commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : '';
  const fileBuffer = Buffer.from(base64Body, 'base64');

  if (fileBuffer.length === 0 || fileBuffer.length > maxBytes) {
    const limitMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    throw badIconError(`${label} image must be non-empty and under ${limitMb} MB.`);
  }

  const headText = fileBuffer.slice(0, 256).toString('utf8').toLowerCase();
  if (headText.includes('<svg') || headText.includes('<script') || headText.includes('<html')) {
    throw badIconError(`Active SVG/HTML payloads are rejected in ${label} uploads.`);
  }

  const ext = detectAllowedImageExt(fileBuffer);
  if (!ext) {
    throw badIconError('Invalid image signature. Only valid PNG, JPEG, and WebP binaries are allowed.');
  }

  return { fileBuffer, ext, mimeType: EXT_TO_MIME[ext] };
}

/**
 * Shared safe icon processor.
 * Allows existing /icons/, /optimized/, /uploads/, and http(s) URLs, validates PNG/JPEG/WebP
 * base64 uploads (<= 1 MB, binary magic-byte verified, SVG/HTML rejected), and writes to uploads/icons/.
 */
export function processIconUpload(
  iconData: string | undefined | null,
  options: { prefix?: string; allowBareOptimized?: boolean; uploadsDir?: string } = {}
): string | undefined {
  if (!iconData) return undefined;
  const trimmed = String(iconData).trim();
  if (!trimmed) return undefined;

  if (
    trimmed.startsWith('/icons/') ||
    trimmed.startsWith('/optimized/') ||
    trimmed.startsWith('/uploads/') ||
    /^https?:\/\//i.test(trimmed)
  ) {
    return trimmed;
  }

  if (trimmed.startsWith('data:')) {
    const { fileBuffer, ext } = parseImageDataUri(trimmed, MAX_ICON_BYTES, 'Icon');

    const targetDir = options.uploadsDir || DEFAULT_ICONS_DIR;
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const prefix = (options.prefix || 'icon').replace(/[^a-z0-9_-]/gi, '');
    const suffix = crypto.randomBytes(6).toString('hex');
    const safeFileName = `${Date.now()}-${suffix}-${prefix}${ext}`;
    fs.writeFileSync(path.join(targetDir, safeFileName), fileBuffer);
    return `/uploads/icons/${safeFileName}`;
  }

  if (/^(javascript|vbscript|file):/i.test(trimmed)) {
    throw badIconError('Invalid icon URL scheme.');
  }

  if (options.allowBareOptimized && !trimmed.startsWith('/')) {
    return `/optimized/${trimmed}`;
  }

  return trimmed;
}

interface StorageImageOptions {
  maxBytes: number;
  label: string;
  prefix: string;
  bucket: StorageBucket;
}

async function processPublicImageUpload(
  imageData: string | undefined | null,
  options: StorageImageOptions
): Promise<string | null | undefined> {
  if (imageData === undefined) return undefined;
  if (imageData === null) return null;
  const trimmed = String(imageData).trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('/') || /^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  if (trimmed.startsWith('data:')) {
    const { fileBuffer, ext, mimeType } = parseImageDataUri(trimmed, options.maxBytes, options.label);
    const suffix = crypto.randomBytes(6).toString('hex');
    const safePrefix = options.prefix.replace(/[^a-z0-9_-]/gi, '') || 'file';
    const fileName = `${safePrefix}-${Date.now()}-${suffix}${ext}`;
    const uploaded = await storageService.uploadFile(options.bucket, fileName, fileBuffer, mimeType);
    return uploaded.fileUrl;
  }

  if (/^(javascript|vbscript|file):/i.test(trimmed)) {
    throw badIconError(`Invalid ${options.label.toLowerCase()} URL scheme.`);
  }

  return trimmed;
}

/**
 * Offloads inline base64 image avatars into StorageService (`avatars` bucket / local disk)
 * so multi-hundred-KB blobs are never stored inside PostgreSQL text columns.
 */
export async function processAvatarUpload(
  avatarData: string | undefined | null
): Promise<string | null | undefined> {
  return processPublicImageUpload(avatarData, {
    maxBytes: MAX_AVATAR_BYTES,
    label: 'Avatar',
    prefix: 'avatar',
    bucket: 'avatars',
  });
}

/**
 * Uploads PNG/JPEG/WebP data URI icons to StorageService (`icons` Supabase bucket + local disk)
 * so insurance logos work consistently across local dev and production deployments.
 */
export async function processIconUploadToStorage(
  iconData: string | undefined | null,
  options: { prefix?: string; bucket?: StorageBucket } = {}
): Promise<string | null | undefined> {
  return processPublicImageUpload(iconData, {
    maxBytes: MAX_AVATAR_BYTES,
    label: 'Icon',
    prefix: options.prefix || 'icon',
    bucket: options.bucket || 'icons',
  });
}

