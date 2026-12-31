import {useState} from 'react';
import {configurationFields,settingOptions} from '../lib/exerciseConfiguration.js';
import {availableSettingFields,compatibleSettings} from '../lib/executionSettingFields.js';

const OTHER='__other__';
const capital=text=>text.charAt(0).toUpperCase()+text.slice(1);

// One condition (issue #149). A field with a list is a choice from it, so the same grip is always
// written the same way; «Другое…» opens a line for a value of the user's own. A field without a list
// (a seat position, as numbered on the machine) is typed. A `required` choice (the implement, #178)
// has no «Не выбрано» once it is made: the exercise is always done with something.
function Field({field,label,value,onChange,onBlur,disabled,catalogOptions,titles,required}) {
  const options=catalogOptions ?? settingOptions[field];
  const current=value??'';
  const [other,setOther]=useState(!catalogOptions&&Boolean(options)&&current!==''&&!options.includes(current));
  if(!options)return <label className="execution-settings-field">
    <span>{label}</span>
    <input aria-label={label} value={current} disabled={disabled} onChange={e=>onChange(e.target.value)} onBlur={onBlur}/>
  </label>;
  return <label className="execution-settings-field">
    <span>{label}</span>
    <span className="execution-settings-select"><select aria-label={label} value={catalogOptions&&!options.includes(current)?'':other&&!catalogOptions?OTHER:current} disabled={disabled} onChange={e=>{const next=e.target.value;setOther(next===OTHER);onChange(next===OTHER?'':next);}}>
      {(!required||current==='')&&<option value="">Не выбрано</option>}
      {options.map(option=><option key={option} value={option}>{capital(titles?.[option]??option)}</option>)}
      {!catalogOptions&&<option value={OTHER}>Другое…</option>}
    </select></span>
    {other&&!catalogOptions&&<input aria-label={`${label}: своё значение`} value={current} disabled={disabled} onChange={e=>onChange(e.target.value)} onBlur={onBlur}/>}
  </label>;
}

// The conditions an exercise is done in. `fields` names the ones shown: the characteristics of a
// machine in its form, or the exercise's own settings. Two in a row (workout-execution-settings.css).
export default function ExecutionSettingFields({fields,definitions,value,onChange,onBlur,disabled=false}) {
  const shown=definitions ? availableSettingFields(definitions,value) : configurationFields.filter(([field])=>fields.includes(field)).map(([field,label])=>({field,label}));
  const change=(field,next)=>onChange(compatibleSettings({...value,[field]:next},definitions));
  return <div className="execution-settings-list">{shown.map(({field,label,options,titles,required})=><Field key={field} field={field} label={label} catalogOptions={options} titles={titles} required={required} value={value?.[field]} disabled={disabled} onChange={next=>change(field,next)} onBlur={onBlur}/>)}</div>;
}
