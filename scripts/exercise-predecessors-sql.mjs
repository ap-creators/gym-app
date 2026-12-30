// The map of old cards of an exercise (src/lib/exercisePredecessors.js) as a function of the server.
// The app reads past workouts through that map; «Отметить выполненной» fills a workout on the server,
// which did not know the map and looked only at the card of the exercise itself.
//
//   node scripts/exercise-predecessors-sql.mjs      prints the function for a migration
//
// The map changes in one place, the .js file. After a change of it: a new migration with this
// function (tests/mark-completed-old-cards.mjs fails until the newest migration that holds the
// function says the same as the map).
import { fileURLToPath } from 'node:url';
import { EXERCISE_PREDECESSORS } from '../src/lib/exercisePredecessors.js';

export function predecessorsFunctionSql(map = EXERCISE_PREDECESSORS) {
  const lines = Object.entries(map).map(([id, old]) => `    ${JSON.stringify(id)}: ${JSON.stringify(old)}`);
  return `create or replace function public.exercise_predecessor_ids(p_exercise_id uuid)
 returns uuid[]
 language sql
 immutable
 set search_path to ''
as $function$
  select array(select jsonb_array_elements_text('{
${lines.join(',\n')}
  }'::jsonb -> p_exercise_id::text)::uuid);
$function$;
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.stdout.write(predecessorsFunctionSql());
