import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {entryFieldsV2, parseMetricInput, resultFieldsV2, validateResultV2} from '../lib/exerciseResultsV2.js';
import {fieldCaption} from '../lib/setCaptions.js';
import {markResultDraft} from '../lib/resultDraftGuard.js';
import {fillEmptyFromHints, previousResultV2Value} from '../lib/previousWorkoutHints.js';
import {poundsInputToKg, toDisplayWeight, weightUnitLabel, withUnitIfOther} from '../lib/weightUnits.js';
import {useChanged} from '../lib/useChanged.js';

// The same icons as the other set rows of the exercise card.
const CheckIcon = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>;
const TrashIcon = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" /></svg>;

const labels = {reps:'Повторения',duration_seconds:'Время, с',distance_meters:'Дистанция, м'};
// Issue #101: a weight caption names the unit chosen for the exercise, «кг» or «lbs».
const WEIGHT_FIELDS = ['weight', 'assistance_weight'];
const weightCaption = (field, loadMode) => field === 'assistance_weight' ? 'Помощь'
  : ['dumbbell_each', 'kettlebell_each'].includes(loadMode) ? 'Вес одного снаряда'
    : loadMode === 'barbell_total' ? 'Штанга с грифом'
      : loadMode === 'bodyweight' ? 'Дополнительный вес' : 'Указанный вес';
const METRIC_COLUMNS = 'repeat(2, minmax(0, 1fr))';
// The captions on the screen are short (setCaptions.js); screen readers get the whole name.
const fieldLabel = (field, loadMode, unit) => WEIGHT_FIELDS.includes(field)
  ? `${weightCaption(field, loadMode)}, ${weightUnitLabel(unit)}` : labels[field];

// One caption row per exercise, not a repeated caption above every set.
export function ResultSetV2Head({ exercise, contract = exercise?.metricContract, unit = 'kg' }) {
  const fields = entryFieldsV2(contract?.measurement_type);
  return <div className="exercise-set-head result-set-v2-head" aria-hidden="true">
    <span />
    <div className="result-set-v2-fields" style={{ gridTemplateColumns: METRIC_COLUMNS }}>
      {fields.map(field => <span key={field}>{fieldCaption(field, { ...exercise, metricContract: contract }, unit)}</span>)}
    </div>
    <span />
    <span />
  </div>;
}

export default function ResultSetV2({set,previous=null,unit='kg',previousUnit=unit,contract,exerciseName='',order=0,configurationKeyValue='standard',equipmentInstanceId=null,dragging=false,handleProps,onSave,onDelete}) {
  const initial = set.resultV2 || {...contract,metric_version:'v2',weight_unit:'kg',configuration_key:configurationKeyValue,equipment_instance_id:equipmentInstanceId,set_type:set.setType,completed:false};
  const [draft,setDraft] = useState(initial);
  const [dirty,setDirty] = useState(false);
  const dirtyRef=useRef(false);
  // The label comes from the shown order (Р1, 1, 2…), as on the weight × reps rows; the stored number may have gaps.
  const label=set.displayLabel??`${set.setType==='warmup'?'Р':''}${set.setNumber}`;
  // Issue #147: when finishing, pausing or adding an exercise stops on this unsaved row, the guard names it
  // in its message, marks it and scrolls the first such row into view.
  const [flagged,setFlagged] = useState(false);
  const rowRef=useRef(null);
  const rowInfo=useRef(null);
  useLayoutEffect(()=>{rowInfo.current={exerciseName,setLabel:label,order};});
  const [editor]=useState(()=>({
    describe:()=>rowInfo.current,
    flag:reveal=>{
      setFlagged(true);
      // Under the screen header by the row's scroll-margin-top, so the footer with the message cannot cover it.
      if(reveal)rowRef.current?.scrollIntoView({block:'start'});
    },
  }));
  function markDirty(value){dirtyRef.current=value;setDirty(value);if(!value)setFlagged(false);markResultDraft(set.id,value,editor);}
  useEffect(()=>{
    const warn=e=>{if(dirtyRef.current){e.preventDefault();e.returnValue='';}};
    window.addEventListener('beforeunload',warn);
    return()=>{window.removeEventListener('beforeunload',warn);markResultDraft(set.id,false);};
  },[set.id]);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  // Issue #289: ✓ on a row with nothing to record marks the row itself, with no words under it.
  const [unfilled,setUnfilled] = useState(false);
  const patch = (key,value) => {setUnfilled(false);markDirty(true);setDraft(current=>({...current,[key]:value}));};
  // The draft stays in kilograms, as it is stored. With «lbs» a weight field shows the pounds being typed,
  // or the stored kilograms converted, and writes the kilograms into the draft.
  const [typedPounds,setTypedPounds] = useState({});
  // Another unit: what was typed in pounds no longer stands for the stored kilograms.
  const unitChanged=useChanged(unit);
  if(unitChanged)setTypedPounds({});
  const inPounds = field => unit==='lb'&&WEIGHT_FIELDS.includes(field);
  const shownValue = field => !inPounds(field) ? draft[field]??'' : typedPounds[field]??toDisplayWeight(draft[field],unit);
  // Issue #123: last time's weight is shown in the unit kept for that workout, named when it is not the column's.
  const shownHint = field => {
    const hint=previousResultV2Value(previous,field,draft.load_mode);
    if(!WEIGHT_FIELDS.includes(field))return hint;
    return withUnitIfOther(previousUnit==='lb'?toDisplayWeight(hint,previousUnit):hint,previousUnit,unit);
  };
  function change(field,value){
    if(!inPounds(field))return patch(field,value);
    setTypedPounds(current=>({...current,[field]:value}));
    patch(field,poundsInputToKg(value));
  }
  function discard(){setDraft(initial);setTypedPounds({});setError('');setUnfilled(false);markDirty(false);}
  async function save(completed) {
    setError('');
    const before=draft;
    // Issue #289: an empty field records what it shows in grey, last time's value of the same set.
    const hints=completed?Object.fromEntries(entryFieldsV2(draft.measurement_type).map(field=>[field,previousResultV2Value(previous,field,draft.load_mode)])):null;
    const result={...fillEmptyFromHints(draft,hints),set_type:set.setType,completed};
    if(!set.resultV2){result.configuration_key=configurationKeyValue;result.equipment_instance_id=equipmentInstanceId||null;}
    delete result.measurement_note;
    try{for(const field of resultFieldsV2(result.measurement_type))result[field]=parseMetricInput(result[field]);}catch{setUnfilled(true);return;}
    if(validateResultV2(result).length){setUnfilled(true);return;}
    setUnfilled(false);
    setDraft(result);
    setTypedPounds({});
    setSaving(true);
    markDirty(true);
    try {
      await onSave({...set,resultV2:result,weight:'',reps:'',completed});
      markDirty(false);
    } catch(e) {
      setDraft(before);
      setError(e.message);
    } finally {setSaving(false);}
  }
  // A set not recorded yet follows the settings and the machine chosen for the exercise.
  const executionChanged=useChanged(configurationKeyValue,equipmentInstanceId,Boolean(set.resultV2));
  if(executionChanged&&!set.resultV2)setDraft(current=>({...current,configuration_key:configurationKeyValue,equipment_instance_id:equipmentInstanceId||null}));
  const fields = entryFieldsV2(draft.measurement_type);
  return <div ref={rowRef} className={`result-set-v2 compact${draft.completed?' done':''}${set.setType==='warmup'?' warmup':''}${dragging?' dragging':''}${flagged?' unconfirmed':''}${unfilled?' unfilled':''}`} data-set-id={set.id}>
    <span className="result-set-v2-number" {...handleProps}>{label}</span>
    <div className="result-set-v2-fields" style={{ gridTemplateColumns: METRIC_COLUMNS }}>
      {fields.map(field=><label key={field}>
        {/* Issue #100: an empty field shows last time's value of the same set in grey; with none, it stays empty. */}
        <input aria-label={fieldLabel(field,draft.load_mode,unit)} inputMode={field==='reps'?'numeric':'decimal'} placeholder={shownHint(field)} value={shownValue(field)} data-past-unit={previousUnit!==unit&&WEIGHT_FIELDS.includes(field)&&shownHint(field)!==''?previousUnit:undefined} onChange={e=>change(field,e.target.value)} disabled={saving}/>
      </label>)}
    </div>
    <button className="result-set-v2-complete" type="button" disabled={saving} onClick={()=>save(!draft.completed)} aria-label={unfilled?'Подход пуст: введите значения':draft.completed?'Снять отметку':'Записать подход'}>{saving?'…':<CheckIcon />}</button>
    <button className="result-set-v2-delete" type="button" disabled={saving} onClick={onDelete} aria-label="Удалить подход"><TrashIcon /></button>
    {error&&<p role="alert" className="workout-session-error">{error}</p>}
    {/* #288: typing shows nothing under the row; the way back appears only where the row stopped an action. */}
    {dirty&&flagged&&<div className="result-set-v2-pending">
      <span className="result-set-v2-unconfirmed-note" role="status">Не записан: нажмите <CheckIcon /> или</span>
      <button className="result-set-v2-discard" type="button" disabled={saving} onClick={discard}>Отменить</button>
    </div>}
  </div>;
}
