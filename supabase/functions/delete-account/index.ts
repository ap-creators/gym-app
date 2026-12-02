import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const USER_STORAGE_BUCKETS = ["account-avatars", "exercise-videos", "program-covers"];

// The app calls this function from the browser, so every response needs the CORS headers,
// errors included: without them the browser hides the answer behind "Failed to fetch".
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

async function collectFiles(admin: ReturnType<typeof createClient>, bucket: string, prefix: string): Promise<string[]> {
  const files: string[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: 100, offset, sortBy: { column: "name", order: "asc" } });
    if (error) {
      if (String(error.message || "").toLowerCase().includes("bucket not found")) return files;
      throw error;
    }
    const rows = data ?? [];
    for (const item of rows) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id) files.push(path);
      else files.push(...await collectFiles(admin, bucket, path));
    }
    if (rows.length < 100) break;
    offset += rows.length;
  }
  return files;
}

async function removeUserStorage(admin: ReturnType<typeof createClient>, userId: string) {
  for (const bucket of USER_STORAGE_BUCKETS) {
    const paths = await collectFiles(admin, bucket, userId);
    for (let index = 0; index < paths.length; index += 100) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(index, index + 100));
      if (error) throw error;
    }
  }
}

Deno.serve(async (req) => {
  // The preflight carries no token and must never reach the deletion below.
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return json({ error: "Unauthorized" }, 401);
  }

  let body: { confirm?: boolean } = {};
  try { body = await req.json(); } catch { body = {}; }
  if (body.confirm !== true) {
    return json({ error: "Deletion confirmation required" }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: "Server is not configured" }, 500);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const token = authHeader.slice(7);
  const { data: { user }, error: userError } = await admin.auth.getUser(token);
  if (userError || !user) {
    return json({ error: "Unauthorized" }, 401);
  }

  try {
    await removeUserStorage(admin, user.id);
  } catch (storageError) {
    console.error("Unable to delete account storage", storageError);
    return json({ error: "Unable to delete account storage" }, 500);
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteError) {
    console.error("Unable to delete auth user", deleteError);
    return json({ error: "Unable to delete account" }, 500);
  }

  return json({ ok: true });
});
