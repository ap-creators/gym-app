import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// Every bucket that keeps a person's files under a folder named by their ID.
const USER_STORAGE_BUCKETS = ["account-avatars", "exercise-photos", "exercise-videos", "program-covers", "progress-photos"];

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

type UserFiles = { bucket: string; paths: string[] }[];

// Only reads: the list is taken while the account still exists and used after it is gone.
async function listUserStorage(admin: ReturnType<typeof createClient>, userId: string): Promise<UserFiles> {
  const found: UserFiles = [];
  for (const bucket of USER_STORAGE_BUCKETS) {
    const paths = await collectFiles(admin, bucket, userId);
    if (paths.length) found.push({ bucket, paths });
  }
  return found;
}

// Goes on after a failure, so that one bucket in trouble does not keep the files of the others.
async function removeUserStorage(admin: ReturnType<typeof createClient>, files: UserFiles): Promise<string[]> {
  const failed: string[] = [];
  for (const { bucket, paths } of files) {
    for (let index = 0; index < paths.length; index += 100) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(index, index + 100));
      if (error) {
        console.error("Unable to delete account storage", bucket, error);
        if (!failed.includes(bucket)) failed.push(bucket);
      }
    }
  }
  return failed;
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

  // The account goes first and the files after it (#313). The other way round a refused
  // deletion left the person in the app without their photos, videos and covers.
  let files: UserFiles;
  try {
    files = await listUserStorage(admin, user.id);
  } catch (storageError) {
    console.error("Unable to list account storage", storageError);
    return json({ error: "Unable to delete account storage" }, 500);
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteError) {
    console.error("Unable to delete auth user", deleteError);
    return json({ error: "Unable to delete account" }, 500);
  }

  // The account is gone, so the answer is a success whatever happens to the files: an error
  // here would tell the person «не удалось» about an account that no longer exists.
  const failed = await removeUserStorage(admin, files);
  if (failed.length) console.error("Files of a deleted account are left in storage", user.id, failed);

  return json({ ok: true });
});
