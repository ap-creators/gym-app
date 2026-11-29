import { supabase } from './supabase.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function extractProgramShareCode(value) {
  const input = String(value || '').trim();
  if (UUID_PATTERN.test(input)) return input.toLowerCase();
  try {
    const url = new URL(input, window.location.origin);
    const code = url.searchParams.get('program_share');
    return UUID_PATTERN.test(code || '') ? code.toLowerCase() : '';
  } catch { return ''; }
}

export function incomingProgramShareCode() {
  if (typeof window === 'undefined') return '';
  return extractProgramShareCode(new URLSearchParams(window.location.search).get('program_share'));
}

export function buildProgramShareUrl(code) {
  const base = import.meta.env.BASE_URL || '/';
  const url = new URL(base, window.location.origin);
  url.searchParams.set('program_share', code);
  return url.toString();
}

export async function createProgramShare(programId) {
  const { data, error } = await supabase.rpc('create_program_share', { p_program_id: programId });
  if (error || !data) throw new Error(error?.message || 'Не удалось создать ссылку на программу.');
  return data;
}

export async function listProgramShares(programId) {
  const { data, error } = await supabase.from('program_shares')
    .select('code,created_at,expires_at')
    .eq('source_program_id', programId)
    .is('revoked_at',null)
    .gt('expires_at',new Date().toISOString())
    .order('created_at',{ascending:false});
  if (error) throw new Error('Не удалось загрузить ссылки на программу.');
  return data || [];
}

export async function revokeProgramShare(code) {
  const { data, error } = await supabase.from('program_shares').delete().eq('code',code).select('code').single();
  if (error || !data) throw new Error('Не удалось отозвать ссылку.');
}

export async function previewProgramShare(code) {
  const { data, error } = await supabase.rpc('preview_program_share', { p_code: code });
  if (error || !data) throw new Error('Приглашение не найдено или срок ссылки истёк.');
  return data;
}

export async function acceptProgramShare(code) {
  const { data, error } = await supabase.rpc('accept_program_share', { p_code: code });
  if (error || !data) throw new Error(error?.message || 'Не удалось принять программу.');
  // The program is already accepted: a cover that could not be copied now is retried later.
  await claimSharedProgramCovers({ force: true });
  return data;
}

const PROGRAM_COVERS_BUCKET = 'program-covers';
const COVER_CONTENT_TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
let coverClaimRun = null;
let coverClaimSettled = false;

async function copyCoverFile(bucket, sourcePath, targetPath, contentType) {
  const copied = await bucket.copy(sourcePath, targetPath);
  if (!copied.error) return true;
  // Same result without the server-side copy: read the sharer's file and upload it as own.
  const file = await bucket.download(sourcePath);
  if (file.error || !file.data) return false;
  const uploaded = await bucket.upload(targetPath, file.data, { cacheControl: '3600', contentType, upsert: false });
  return !uploaded.error;
}

// Returns true when no received program is left waiting for its cover.
async function copyPendingSharedCovers() {
  const { data: receipts, error } = await supabase.from('program_share_receipts')
    .select('share_code, received_program_id, cover_source_path')
    .not('cover_source_path', 'is', null);
  if (error) return false;
  if (!receipts?.length) return true;
  const { data: { session } } = await supabase.auth.getSession();
  const userId = session?.user?.id;
  if (!userId) return false;
  const bucket = supabase.storage.from(PROGRAM_COVERS_BUCKET);
  let settled = true;
  for (const receipt of receipts) {
    const extension = String(receipt.cover_source_path).split('.').pop().toLowerCase();
    const contentType = COVER_CONTENT_TYPES[extension];
    let copyPath = null;
    if (receipt.received_program_id && contentType) {
      const targetPath = `${userId}/${receipt.received_program_id}/${crypto.randomUUID()}.${extension}`;
      if (await copyCoverFile(bucket, receipt.cover_source_path, targetPath, contentType)) copyPath = targetPath;
    }
    // The server sets the cover and ends the read access to the sharer's file. Without a copy
    // it keeps the program waiting only while the sharer's file still exists.
    const { data: claimed, error: claimError } = await supabase.rpc('claim_shared_program_cover', {
      p_share_code: receipt.share_code, p_cover_path: copyPath,
    });
    if (copyPath && claimed !== true) await bucket.remove([copyPath]);
    if (claimError || !copyPath) settled = false;
  }
  return settled;
}

/**
 * A received program is a full copy, but SQL cannot copy a Storage file: the recipient's app
 * copies the cover into the recipient's own folder. Runs after accepting a share and once per
 * app session before the program list, which also repairs programs received earlier.
 * Never throws: a program without a cover is still usable.
 */
export async function claimSharedProgramCovers({ force = false } = {}) {
  while (coverClaimRun) await coverClaimRun;
  if (coverClaimSettled && !force) return;
  coverClaimRun = copyPendingSharedCovers()
    .then((settled) => { coverClaimSettled = settled; })
    .catch((error) => { console.warn('Unable to copy the covers of received programs:', error); })
    .finally(() => { coverClaimRun = null; });
  await coverClaimRun;
}
