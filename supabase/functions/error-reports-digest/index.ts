// Issue #213, third part: once a day the new rows of client_error_reports become tasks in
// GitHub Issues, next to the ones the Telegram bot makes. Called by pg_cron through pg_net
// (private.dispatch_error_digest) with the cron token of the project; deployed without JWT
// verification, as send-workout-reminders is. The reasoning lives in digest.js.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { groupReports, issueBody, issueTitle, planDigest, repeatComment, SIGNATURE_MARKER } from "./digest.js";

const REPOSITORY = "ap-creators/gym-app";
const API = `https://api.github.com/repos/${REPOSITORY}`;
const MAX_ROWS = 1000;
// Two thousand tasks and pull requests back: an older task of an error is no longer looked at.
const ISSUE_PAGES = 20;
// The ids travel in the address of the request, which has a limit of its own.
const MARK_CHUNK = 200;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function github(token: string, path: string, init: RequestInit = {}) {
  return fetch(`${API}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "gym-app-error-digest",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    signal: AbortSignal.timeout(25000),
  });
}

// Every task that carries a signature, open or closed. Pull requests come in the same list.
async function signedIssues(token: string) {
  const found = [];
  for (let page = 1; page <= ISSUE_PAGES; page += 1) {
    const response = await github(token, `/issues?state=all&sort=created&direction=desc&per_page=100&page=${page}`);
    if (!response.ok) throw new Error(`GitHub issue list HTTP ${response.status}`);
    const issues = await response.json();
    if (!Array.isArray(issues)) throw new Error("Unexpected GitHub issues response");
    for (const issue of issues) {
      if (!issue.pull_request && typeof issue.body === "string" && issue.body.includes(SIGNATURE_MARKER)) {
        found.push({ number: issue.number, state: issue.state, state_reason: issue.state_reason, closed_at: issue.closed_at, body: issue.body });
      }
    }
    if (issues.length < 100) break;
  }
  return found;
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL"), serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "Backend credentials missing" }, 503);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const key = request.headers.get("x-digest-key") || "";
  if (!key) return json({ error: "Unauthorized" }, 401);
  const { data: authorized, error: authError } = await admin.rpc("gym_verify_push_cron_token", { p_token: key });
  if (authError || !authorized) return json({ error: "Unauthorized" }, 401);
  const token = Deno.env.get("GITHUB_ISSUES_TOKEN");
  if (!token) return json({ error: "GitHub token missing" }, 503);

  const { data: rows, error: readError } = await admin.from("client_error_reports")
    .select("id,created_at,occurred_at,source,screen,build,message,stack,component_stack,user_agent,standalone")
    .is("digested_at", null).order("id", { ascending: true }).limit(MAX_ROWS);
  if (readError) return json({ error: "Unable to read the reports" }, 500);
  if (!rows?.length) return json({ ok: true, reports: 0 });

  let plan;
  try {
    plan = planDigest(groupReports(rows), await signedIssues(token));
  } catch (error) {
    console.error("Error digest: GitHub is not available", error instanceof Error ? error.message : error);
    return json({ error: "GitHub is not available" }, 502);
  }

  const summary = { ok: true, reports: rows.length, created: 0, commented: 0, ignored: 0, waiting: 0, failed: 0 };
  const done: number[] = [];
  for (const step of plan) {
    try {
      if (step.action === "create") {
        const response = await github(token, "/issues", { method: "POST", body: JSON.stringify({ title: issueTitle(step.group), body: issueBody(step.group, { reopenedFrom: step.reopenedFrom }) }) });
        if (!response.ok) throw new Error(`GitHub create HTTP ${response.status}`);
        summary.created += 1;
      } else if (step.action === "comment") {
        const response = await github(token, `/issues/${step.issue}/comments`, { method: "POST", body: JSON.stringify({ body: repeatComment(step.group) }) });
        if (!response.ok) throw new Error(`GitHub comment HTTP ${response.status}`);
        summary.commented += 1;
      } else if (step.action === "ignore") summary.ignored += 1;
      else { summary.waiting += 1; continue; }
      done.push(...step.group.ids);
    } catch (error) {
      // Its rows stay new: the next run tries this group again.
      summary.failed += 1;
      console.error("Error digest: a group was not written", error instanceof Error ? error.message : error);
    }
  }

  const readAt = new Date().toISOString();
  for (let start = 0; start < done.length; start += MARK_CHUNK) {
    const { error: markError } = await admin.from("client_error_reports").update({ digested_at: readAt }).in("id", done.slice(start, start + MARK_CHUNK));
    if (markError) return json({ ...summary, ok: false, error: "The reports were not marked as read" }, 500);
  }
  return json(summary);
});
