import {useState} from 'react';
import {configurationFields,settingOptions} from '../lib/exerciseConfiguration.js';

const OTHER='__other__';
const capital=text=>text.charAt(0).toUpperCase()+text.slice(1);

// One condition (issue #149). A field with a list is a choice from it, so the same grip is always
// written the same way; «Другое…» opens a line for a value of the user's own. A field without a list
// (a seat position, as numbered on the machine) is typed.
function Field({field,label,value,onChange,onBlur,disabled}) {
  const options=settingOptions[field];
  const current=value??'';
  const [other,setOther]=useState(Boolean(options)&&current!==''&&!options.includes(current));
  if(!options)return <label className="execution-settings-field">
    <span>{label}</span>
    <input aria-label={label} value={current} disabled={disabled} onChange={e=>onChange(e.target.value)} onBlur={onBlur}/>
  </label>;
  return <label className="execution-settings-field">
    <span>{label}</span>
    <span className="execution-settings-select"><select aria-label={label} value={other?OTHER:current} disabled={disabled} onChange={e=>{const next=e.target.value;setOther(next===OTHER);onChange(next===OTHER?'':next);}}>
      <option value="">Не выбрано</option>
      {options.map(option=><option key={option} value={option}>{capital(option)}</option>)}
      <option value={OTHER}>Другое…</option>
    </select></span>
    {other&&<input aria-label={`${label}: своё значение`} value={current} disabled={disabled} onChange={e=>onChange(e.target.value)} onBlur={onBlur}/>}
  </label>;
}

// The conditions an exercise is done in. `fields` names the ones shown: the characteristics of a
// machine in its form, or the exercise's own settings. Two in a row (workout-execution-settings.css).
export default function ExecutionSettingFields({fields,value,onChange,onBlur,disabled=false}) {
  return <div className="execution-settings-list">{configurationFields.filter(([field])=>fields.includes(field)).map(([field,label])=><Field key={field} field={field} label={label} value={value?.[field]} disabled={disabled} onChange={next=>onChange({...value,[field]:next})} onBlur={onBlur}/>)}</div>;
}
