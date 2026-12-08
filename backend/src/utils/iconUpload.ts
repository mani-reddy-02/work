import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DEFAULT_ICONS_DIR = path.join(process.cwd(), 'uploads/icons');
const MAX_ICON_BYTES = 1024 * 1024; // 1 MB cap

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
    if (/^data:image\/svg/i.test(trimmed) || !/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(trimmed)) {
      throw badIconError('Unsupported icon format. Only PNG, JPEG, and WebP data URIs are allowed.');
    }

    const commaIdx = trimmed.indexOf(',');
    const base64Body = commaIdx >= 0 ? trimmed.slice(commaIdx + 1) : '';
    const fileBuffer = Buffer.from(base64Body, 'base64');

    if (fileBuffer.length === 0 || fileBuffer.length > MAX_ICON_BYTES) {
      throw badIconError('Icon image must be non-empty and under 1 MB.');
    }

    const headText = fileBuffer.slice(0, 256).toString('utf8').toLowerCase();
    if (headText.includes('<svg') || headText.includes('<script') || headText.includes('<html')) {
      throw badIconError('Active SVG/HTML payloads are rejected in icon uploads.');
    }

    const ext = detectAllowedImageExt(fileBuffer);
    if (!ext) {
      throw badIconError('Invalid image signature. Only valid PNG, JPEG, and WebP binaries are allowed.');
    }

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

