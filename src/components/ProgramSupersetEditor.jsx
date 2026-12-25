import { useState } from 'react';
import { ExerciseLibraryPicker } from './ExerciseLibraryPicker.jsx';
import ExerciseConfigurationEditor from './ExerciseConfigurationEditor.jsx';
import { describeSettings, normalizeConfiguration } from '../lib/exerciseConfiguration.js';
import { machineSettingFields, settingFieldsFor, catalogVariationAxesOf, catalogSettingValues } from '../lib/executionSettingFields.js';
import { chosenImplement, programExerciseWithImplement, shownImplementSettings, withImplementSetting } from '../lib/exerciseImplements.js';
import { getExerciseDetails } from '../lib/workoutSessionExperience.js';
import {
  MAX_SUPERSET_ROUNDS, SUPERSET_REST_PRESETS, formatSupersetClock, formatSupersetRest, moveSupersetMember, parseSupersetRest,
  removeSuperset, removeSupersetMember, replaceSupersetMembers, setSupersetRest, setSupersetRounds, supersetMembers,
  supersetRestSeconds, supersetRounds, supersetSummary,
} from '../lib/programSupersets.js';
import '../workout-session.css';
import '../workout-session-figma.css';
import '../workout-execution-settings.css';
import '../create-program-superset.css';

const Icon = ({ d }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const BackIcon = () => <Icon d="m15 5-7 7 7 7" />;
const TrashIcon = () => <Icon d="M5 7h14M9 7V4h6v3M8 10v7M12 10v7M16 10v7M7 7l1 13h8l1-13" />;
const ChevronIcon = () => <Icon d="m9 6 6 6-6 6" />;
const UpIcon = () => <Icon d="m6 14 6-6 6 6" />;
const DownIcon = () => <Icon d="m6 10 6 6 6-6" />;

const muscleOf = (exercise) => exercise.display_muscle_group || exercise.muscle_group || '';
// Which execution settings an exercise of a program can plan: the exercise's own ones (grip, stance,
// bench), never a machine's. Machines belong to the user and are chosen in the workout.
// The fields follow the exercise's main group (`muscle_group`: «Ноги»), as the workout card does, not
// the muscle shown in the card («ППБ», «Грудные»): a saved program keeps only the main group, so a
// squat would offer a grip until the program is reopened, and the workout would drop it (#173).
function plannedSettings(exercise) {
  const canonicalKey = exercise.canonical_key ?? exercise.canonicalKey ?? null;
  return settingFieldsFor({ canonicalKey, muscleGroup: exercise.muscle_group || muscleOf(exercise) || null, onMachine: Boolean(canonicalKey && machineSettingFields[canonicalKey]), variationAxes: catalogVariationAxesOf(exercise), equipment: exercise.equipment, name: exercise.name, exerciseId: exercise.linkedExerciseId ?? exercise.id });
}
const filledSettings = (configuration) => Object.fromEntries(Object.entries(configuration ?? {}).filter(([, value]) => value != null && String(value).trim() !== ''));

// «Как выполнять»: one line under the exercise name, as the memo of the exercise card in a workout.
// It opens the same «Настройки выполнения» sheet the workout has. An exercise without settings has no line.
// Issue #178: a movement done with several implements asks «Снаряд» first. Another implement is
// another card of the base: `onReplace` gets the exercise of the program as that card, with its place,
// sets and plan kept.
export function ExerciseHowRow({ exercise, onChange, onReplace }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const planned=plannedSettings(exercise);
  const {exercise:fields,definitions}=onReplace ? withImplementSetting(exercise,planned) : planned;
  if (!fields.length) return null;
  const own=catalogSettingValues(normalizeConfiguration(exercise.configuration),planned.definitions);
  const configuration=onReplace ? shownImplementSettings(exercise,own) : own;
  const text = describeSettings(configuration, fields).join(' · ');
  function change(shown) {
    const {settings,choice}=onReplace ? chosenImplement(exercise,shown) : {settings:shown,choice:null};
    setFailed(false);
    if(!choice){onChange(filledSettings(settings));return;}
    getExerciseDetails(choice.id).then((card)=>{
      if(!card)throw new Error('no card');
      onReplace(programExerciseWithImplement(exercise,card,choice));
    }).catch(()=>setFailed(true));
  }
  return <>
    <button className={`program-exercise-how${text ? '' : ' empty'}`} type="button" onClick={() => setOpen(true)}><span>{text || 'Как выполнять'}</span><ChevronIcon /></button>
    {failed && <p className="program-exercise-how-error" role="alert">Не удалось сменить снаряд. Проверьте интернет и выберите ещё раз.</p>}
    {open && <ExerciseConfigurationEditor kind="settings" exerciseName={exercise.name} settingFields={fields} settingDefinitions={definitions} value={configuration}
      onChange={change} appliesAtOnce={(shown) => Boolean(onReplace && chosenImplement(exercise, shown).choice)} onClose={() => setOpen(false)} />}
  </>;
}

// The library with several exercises chosen: for a new superset and for «+ Упражнение» in one.
export function SupersetPicker({ members = [], onBack, onSave }) {
  const idOf = (exercise) => exercise.linkedExerciseId ?? exercise.id;
  const [selectedIds, setSelectedIds] = useState(() => members.map(idOf).filter(Boolean));
  const [catalog, setCatalog] = useState([]);
  const enough = selectedIds.length >= 2;
  function save() {
    const known = new Map([...members.map((member) => [idOf(member), member]), ...catalog.map((exercise) => [exercise.id, exercise])]);
    onSave(selectedIds.map((id) => known.get(id)).filter(Boolean));
  }
  return <div className="phone create-program-phone program-exercise-picker-phone">
    <header className="create-program-header"><button className="create-program-back" type="button" aria-label="Назад" onClick={onBack}><BackIcon /></button><strong>Упражнения суперсета</strong><span className="create-program-header-spacer" /></header>
    <main className="program-exercise-picker-content">
      <p className="superset-picker-hint">Выберите два или больше упражнений в том порядке, в каком их делать.</p>
      <ExerciseLibraryPicker hideTitle multi selectedIds={selectedIds} onChange={(ids, all) => { setSelectedIds(ids); setCatalog(all); }} />
    </main>
    <footer className="create-program-footer"><button className="create-program-next" type="button" disabled={!enough} onClick={save}>{enough ? `Готово · ${selectedIds.length}` : 'Выберите 2 упражнения'}</button></footer>
  </div>;
}

// The rest after a round: the presets or a time typed by hand. Also asked when a superset is added
// in a running workout (issue #248).
export function SupersetRestField({ seconds, onChange }) {
  const preset = SUPERSET_REST_PRESETS.includes(seconds);
  const [own, setOwn] = useState(!preset);
  const [text, setText] = useState(formatSupersetClock(seconds));
  function commit() {
    const parsed = parseSupersetRest(text);
    if (parsed === null) setText(formatSupersetClock(seconds));
    else { onChange(parsed); setText(formatSupersetClock(parsed)); }
  }
  return <div className="superset-rest">
    <select aria-label="Отдых после круга" value={own ? 'own' : String(seconds)} onChange={(event) => {
      if (event.target.value === 'own') { setOwn(true); setText(formatSupersetClock(seconds)); }
      else { setOwn(false); onChange(Number(event.target.value)); }
    }}>
      {SUPERSET_REST_PRESETS.map((value) => <option key={value} value={value}>{formatSupersetRest(value)}</option>)}
      <option value="own">Своё время{own ? '' : '…'}</option>
    </select>
    {own && <input type="text" inputMode="numeric" aria-label="Отдых после круга: минуты и секунды" placeholder="1:30" value={text} onChange={(event) => setText(event.target.value)} onBlur={commit} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />}
  </div>;
}

// The superset screen (issue #168): rounds and the rest after a round, then every member with its
// place, its «как выполнять» line and its reps for each round. Edits go straight into the workout.
export function ProgramSupersetEditor({ workout, group, keyOf, onChange, onClose, draftNotice }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const members = supersetMembers(workout.exercises, group);
  const rounds = supersetRounds(members);
  const rest = supersetRestSeconds(members);
  const change = (update) => onChange((current) => ({ ...current, exercises: update(current.exercises) }));
  const updateMember = (key, update) => change((exercises) => exercises.map((exercise) => keyOf(exercise) === key ? update(exercise) : exercise));

  if (pickerOpen) return <SupersetPicker members={members} onBack={() => setPickerOpen(false)} onSave={(sources) => { change((exercises) => replaceSupersetMembers(exercises, group, sources)); setPickerOpen(false); }} />;

  return <div className="phone create-program-phone program-workout-editor-phone program-superset-phone">
    <header className="create-program-header"><button className="create-program-back" type="button" aria-label="Назад к тренировке" onClick={onClose}><BackIcon /></button><strong>Суперсет</strong>
      <button className="create-program-back superset-delete" type="button" aria-label="Удалить суперсет" onClick={() => { if (window.confirm('Удалить суперсет вместе с его упражнениями?')) { change((exercises) => removeSuperset(exercises, group)); onClose(); } }}><TrashIcon /></button></header>
    <main className="superset-editor-content">
      {draftNotice}
      <section className="superset-card">
        <div className="superset-setting"><span>Кругов</span><div className="superset-stepper">
          <button className="superset-tile" type="button" aria-label="Меньше кругов" disabled={rounds <= 1} onClick={() => change((exercises) => setSupersetRounds(exercises, group, rounds - 1))}>−</button>
          <strong aria-live="polite">{rounds}</strong>
          <button className="superset-tile" type="button" aria-label="Больше кругов" disabled={rounds >= MAX_SUPERSET_ROUNDS} onClick={() => change((exercises) => setSupersetRounds(exercises, group, rounds + 1))}>+</button>
        </div></div>
        <div className="superset-setting"><span>Отдых после круга</span><SupersetRestField key={group} seconds={rest} onChange={(seconds) => change((exercises) => setSupersetRest(exercises, group, seconds))} /></div>
      </section>
      {members.map((member, index) => {
        const key = keyOf(member);
        const sets = Array.from({ length: rounds }, (_, round) => member.sets?.[round] ?? null);
        return <article className="superset-card" key={key}>
          <div className="superset-member-head"><div className="superset-member-title"><span>{[index + 1, muscleOf(member)].filter(Boolean).join(' · ')}</span><strong>{member.name}</strong></div>
            <div className="superset-member-tools">
              <button className="superset-tile" type="button" aria-label="Выше" disabled={index === 0} onClick={() => change((exercises) => moveSupersetMember(exercises, key, -1, keyOf))}><UpIcon /></button>
              <button className="superset-tile" type="button" aria-label="Ниже" disabled={index === members.length - 1} onClick={() => change((exercises) => moveSupersetMember(exercises, key, 1, keyOf))}><DownIcon /></button>
              <button className="superset-tile danger" type="button" aria-label={`Убрать «${member.name}» из суперсета`} onClick={() => { if (members.length <= 2) onClose(); change((exercises) => removeSupersetMember(exercises, key, keyOf)); }}><TrashIcon /></button>
            </div></div>
          <ExerciseHowRow exercise={member} onChange={(configuration) => updateMember(key, (item) => ({ ...item, configuration }))} onReplace={(next) => updateMember(key, () => next)} />
          <div className="superset-rounds" style={{ gridTemplateColumns: `minmax(0,78px) repeat(${rounds},minmax(0,1fr))` }}>
            <span className="head">Круг</span>{sets.map((_, round) => <span className="head" key={round}>{round + 1}</span>)}
            <span className="label">Повторения</span>{sets.map((set, round) => <input key={set?.id ?? round} type="number" inputMode="numeric" min="1" max="999" placeholder="—" aria-label={`${member.name}: повторения, круг ${round + 1}`} value={set?.reps ?? ''}
              onChange={(event) => updateMember(key, (item) => ({ ...item, sets: (item.sets ?? []).map((candidate, position) => position === round ? { ...candidate, reps: event.target.value } : candidate) }))} />)}
          </div>
        </article>;
      })}
      <button className="superset-add" type="button" onClick={() => setPickerOpen(true)}>+ Упражнение</button>
    </main>
    <footer className="create-program-footer"><button className="create-program-next" type="button" onClick={onClose}>Готово</button></footer>
  </div>;
}

// A superset in the workout's list: one folded card that opens the superset screen.
export function SupersetFoldedCard({ number, members, onOpen }) {
  return <button className="program-superset-folded" type="button" onClick={onOpen}>
    <span className="program-workout-exercise-number">{number}</span>
    <span className="program-superset-folded-copy"><small>Суперсет</small>{members.map((member, index) => <strong key={index}>{index ? '+ ' : ''}{member.name}</strong>)}<em>{supersetSummary(members)}</em></span>
    <ChevronIcon />
  </button>;
}
