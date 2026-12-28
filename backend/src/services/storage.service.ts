import fs from 'fs';
import path from 'path';
import { supabaseClient, SUPABASE_URL } from '../config/supabase';
import { PRIVATE_BUCKETS } from '../utils/fileSigning';

export type StorageBucket = 'reports' | 'licenses' | 'avatars' | 'attachments' | 'icons';

const MIME_MAP: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

class StorageService {
  private localUploadsRoot: string;

  constructor() {
    this.localUploadsRoot = path.join(process.cwd(), 'uploads');
    this.ensureLocalDirectories();
  }

  private ensureLocalDirectories() {
    const buckets: StorageBucket[] = ['reports', 'licenses', 'avatars', 'attachments', 'icons'];
    for (const b of buckets) {
      const dir = path.join(this.localUploadsRoot, b);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
  }

  /**
   * Upload a file to Supabase Storage bucket with local backup.
   * Public CDN URL is returned only for public buckets (avatars); private medical/license buckets return a canonical /uploads/<bucket>/<file> path served via signed/authenticated proxy.
   */
  async uploadFile(
    bucket: StorageBucket,
    fileName: string,
    fileBuffer: Buffer,
    mimeType?: string
  ): Promise<{ fileUrl: string; fileName: string; isSupabase: boolean; size: number }> {
    const safeFileName = path.basename(fileName).replace(/[^a-zA-Z0-9._ -]/g, '_');
    const ext = path.extname(safeFileName).toLowerCase();
    const resolvedMime = mimeType || MIME_MAP[ext] || 'application/octet-stream';
    const isPrivateBucket = PRIVATE_BUCKETS.has(bucket);

    // 1. Always write to local storage as resilient persistent cache
    const localBucketDir = path.join(this.localUploadsRoot, bucket);
    if (!fs.existsSync(localBucketDir)) {
      fs.mkdirSync(localBucketDir, { recursive: true });
    }
    const localFilePath = path.join(localBucketDir, safeFileName);
    fs.writeFileSync(localFilePath, fileBuffer);

    // 2. Upload to Supabase Storage if client is configured
    if (supabaseClient) {
      try {
        const { data, error } = await supabaseClient.storage
          .from(bucket)
          .upload(safeFileName, fileBuffer, {
            contentType: resolvedMime,
            upsert: true,
          });

        if (error) {
          console.error(`[StorageService] Supabase upload error in bucket "${bucket}":`, error.message);
        } else if (data) {
          // Remove redundant local disk copy once persisted to Supabase Storage (prevents unbounded disk growth)
          try {
            if (fs.existsSync(localFilePath)) {
              fs.unlinkSync(localFilePath);
            }
          } catch {
            // Best-effort cleanup
          }
          if (isPrivateBucket) {
            return {
              fileUrl: `/uploads/${bucket}/${safeFileName}`,
              fileName: safeFileName,
              isSupabase: true,
              size: fileBuffer.length,
            };
          }

          const { data: publicUrlData } = supabaseClient.storage
            .from(bucket)
            .getPublicUrl(safeFileName);

          const publicUrl = publicUrlData?.publicUrl || `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${safeFileName}`;
          console.log(`[StorageService] Uploaded to Supabase bucket "${bucket}":`, publicUrl);

          return {
            fileUrl: publicUrl,
            fileName: safeFileName,
            isSupabase: true,
            size: fileBuffer.length,
          };
        }
      } catch (err: any) {
        console.error(`[StorageService] Supabase upload exception in bucket "${bucket}":`, err?.message || err);
      }
    }

    // 3. Fallback: Return relative path
    const fallbackUrl = `/uploads/${bucket}/${safeFileName}`;
    return {
      fileUrl: fallbackUrl,
      fileName: safeFileName,
      isSupabase: false,
      size: fileBuffer.length,
    };
  }

  /**
   * Generates a short-lived signed download URL from Supabase private storage when available.
   */
  async createSupabaseSignedUrl(bucket: StorageBucket, fileName: string, expiresInSec = 120): Promise<string | null> {
    if (!supabaseClient) return null;
    try {
      const safeName = path.basename(fileName);
      const { data, error } = await supabaseClient.storage
        .from(bucket)
        .createSignedUrl(safeName, expiresInSec);
      if (error || !data?.signedUrl) return null;
      return data.signedUrl;
    } catch {
      return null;
    }
  }

  /**
   * Delete a file from both Supabase Storage and local disk.
   */
  async deleteFile(bucket: StorageBucket, fileUrlOrName: string): Promise<boolean> {
    const fileName = path.basename(fileUrlOrName);

    // Delete local file
    try {
      const localFilePath = path.join(this.localUploadsRoot, bucket, fileName);
      if (fs.existsSync(localFilePath)) {
        fs.unlinkSync(localFilePath);
      }
    } catch (err) {
      console.error(`[StorageService] Error deleting local file:`, err);
    }

    // Delete from Supabase Storage
    if (supabaseClient) {
      try {
        await supabaseClient.storage.from(bucket).remove([fileName]);
      } catch (err) {
        console.error(`[StorageService] Error deleting Supabase object:`, err);
      }
    }

    return true;
  }

  /**
   * Get file details or content for preview/download.
   */
  async getLocalFilePath(bucket: StorageBucket, fileName: string): Promise<string | null> {
    const localFilePath = path.join(this.localUploadsRoot, bucket, fileName);
    if (fs.existsSync(localFilePath)) {
      return localFilePath;
    }
    return null;
  }
}

export const storageService = new StorageService();

