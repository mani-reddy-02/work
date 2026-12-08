import 'dotenv/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://xwljwbkmxzcprgmvcsym.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY || '';

let supabaseClient: SupabaseClient | null = null;

if (SUPABASE_KEY) {
  try {
    // Provide a fallback transport on Node <22 (missing global WebSocket) so Realtime init does not throw when only Storage is used.
    const transport =
      typeof WebSocket !== 'undefined'
        ? WebSocket
        : (class Node20DisabledRealtimeTransport {
            constructor() {
              throw new Error('Realtime WebSocket transport is unavailable on Node.js < 22');
            }
          } as any);

    supabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      realtime: {
        transport,
      },
    });
    console.log('[Supabase Storage] Supabase client initialized successfully with project:', SUPABASE_URL);
  } catch (error) {
    console.error('[Supabase Storage] Failed to initialize Supabase client:', error);
    supabaseClient = null;
  }
} else {
  console.warn('[Supabase Storage] No SUPABASE_SERVICE_ROLE_KEY or SUPABASE_KEY found in environment. Local resilient storage fallback enabled.');
}

export { supabaseClient, SUPABASE_URL };

