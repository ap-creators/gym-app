import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createBackend } from './smoke/backend.mjs';
import { newCompletedExercises, completedAdditionsPayload } from '../src/lib/completedWorkoutEdits.js';

const backend = await createBackend();
try {
  assert.deepEqual(backend.problems, []);
  const signup = async name => (await backend.handle(null, {kind:'auth',action:'signUp',email:name+'@test.example',password:'password123',data:{display_name:name}})).data.user.id;
  const alice = await signup('alice'), bob = await signup('bob');
  const rpc = (user, name, args) => backend.handle(user, {kind:'rpc',name,args});
  const run = async (name, args, user = alice) => {const result = await rpc(user,name,args); assert.equal(result.error,null,JSON.stringify(result.error)); return result.data;};
  const day = (await backend.rows('select current_date::text as today'))[0].today;
  const workout = await run('start_standalone_workout',{p_local_date:day});
  const session = (await backend.rows('select id from workout_sessions where scheduled_workout_id=$1',[workout]))[0].id;
  const exercises = await backend.rows("select id,name from exercises where owner_id is null and status is distinct from 'retired' order by id limit 3");
  const extra = newCompletedExercises([exercises[0]],2,null);
  const superset = newCompletedExercises(exercises.slice(1),3,60);
  const draft = {[extra[0].sets[0].id]:{weight:'20',reps:'10',completed:true},[extra[0].sets[1].id]:{weight:'25',reps:'8',completed:false}};
  // An added exercise without repetitions in any set is refused before anything is sent.
  assert.throws(() => completedAdditionsPayload([...extra,...superset],draft), /нет ни одного подхода с повторами/);
  for (const member of superset) draft[member.sets[0].id] = {weight:'',reps:'12',completed:true};
  const payload = completedAdditionsPayload([...extra,...superset],draft);
  const args = {p_session_id:session,p_exercises:payload};
  assert.ok((await rpc(alice,'add_completed_workout_exercises',args)).error,'cannot add retrospective rows to an active session');
  await run('complete_workout',{p_workout_session_id:session});
  assert.ok((await rpc(bob,'add_completed_workout_exercises',args)).error,'not another user’s session');
  assert.ok((await rpc(null,'add_completed_workout_exercises',args)).error,'not anonymous');
  await run('add_completed_workout_exercises',args);
  await run('add_completed_workout_exercises',args); // lost response / repeat
  const rows = await backend.rows('select id, superset_group::text as grp, position from workout_session_exercises where workout_session_id=$1 order by position',[session]);
  assert.deepEqual(rows.map(row=>row.id),[...extra,...superset].map(e=>e.id));
  assert.equal(rows[1].grp,rows[2].grp); assert.equal(rows[0].grp,null);
  const sets = await backend.rows('select id, weight::float8 as weight, reps, completed from performed_sets where workout_session_exercise_id=$1 order by set_number',[extra[0].id]);
  assert.deepEqual(sets,[{id:extra[0].sets[0].id,weight:20,reps:10,completed:true},{id:extra[0].sets[1].id,weight:25,reps:8,completed:false}]);
  assert.ok((await rpc(alice,'add_completed_workout_exercises',{p_session_id:session,p_exercises:[{...payload[0],id:randomUUID(),exercise_id:randomUUID()}]})).error,'unknown exercise');
  const resume = {p_session_id:session};
  assert.ok((await rpc(bob,'resume_completed_workout',resume)).error,'not another user’s session');
  assert.ok((await rpc(null,'resume_completed_workout',resume)).error,'not anonymous');
  const current = async () => (await backend.rows('select status,active_duration_seconds as duration,ended_at from workout_sessions where id=$1',[session]))[0];
  const before = await current();
  const other = await run('start_standalone_workout',{p_local_date:day});
  assert.ok((await rpc(alice,'resume_completed_workout',resume)).error,'cannot have two active workouts');
  const otherId = (await backend.rows('select id from workout_sessions where scheduled_workout_id=$1',[other]))[0].id;
  await run('complete_workout',{p_workout_session_id:otherId});
  assert.equal(await run('resume_completed_workout',resume),session);
  assert.deepEqual(await current(),{status:'active',duration:before.duration,ended_at:null});
  assert.equal((await backend.rows('select status from scheduled_workouts where id=$1',[workout]))[0].status,'scheduled');
  assert.equal((await backend.rows('select count(*)::int as n from workout_session_exercises where workout_session_id=$1',[session]))[0].n,3);
  await run('complete_workout',{p_workout_session_id:session});
  await backend.db.query("update workout_sessions set ended_at=now()-interval '61 minutes' where id=$1",[session]);
  assert.ok((await rpc(alice,'resume_completed_workout',resume)).error,'one hour limit is enforced on the server');
  console.log('Completed workout additions and resume: ownership, persistence, idempotency, same session and time, active conflict, expiry passed.');
} finally { await backend.close(); }
