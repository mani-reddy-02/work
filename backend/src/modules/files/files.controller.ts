import { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import jwt from 'jsonwebtoken';
import { prisma } from '../../config/prisma';
import { StorageBucket, storageService } from '../../services/storage.service';
import { SUPABASE_URL } from '../../config/supabase';
import { env } from '../../config/env';
import {
  PRIVATE_BUCKETS,
  parsePrivateFileReference,
  verifyPrivateFileSignature,
} from '../../utils/fileSigning';

const MIME_MAP: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
};

const ALLOWED_BUCKETS = new Set<StorageBucket>(['reports', 'licenses', 'attachments', 'avatars', 'icons']);
const SAFE_FILENAME_PATTERN = /^[a-zA-Z0-9._ -]+$/;

function resolveLocalUploadPath(bucket: StorageBucket, fileName: string): string | null {
  const candidates = [
    path.join(process.cwd(), 'uploads', bucket, fileName),
    path.resolve(__dirname, '../../../uploads', bucket, fileName),
    path.resolve(__dirname, '../../../../uploads', bucket, fileName),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function isTrustedRedirectUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;

    if (SUPABASE_URL) {
      try {
        const supabaseOrigin = new URL(SUPABASE_URL).origin;
        if (parsed.origin === supabaseOrigin) return true;
      } catch {
        // Ignore malformed SUPABASE_URL
      }
    }

    return /^([a-z0-9-]+\.)?mediquee\.in$/i.test(parsed.hostname) && parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

async function hasValidBearerJwt(req: Request): Promise<boolean> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return false;
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as { userId?: string };
    if (!decoded?.userId) return false;
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { active: true },
    });
    return Boolean(user?.active);
  } catch {
    return false;
  }
}

export const viewFileHandler = (bucket: StorageBucket) => {
  return async (req: Request, res: Response) => {
    try {
      if (!ALLOWED_BUCKETS.has(bucket)) {
        return res.status(400).send('Invalid bucket');
      }

      const rawParam = req.params.filename;
      const rawFileName = Array.isArray(rawParam) ? rawParam[0] : (rawParam || '');
      const fileName = path.basename(rawFileName);
      if (
        !fileName ||
        fileName === '.' ||
        fileName === '..' ||
        fileName.includes('..') ||
        !SAFE_FILENAME_PATTERN.test(fileName)
      ) {
        return res.status(400).send('Invalid file name');
      }

      // Enforce signed-URL authorization on sensitive medical/license buckets
      if (PRIVATE_BUCKETS.has(bucket)) {
        const signedValid = verifyPrivateFileSignature(bucket, fileName, req.query.exp, req.query.sig);
        if (!signedValid) {
          return res.status(401).json({
            success: false,
            error: { code: 'UNAUTHORIZED', message: 'Valid signed link required to access private documents.' },
          });
        }
      }

      const ext = path.extname(fileName).toLowerCase();
      const mimeType = MIME_MAP[ext] || 'application/octet-stream';
      const localFilePath = resolveLocalUploadPath(bucket, fileName);
      const safeHeaderFileName = fileName.replace(/["\r\n]/g, '');

      // Allow verified MediQuee web portals (e.g. https://mediquee.in embedding https://api.mediquee.in) to preview reports/licenses in iframes
      res.removeHeader('X-Frame-Options');

      const applyInlineHeaders = () => {
        // Prevent untrusted SVG script execution; allow server-generated e-prescription HTML only with strict sandbox CSP
        const safeMimeType = ext === '.svg' ? 'text/plain; charset=utf-8' : mimeType;
        const frameAncestors = "frame-ancestors 'self' https://mediquee.in https://*.mediquee.in http://localhost:* http://127.0.0.1:*";
        if (ext === '.html') {
          res.setHeader('Content-Security-Policy', `default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; ${frameAncestors};`);
        } else {
          res.setHeader('Content-Security-Policy', `${frameAncestors};`);
        }
        res.setHeader('Content-Type', safeMimeType);
        res.setHeader('Content-Disposition', `inline; filename="${safeHeaderFileName}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, no-store');
      };

      // Check if file exists locally
      if (localFilePath) {
        applyInlineHeaders();
        return fs.createReadStream(localFilePath).pipe(res);
      }

      // Fetch from Supabase Storage using short-lived signed URL for private buckets
      if (PRIVATE_BUCKETS.has(bucket)) {
        const signedUrl = await storageService.createSupabaseSignedUrl(bucket, fileName, 120);
        if (signedUrl) {
          // Supabase Storage forces text/plain on .html files; stream server-generated HTML e-prescriptions directly with sandboxed text/html + CSP
          if (ext === '.html') {
            const upstreamRes = await fetch(signedUrl, { signal: AbortSignal.timeout(8000) });
            if (upstreamRes.ok) {
              const htmlBuf = Buffer.from(await upstreamRes.arrayBuffer());
              applyInlineHeaders();
              return res.send(htmlBuf);
            }
          }
          res.setHeader('Cache-Control', 'private, no-store');
          return res.redirect(302, signedUrl);
        }
      } else if (SUPABASE_URL) {
        const supabasePublicUrl = `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${encodeURIComponent(fileName)}`;
        try {
          const headRes = await fetch(supabasePublicUrl, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
          if (headRes.ok) {
            return res.redirect(302, supabasePublicUrl);
          }
        } catch {
          // Fall through to 404
        }
      }

      return res.status(404).json({ success: false, message: 'File not found' });
    } catch (error) {
      console.error(`[viewFileHandler] Error serving file from bucket "${bucket}":`, error);
      res.status(500).send('Internal server error streaming file');
    }
  };
};

export const universalFileProxy = async (req: Request, res: Response) => {
  try {
    const rawUrl = (req.query.url as string) || '';
    if (!rawUrl) {
      return res.status(400).json({ success: false, message: 'URL query parameter required' });
    }

    const privateRef = parsePrivateFileReference(rawUrl);
    if (privateRef) {
      req.params.filename = privateRef.fileName;
      return viewFileHandler(privateRef.bucket)(req, res);
    }

    // Only allow redirects to trusted MediQuee / Supabase public storage origins (prevent Open Redirect & SSRF)
    if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
      if (!isTrustedRedirectUrl(rawUrl)) {
        return res.status(403).json({ success: false, message: 'Forbidden: Untrusted external file URL' });
      }
      if (!(await hasValidBearerJwt(req))) {
        return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      }
      return res.redirect(302, rawUrl);
    }

    // Relative URL like /uploads/avatars/abc.png
    const cleanPath = rawUrl.replace(/^\/+/, '');
    const parts = cleanPath.split('/');
    if (parts[0] === 'uploads' && parts.length >= 3 && ALLOWED_BUCKETS.has(parts[1] as StorageBucket)) {
      const bucket = parts[1] as StorageBucket;
      const fileName = parts.slice(2).join('/');
      req.params.filename = fileName;
      return viewFileHandler(bucket)(req, res);
    }

    return res.status(404).send('File not found');
  } catch (error) {
    console.error('[universalFileProxy] Error:', error);
    res.status(500).send('Internal server error');
  }
};
