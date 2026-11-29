import {useEffect,useRef,useState} from 'react';
import {parseMetricInput, resultFieldsV2, validateResultV2} from '../lib/exerciseResultsV2.js';
import {markResultDraft} from '../lib/resultDraftGuard.js';
import {previousResultV2Value} from '../lib/previousWorkoutHints.js';
import {poundsInputToKg, toDisplayWeight, weightUnitLabel, withUnitIfOther} from '../lib/weightUnits.js';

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
const hasSide = result => ['unilateral', 'independent'].includes(result?.laterality);
const metricColumns = result => 'repeat(' + resultFieldsV2(result?.measurement_type).length + ', minmax(0, 1fr))' + (hasSide(result) ? ' 52px' : '');
const fieldLabel = (field, loadMode, unit) => WEIGHT_FIELDS.includes(field)
  ? `${weightCaption(field, loadMode)}, ${weightUnitLabel(unit)}` : labels[field];

// One caption row per exercise, not a repeated caption above every set.
export function ResultSetV2Head({ contract, unit = 'kg' }) {
  const fields = resultFieldsV2(contract?.measurement_type);
  return <div className="exercise-set-head result-set-v2-head" aria-hidden="true">
    <span />
    <div className="result-set-v2-fields" style={{ gridTemplateColumns: metricColumns(contract) }}>
      {fields.map(field => <span key={field}>{fieldLabel(field, contract?.load_mode, unit)}</span>)}
      {hasSide(contract) && <span>Сторона</span>}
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
  rowInfo.current={exerciseName,setLabel:label,order};
  const editor=useRef({
    describe:()=>rowInfo.current,
    flag:reveal=>{
      setFlagged(true);
      // Under the screen header by the row's scroll-margin-top, so the footer with the message cannot cover it.
      if(reveal)rowRef.current?.scrollIntoView({block:'start'});
    },
  }).current;
  function markDirty(value){dirtyRef.current=value;setDirty(value);if(!value)setFlagged(false);markResultDraft(set.id,value,editor);}
  useEffect(()=>{
    const warn=e=>{if(dirtyRef.current){e.preventDefault();e.returnValue='';}};
    window.addEventListener('beforeunload',warn);
    return()=>{window.removeEventListener('beforeunload',warn);markResultDraft(set.id,false);};
  },[set.id]);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const patch = (key,value) => {markDirty(true);setDraft(current=>({...current,[key]:value}));};
  // The draft stays in kilograms, as it is stored. With «lbs» a weight field shows the pounds being typed,
  // or the stored kilograms converted, and writes the kilograms into the draft.
  const [typedPounds,setTypedPounds] = useState({});
  useEffect(()=>{setTypedPounds({});},[unit]);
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
  function discard(){setDraft(initial);setTypedPounds({});setError('');markDirty(false);}
  async function save(completed) {
    setError('');
    const previous=draft;
    const result={...draft,set_type:set.setType,completed};
    if(!set.resultV2){result.configuration_key=configurationKeyValue;result.equipment_instance_id=equipmentInstanceId||null;}
    delete result.measurement_note;
    for(const field of resultFieldsV2(result.measurement_type))result[field]=parseMetricInput(result[field]);
    if(validateResultV2(result).length){setError('Заполните необходимые значения. Для одностороннего выполнения выберите сторону.');return;}
    setDraft(result);
    setTypedPounds({});
    setSaving(true);
    markDirty(true);
    try {
      await onSave({...set,resultV2:result,weight:'',reps:'',completed});
      markDirty(false);
    } catch(e) {
      setDraft(previous);
      setError(e.message);
    } finally {setSaving(false);}
  }
  useEffect(()=>{if(!set.resultV2)setDraft(current=>({...current,configuration_key:configurationKeyValue,equipment_instance_id:equipmentInstanceId||null}));},[configurationKeyValue,equipmentInstanceId,set.resultV2]);
  const fields = resultFieldsV2(draft.measurement_type);
  return <div ref={rowRef} className={`result-set-v2 compact${draft.completed?' done':''}${set.setType==='warmup'?' warmup':''}${dragging?' dragging':''}${flagged?' unconfirmed':''}`} data-set-id={set.id}>
    <span className="result-set-v2-number" {...handleProps}>{label}</span>
    <div className="result-set-v2-fields" style={{ gridTemplateColumns: metricColumns(draft) }}>
      {fields.map(field=><label key={field}>
        {/* Issue #100: an empty field shows last time's value of the same set in grey; with none, it stays empty. */}
        <input aria-label={fieldLabel(field,draft.load_mode,unit)} inputMode={field==='reps'?'numeric':'decimal'} placeholder={shownHint(field)} value={shownValue(field)} data-past-unit={previousUnit!==unit&&WEIGHT_FIELDS.includes(field)&&shownHint(field)!==''?previousUnit:undefined} onChange={e=>change(field,e.target.value)} disabled={saving}/>
      </label>)}
      {hasSide(draft)&&<label className="result-set-v2-side"><select aria-label="Сторона выполнения" value={draft.side||''} disabled={saving||Boolean(set.resultV2)} onChange={e=>patch('side',e.target.value)}><option value="">—</option><option value="left">Л</option><option value="right">П</option></select></label>}
    </div>
    <button className="result-set-v2-complete" type="button" disabled={saving} onClick={()=>save(!draft.completed)} aria-label={draft.completed?'Снять отметку':'Записать подход'}>{saving?'…':<CheckIcon />}</button>
    <button className="result-set-v2-delete" type="button" disabled={saving} onClick={onDelete} aria-label="Удалить подход"><TrashIcon /></button>
    {error&&<p role="alert" className="workout-session-error">{error}</p>}
    {dirty&&<div className="result-set-v2-pending">
      {flagged&&<span className="result-set-v2-unconfirmed-note" role="status">Не записан: нажмите <CheckIcon /> или</span>}
      <button className="result-set-v2-discard" type="button" disabled={saving} onClick={discard}>Отменить</button>
    </div>}
  </div>;
}
