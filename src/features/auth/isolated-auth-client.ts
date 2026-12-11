import "server-only";

import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/env";

export function createIsolatedAuthClient(key?: string, timeout?: number) {
  const { supabaseUrl, supabasePublishableKey } = getSupabaseConfig();
  return createClient(supabaseUrl, key ?? supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: timeout ? {
      fetch: (input, init) => {
        const deadline = AbortSignal.timeout(timeout);
        const signal = init?.signal ? AbortSignal.any([deadline, init.signal]) : deadline;
        return fetch(input, { ...init, signal });
      },
    } : undefined,
  });
}
