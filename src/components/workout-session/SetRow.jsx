import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { fillEmptyFromHints, plannedAmount, rowHints } from '../../lib/previousWorkoutHints.js';
import { registerSetFlusher } from '../../lib/resultDraftGuard.js';
import { amountFieldName, weightFieldName } from '../../lib/setCaptions.js';
import { clearSetDraft, readSetDraft, writeSetDraft } from '../../lib/setDraftJournal.js';
import { repeatsSave } from '../../lib/setSaveFailures.js';
import { fromDisplayWeight, toDisplayWeight, withUnitIfOther } from '../../lib/weightUnits.js';
import { CheckIcon, RepeatIcon, TrashIcon } from './WorkoutIcons.jsx';

// The one row of a set (#206): the weight and the amount, saved as they are typed; ✓ marks the set done.
// What the two numbers are is told by the exercise (setCaptions.js).
export function SetRow({ exercise, set, previous, unit, previousUnit = unit, saving, failure = null, dragging, handleProps, onPersist, onToggle, onDelete }) {
  const [restored]=useState(()=>readSetDraft(set.id));
  const [weight,setWeight]=useState(()=>toDisplayWeight(restored?restored.weight:set.weight,unit));
  const [reps,setReps]=useState(()=>(restored?restored.reps:set.reps)??'');
  const draftRef=useRef(restored??{weight:set.weight,reps:set.reps});
  const dirtyRef=useRef(Boolean(restored));
  const inFlightRef=useRef(null);
  const timerRef=useRef(null);
  const [retrying,setRetrying]=useState(false);
  // Issue #289: ✓ on a row with nothing to record marks the row itself, with no words in the footer.
  const [unfilled,setUnfilled]=useState(false);
  // Issue #100: last time's weight and reps, shown in grey; without them, the planned reps (#362: of the
  // exercise the program planned, not of one put in its place).
  const hints=rowHints(previous,plannedAmount(exercise,set));
  const setRef=useRef(set);
  setRef.current=set;
  const failureRef=useRef(failure);
  failureRef.current=failure;
  // The row has no server id yet, so anything typed into it could not be saved.
  const creating=String(set.id).startsWith('temp:');

  // In the unit shown now; a change of the unit alone is the next effect's.
  const showSavedValues=useEffectEvent(()=>{
    // Unsent input is newer than anything arriving through props.
    if(dirtyRef.current)return;
    setWeight(toDisplayWeight(set.weight,unit));
    setReps(set.reps??'');
    draftRef.current={weight:set.weight,reps:set.reps};
  });
  useEffect(()=>{showSavedValues();},[set.id,set.weight,set.reps]);

  useEffect(()=>{setWeight(toDisplayWeight(draftRef.current.weight,unit));},[unit]);

  // The row saves with what it knows at that moment, whenever it is asked.
  const flushUnsaved=useEffectEvent(()=>{clearTimer();return persistUnsaved();});
  const sendDraft=useEffectEvent(()=>onPersistDraft());
  useEffect(()=>{
    const unregister=registerSetFlusher(set.id,()=>flushUnsaved());
    if(dirtyRef.current)sendDraft().catch(()=>{});
    return ()=>{unregister();clearTimer();if(dirtyRef.current)sendDraft().catch(()=>{});};
  },[set.id]);

  function clearTimer(){
    if(timerRef.current){clearTimeout(timerRef.current);timerRef.current=null;}
  }
  function markSaved(snapshot){
    if(draftRef.current!==snapshot)return;
    dirtyRef.current=false;
    clearSetDraft(set.id);
  }
  function onPersistDraft(){
    if(!dirtyRef.current)return inFlightRef.current?.promise??Promise.resolve();
    const snapshot=draftRef.current;
    if(inFlightRef.current?.snapshot===snapshot)return inFlightRef.current.promise;
    const promise=onPersist({...setRef.current,...snapshot})
      .then(()=>markSaved(snapshot))
      .finally(()=>{if(inFlightRef.current?.snapshot===snapshot)inFlightRef.current=null;});
    inFlightRef.current={snapshot,promise};
    return promise;
  }
  // Issue #179: finishing, pausing and the connection coming back also repeat a ✓ that did not get through,
  // not only the typed values. Not through toggle(): that would start the rest of a set done long ago.
  function persistUnsaved(){
    const wanted=failureRef.current?.completed;
    if(wanted===undefined||wanted===Boolean(setRef.current.completed))return onPersistDraft();
    const snapshot=draftRef.current;
    return onPersist({...setRef.current,...snapshot,completed:wanted},true).then(()=>markSaved(snapshot));
  }
  function schedule(next){
    draftRef.current=next;
    dirtyRef.current=true;
    writeSetDraft(set.id,next);
    clearTimer();
    timerRef.current=setTimeout(()=>{timerRef.current=null;onPersistDraft().catch(()=>{});},450);
  }
  function flush(){
    clearTimer();
    onPersistDraft().catch(()=>{});
  }
  function toggle(){
    // A pending autosave carries the old "completed" value and would undo this tap.
    clearTimer();
    let snapshot=draftRef.current;
    if(!setRef.current.completed){
      // Issue #289: an empty cell records what it shows in grey. The weight stays in kilograms, as it is stored.
      const filled=fillEmptyFromHints(snapshot,hints);
      if(!filled.reps||Number(filled.reps)<=0){setUnfilled(true);return Promise.resolve();}
      if(filled!==snapshot){
        snapshot=filled;
        draftRef.current=filled;
        dirtyRef.current=true;
        writeSetDraft(set.id,filled);
        setWeight(toDisplayWeight(filled.weight,unit));
        setReps(filled.reps);
      }
    }
    setUnfilled(false);
    return onToggle({...setRef.current,...snapshot}).then((saved)=>{if(saved)markSaved(snapshot);else flush();});
  }
  // Issue #179: ↻ repeats what did not reach the server, the ✓ itself or the typed values.
  function retry(){
    clearTimer();
    setRetrying(true);
    const attempt=failure.completed!==Boolean(set.completed)?toggle():onPersistDraft();
    attempt.catch(()=>{}).finally(()=>setRetrying(false));
  }
  function remove(){
    clearTimer();
    dirtyRef.current=false;
    clearSetDraft(set.id);
    onDelete();
  }
  function changeWeight(value){
    setUnfilled(false);
    setWeight(value);
    schedule({weight:fromDisplayWeight(value,unit),reps:draftRef.current.reps});
  }
  function changeReps(value){
    setUnfilled(false);
    setReps(value);
    schedule({weight:draftRef.current.weight,reps:value});
  }

  // The column head names the unit, so an empty weight shows a dash rather than repeating “кг”.
  // Issue #123: last time's weight stays in the unit kept for that workout, named when it is not the column's.
  const weightHint=hints.weight!==''?withUnitIfOther(toDisplayWeight(hints.weight,previousUnit),previousUnit,unit):'—';
  const repsHint=hints.reps||'—';
  const repeats=repeatsSave(failure,set.completed);
  return <div className={`exercise-set-row${set.completed?' done':''}${set.warmup?' warmup':''}${dragging?' dragging':''}${failure?' unsaved':''}${unfilled?' unfilled':''}`} data-set-id={set.id}>
    <span className="exercise-set-number" {...handleProps}>{set.displayLabel}</span>
    <input aria-label={weightFieldName(exercise,unit)} inputMode="decimal" enterKeyHint="next" placeholder={weightHint} data-past-unit={hints.weight!==''&&previousUnit!==unit?previousUnit:undefined} value={weight} disabled={creating} onFocus={e=>e.currentTarget.select()} onChange={e=>changeWeight(e.target.value)} onBlur={flush}/>
    <input aria-label={amountFieldName(exercise)} data-reps-set-id={set.id} aria-invalid={unfilled||undefined} inputMode="numeric" enterKeyHint="done" placeholder={repsHint} value={reps} disabled={creating} onFocus={e=>e.currentTarget.select()} onChange={e=>changeReps(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} onBlur={flush}/>
    <button className="exercise-set-check" type="button" aria-label={repeats?'Подход не сохранён, повторить':unfilled?`Подход пуст: введите ${amountFieldName(exercise).toLowerCase()}`:set.completed?'Снять отметку':'Подход выполнен'} onClick={repeats?retry:toggle} disabled={saving||creating||retrying}>{repeats?<RepeatIcon />:<CheckIcon />}</button>
    <button className="exercise-set-delete" type="button" aria-label="Удалить подход" onClick={remove} disabled={saving||creating}><TrashIcon /></button>
  </div>;
}
