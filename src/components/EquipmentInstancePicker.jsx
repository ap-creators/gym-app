import {useState} from 'react';
import {configurationFields,normalizeConfiguration,normalizeCustomCharacteristics,readCustomCharacteristics,CUSTOM_CHARACTERISTICS_LIMIT} from '../lib/exerciseConfiguration.js';
import {archiveEquipmentInstance,emptyMachineSettings,saveEquipmentInstance} from '../lib/exerciseEquipment.js';
import ExecutionSettingFields from './ExecutionSettingFields.jsx';

function CloseIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>; }
function PencilIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M13.5 6.5l4 4" /></svg>; }

// The characteristics a machine has filled in, as [caption, value], in the order of the form: those of
// the list first, then the person's own (issue #184).
const filledSettings=(settings,fields)=>[...configurationFields
  .filter(([key])=>fields.includes(key)&&settings?.[key]!=null&&String(settings[key]).trim()!=='')
  .map(([key,label])=>[label,String(settings[key])]),
  ...readCustomCharacteristics(settings?.custom).filter(row=>row.value).map(row=>[row.label,row.value])];

// Issue #149: «Тренажёр» is the one thing the user creates here. Its characteristics are set in the same
// form as its name, there are no separately saved settings. The parent owns the lists and the choice.
// Inside the sheet this is either the list of machines (a tap chooses one and closes the sheet, the
// pencil opens its form), each with its characteristics in a small column under its name, or the form
// of one machine.
// `settingFields`: the characteristics a machine has in this exercise (executionSettingFields.js);
// grip and stance are not among them, they belong to the exercise.
// `renderHead(title)`: the head of the sheet, which names the list or the form shown.
export default function EquipmentInstancePicker({exerciseId,profiles,instances,settingFields,value,onChange,onSaved,onRemoved,onClose,renderHead}) {
  const [form,setForm]=useState(null);
  const [errors,setErrors]=useState({});
  const [saving,setSaving]=useState(false);
  const [notice,setNotice]=useState('');
  const selected=instances.find(instance=>instance.id===value)||null;

  function openForm(instance){
    setErrors({});setNotice('');
    setForm(instance
      ? {id:instance.id,name:instance.custom_name,profileId:instance.machine_profile_id,settings:{...instance.settings,custom:readCustomCharacteristics(instance.settings?.custom)}}
      // The only way to load this exercise needs no choosing.
      : {id:null,name:'',profileId:profiles.length===1?profiles[0].id:'',settings:emptyMachineSettings()});
  }
  function patch(next){
    setForm(current=>({...current,...next}));
    setErrors(current=>Object.fromEntries(Object.entries(current).filter(([key])=>!(key in next)&&key!=='form')));
  }
  function choose(id){onChange(id);onClose();}
  async function save(){
    // Each refusal is shown at its own field, not at the bottom of the screen.
    const found={};
    if(!form.name.trim())found.name='Укажите название тренажёра.';
    if(!form.profileId)found.profileId='Выберите способ нагрузки.';
    try{normalizeConfiguration(form.settings);normalizeCustomCharacteristics(form.settings.custom);}catch(e){found.settings=e.message;}
    if(Object.keys(found).length){setErrors(found);return;}
    setSaving(true);setErrors({});
    try{
      onSaved(await saveEquipmentInstance({...form,exerciseId}));
      setNotice(form.id?'Тренажёр сохранён':'Тренажёр сохранён и выбран');
      setForm(null);
    }catch(e){
      // The machine exists, only its characteristics failed: «Сохранить» must change it, not create it again.
      if(e.instance){
        onSaved({...e.instance,settings:instances.find(instance=>instance.id===e.instance.id)?.settings??emptyMachineSettings()});
        setForm(current=>current&&{...current,id:e.instance.id});
      }
      setErrors({form:e.message});
    }finally{setSaving(false);}
  }
  // Asked first, as the other removals on this screen are. The machine leaves the lists; its past sets stay.
  async function remove(){
    const name=instances.find(instance=>instance.id===form.id)?.custom_name||form.name;
    if(!window.confirm(`Удалить тренажёр «${name}»? Он пропадёт из списка. Подходы, записанные с ним, останутся в истории.`))return;
    setSaving(true);setErrors({});
    try{
      await archiveEquipmentInstance(form.id);
      onRemoved(form.id);
      setNotice('Тренажёр удалён');
      setForm(null);
    }catch(e){setErrors({form:e.message});}finally{setSaving(false);}
  }

  // Issue #184: the person's own characteristics are rows of a name and a value under the listed ones.
  const custom=form?.settings.custom??[];
  const patchCustom=next=>patch({settings:{...form.settings,custom:next}});
  if(form)return <>{renderHead(form.id?'Изменить тренажёр':'Новый тренажёр')}<div className="machine-form">
    <label className="execution-settings-field">
      <span>Название в моём зале</span>
      <input aria-label="Название в моём зале" aria-invalid={Boolean(errors.name)} value={form.name} disabled={saving} onChange={e=>patch({name:e.target.value})}/>
      {errors.name&&<em role="alert">{errors.name}</em>}
    </label>
    <label className="execution-settings-field">
      <span>Способ нагрузки</span>
      {/* The way of loading is what results are compared by, so a created machine keeps it. */}
      <span className="execution-settings-select"><select aria-label="Способ нагрузки" aria-invalid={Boolean(errors.profileId)} value={form.profileId} disabled={saving||Boolean(form.id)} onChange={e=>patch({profileId:e.target.value})}>
        {!form.profileId&&<option value="">Выберите</option>}
        {profiles.map(profile=><option value={profile.id} key={profile.id}>{profile.name_ru}</option>)}
      </select></span>
      {errors.profileId&&<em role="alert">{errors.profileId}</em>}
    </label>
    {/* A machine without characteristics of its own (a Smith machine: only the stance matters) has just a name. */}
    {(settingFields.length>0||custom.length>0)&&<p className="machine-form-subtitle">Характеристики</p>}
    {settingFields.length>0&&<ExecutionSettingFields fields={settingFields} value={form.settings} disabled={saving} onChange={settings=>patch({settings})}/>}
    {custom.map((row,index)=><div className="machine-custom-row" key={index}>
      <label className="execution-settings-field"><span>Название</span>
        <input aria-label={`Новая характеристика ${index+1}: название`} maxLength={40} value={row.label} disabled={saving} onChange={e=>patchCustom(custom.map((item,at)=>at===index?{...item,label:e.target.value}:item))}/></label>
      <label className="execution-settings-field"><span>Значение</span>
        <input aria-label={`Новая характеристика ${index+1}: значение`} maxLength={60} value={row.value} disabled={saving} onChange={e=>patchCustom(custom.map((item,at)=>at===index?{...item,value:e.target.value}:item))}/></label>
      <button type="button" className="machine-custom-remove" aria-label={`Убрать характеристику ${row.label||index+1}`} disabled={saving} onClick={()=>patchCustom(custom.filter((_,at)=>at!==index))}><CloseIcon /></button>
    </div>)}
    {custom.length<CUSTOM_CHARACTERISTICS_LIMIT&&<button type="button" className="machine-custom-add" disabled={saving} onClick={()=>patchCustom([...custom,{label:'',value:''}])}>+ Новая характеристика</button>}
    {errors.settings&&<p className="execution-settings-error" role="alert">{errors.settings}</p>}
    {errors.form&&<p className="execution-settings-error" role="alert">{errors.form}</p>}
    <div className="execution-settings-actions">
      <button type="button" disabled={saving} onClick={()=>{setForm(null);setErrors({});}}>Отмена</button>
      <button type="button" className="primary" disabled={saving} onClick={save}>{saving?'Сохраняем…':'Сохранить'}</button>
    </div>
    {form.id&&<button type="button" className="danger" disabled={saving} onClick={remove}>Удалить тренажёр</button>}
  </div></>;

  return <>{renderHead('Тренажёр')}<div className="machine-picker">
    {notice&&<p className="execution-settings-notice" role="status">{notice}</p>}
    <ul className="machine-list">
      {instances.map(instance=>{
        const traits=filledSettings(instance.settings,settingFields);
        return <li key={instance.id}>
          <button type="button" className="machine-option" aria-pressed={instance.id===selected?.id} onClick={()=>choose(instance.id)}>
            <span className="machine-option-mark" aria-hidden="true"/>
            <span className="machine-option-text"><b>{instance.custom_name}</b>{traits.length>0&&<span className="machine-option-traits">{traits.map(([label,text])=><span key={label}><span>{label}</span><span>{text}</span></span>)}</span>}</span>
          </button>
          <button type="button" className="machine-option-edit" aria-label={`Изменить «${instance.custom_name}»`} onClick={()=>openForm(instance)}><PencilIcon /></button>
        </li>;
      })}
      <li>
        <button type="button" className="machine-option" aria-pressed={!selected} onClick={()=>choose(null)}>
          <span className="machine-option-mark" aria-hidden="true"/>
          <span className="machine-option-text"><b>Без тренажёра</b></span>
        </button>
      </li>
    </ul>
    <button type="button" className="machine-add" onClick={()=>openForm(null)}>+ Добавить тренажёр</button>
  </div></>;
}
