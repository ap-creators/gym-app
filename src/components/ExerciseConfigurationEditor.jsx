import {useState} from 'react';
import {describeCustomCharacteristics,describeSettings} from '../lib/exerciseConfiguration.js';
import EquipmentInstancePicker from './EquipmentInstancePicker.jsx';
import ExecutionSettingFields from './ExecutionSettingFields.jsx';

function ChevronIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>; }

// Issue #149. In the exercise card this is a memo read before the first set, without captions or
// fills, everything at the left edge: the machine's name with its settings in grey under it, then how
// the exercise itself is done («Широкий обратный хват»). Each of the two opens its sheet; nothing
// unfolds inside the card. The machine and its own settings are kept apart from the grip and the
// stance, because they are different things. An empty place says in grey what goes there.
function Line({main,sub,empty,onOpen}) {
  return <button type="button" className="execution-settings-row" onClick={onOpen}>
    <span className="execution-settings-text">
      <span className={`execution-settings-main${main?'':' empty'}`}>{main||empty}</span>
      {sub&&<span className="execution-settings-sub">{sub}</span>}
    </span><ChevronIcon />
  </button>;
}

// The machine: its name, and under it its own settings («Сиденье 4 · Спинка 2 · Упор 3»), so the machine
// can be set without opening anything. Only an exercise the catalog ties to machines has this line.
export function MachineRow({equipmentStatus='ready',machines=null,machineFields=[],equipmentInstanceId,onOpen}) {
  if(equipmentStatus==='error')return <Line main="" empty="Тренажёры не загрузились" onOpen={onOpen}/>;
  if(equipmentStatus!=='ready'||!machines)return null;
  const selected=machines.instances.find(instance=>instance.id===equipmentInstanceId)||null;
  // Issue #184: the person's own characteristics follow the listed ones: «Упор 5 · Валик 3».
  return <Line main={selected?selected.custom_name:''} sub={selected?[...describeSettings(selected.settings,machineFields),...describeCustomCharacteristics(selected.settings?.custom)].join(' · '):''} empty="Тренажёр не выбран" onOpen={onOpen}/>;
}

const GRIP=['grip_width_setting','grip_type_setting'];
const STANCE=['stance_width_setting','toes_direction_setting','toes_pitch_setting','platform_height_setting','heels_setting'];
// What an empty settings line asks for, by the fields the exercise has.
const settingsHint=fields=>[fields.some(field=>GRIP.includes(field))&&'Хват',fields.some(field=>STANCE.includes(field))&&'Постановка ног',fields.includes('bench_angle_setting')&&'Угол скамьи'].filter(Boolean).join(' · ');

// How the exercise is done, in the words it is said in: «Широкий обратный хват», «Носки наружу».
export function ExecutionSettingsRow({equipmentStatus='ready',fields,definitions,value,onOpen}) {
  if(equipmentStatus==='loading'||!fields.length)return null;
  return <Line main={describeSettings(value,fields).join(' · ')} empty={definitions ? definitions.map(d=>d.label).join(' · ') : settingsHint(fields)} onOpen={onOpen}/>;
}

// The sheet a line opens, built like «История» and «Прошлые заметки». `kind="machine"`: «Тренажёр», the
// user's machines and the form of one machine with its characteristics. `kind="settings"`: «Настройки
// выполнения» with the exercise's own fields, taken when the sheet is closed.
export default function ExerciseConfigurationEditor({kind,exerciseName,exerciseId,equipmentStatus='ready',machines=null,machineFields=[],settingFields=[],settingDefinitions,onEquipmentRetry,equipmentInstanceId,value,onChange,appliesAtOnce,onEquipmentChange,onEquipmentSaved,onEquipmentRemoved,onClose}) {
  const [draft,setDraft]=useState(value);
  const ofMachine=kind==='machine';
  // Issue #178: another «Снаряд» is another card with settings of its own, so that choice is applied the
  // moment it is made and the sheet closes: the fields under it belonged to the card that has left.
  const choose=next=>{if(appliesAtOnce?.(next)){onChange(next);onClose();}else setDraft(next);};
  const list=ofMachine&&equipmentStatus==='ready'&&machines?machines:null;
  // However the sheet is closed, what was chosen is kept: there is no «Отмена» for a few short fields.
  function close(){
    if(!ofMachine&&JSON.stringify(draft)!==JSON.stringify(value))onChange(draft);
    onClose();
  }
  // One head for every state of the sheet; the machines' part names what it shows: the list or a form.
  const head=title=><div className="workout-modal-head"><div><span>{exerciseName}</span><h3>{title}</h3></div><button type="button" aria-label="Закрыть" onClick={close}>×</button></div>;
  return <div className="workout-modal-shell" role="dialog" aria-modal="true" aria-label={ofMachine?'Тренажёр':'Настройки выполнения'}>
    <button className="workout-modal-scrim" type="button" aria-label="Закрыть" onClick={close} />
    <section className="workout-modal-card execution-settings-sheet">
      {ofMachine&&!list&&head('Тренажёр')}
      {ofMachine&&equipmentStatus==='loading'&&<p className="execution-settings-status">Загружаем…</p>}
      {ofMachine&&equipmentStatus==='error'&&<div className="execution-settings-load-error" role="alert"><span>Не удалось загрузить тренажёры.</span><button type="button" onClick={onEquipmentRetry}>Повторить</button></div>}
      {ofMachine&&equipmentStatus==='ready'&&!machines&&<p className="execution-settings-status">Это упражнение выполняется без тренажёра.</p>}
      {list&&<EquipmentInstancePicker exerciseId={exerciseId} profiles={list.profiles} instances={list.instances} settingFields={machineFields} value={equipmentInstanceId} onChange={onEquipmentChange} onSaved={onEquipmentSaved} onRemoved={onEquipmentRemoved} onClose={onClose} renderHead={head}/>}
      {!ofMachine&&<>{head('Настройки выполнения')}<div className="machine-form">
        <ExecutionSettingFields fields={settingFields} definitions={settingDefinitions} value={draft} onChange={choose}/>
        <button type="button" className="primary" onClick={close}>Готово</button>
      </div></>}
    </section>
  </div>;
}
