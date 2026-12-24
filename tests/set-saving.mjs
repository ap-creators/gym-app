import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Every set is saved by one writer as its two numbers (#206), whatever the exercise.
// A stand-in for supabase-js: `answer` decides what the update returns.
let payload;
let calls = 0;
let answer = 'ok';
const errors = {
  ok: null,
  offline: { message: 'TypeError: Load failed', details: '', hint: '', code: '' },
  refused: { message: 'new row violates check constraint "performed_sets_reps_check"', code: '23514' },
};
const client = {
  auth: { getUser: async () => ({ data: { user: null } }) },
  from(table) {
    assert.equal(table, 'performed_sets');
    return {
      update(value) { calls += 1; payload = value; return this; },
      async eq(key, value) { assert.deepEqual([key, value], ['id', 'set']); return { error: errors[answer] }; },
    };
  },
};
globalThis.__savingTest = { client, resilience: await import('../src/lib/requestResilience.js') };
const source = readFileSync(new URL('../src/lib/workoutSessions.js', import.meta.url), 'utf8');
const { updatePerformedSet } = await import(`data:text/javascript;base64,${Buffer.from(source
  .replace("import { supabase } from './supabase.js';", 'const supabase=globalThis.__savingTest.client;')
  .replace(/import \{([^}]*)\} from '\.\/requestResilience\.js';/, 'const {$1}=globalThis.__savingTest.resilience;')
  .replace("from './setResult.js'", `from '${new URL('../src/lib/setResult.js', import.meta.url)}'`)
  .replace("from './exercisePredecessors.js'", `from '${new URL('../src/lib/exercisePredecessors.js', import.meta.url)}'`)).toString('base64')}`);

const values = { setType: 'working', completed: true, weight: '42.5', reps: '8', completedAt: '2026-10-15T09:00:00.000Z' };
await updatePerformedSet('set', values);
assert.deepEqual({ ...payload, updated_at: null }, { set_type: 'working', weight: 42.5, reps: 8, completed: true, completed_at: values.completedAt, updated_at: null },
  'the two numbers; a corrected set keeps the time it was done');
await updatePerformedSet('set', { ...values, weight: '', completedAt: null });
assert.equal(payload.weight, null, 'an empty field is no number, not a zero');
assert.ok(Date.now() - Date.parse(payload.completed_at) < 60_000, 'a set ticked now is done now');
await updatePerformedSet('set', { ...values, completed: false });
assert.deepEqual([payload.completed, payload.completed_at], [false, null]);
assert.equal('result_v2' in payload, false, 'the archive of the former format is not written');

// Issue #64, #179: a lost connection speaks of the internet, refused values of the values.
answer = 'offline';
const before = calls;
await assert.rejects(updatePerformedSet('set', values), (error) => /интернет/.test(error.message) && !error.invalidValues);
assert.equal(calls, before + 1);
answer = 'refused';
await assert.rejects(updatePerformedSet('set', values), (error) => error.invalidValues === true && /допустимого диапазона/.test(error.message));

delete globalThis.__savingTest;
console.log('Set saving: one writer, two numbers, the time of the set kept, failures named apart.');
