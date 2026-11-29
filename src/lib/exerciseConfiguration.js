// Issue #149: the conditions a set is recorded with. The first five are the characteristics of a
// machine, set in its form; the rest are how the exercise itself is done (grip, stance, bench).
// Which of them an exercise shows is decided by `settingFieldsFor` (executionSettingFields.js).
export const configurationFields = [
  ['seat_setting','Положение сиденья'],
  ['back_setting','Положение спинки'],
  ['foot_support_setting','Положение упора для ног'],
  ['handle_setting','Рукоять'],
  ['handle_position_setting','Положение рукояти'],
  ['grip_width_setting','Ширина хвата'],
  ['grip_type_setting','Вид хвата'],
  ['stance_width_setting','Постановка ног'],
  ['toes_direction_setting','Носки'],
  ['toes_pitch_setting','Носки: на себя или от себя'],
  ['platform_height_setting','Ноги на платформе'],
  ['heels_setting','Пятки'],
  ['bench_angle_setting','Угол скамьи'],
];
export const machineCharacteristics=['seat_setting','back_setting','foot_support_setting','handle_setting','handle_position_setting'];

// The lists a value is chosen from, agreed with the owner on 2026-11-29 and worded as the exercise
// catalog words its variations («параллельный» хват, носки «наружу», платформа «посередине»).
// A field without a list is typed; a listed field also takes a value of the user's own («Другое»).
export const settingOptions = {
  handle_setting:['прямая','изогнутая (EZ)','канат','V-образная','одиночная (D-образная)','узкая параллельная','широкая прямая','широкая параллельная'],
  handle_position_setting:['сверху','на уровне груди','снизу'],
  grip_width_setting:['узкий','средний','широкий'],
  grip_type_setting:['прямой','обратный','параллельный','разнохват'],
  stance_width_setting:['узкая','средняя','широкая'],
  toes_direction_setting:['параллельно','наружу','внутрь'],
  toes_pitch_setting:['на себя','от себя'],
  platform_height_setting:['высоко','посередине','низко'],
  heels_setting:['на полу','на возвышении'],
  bench_angle_setting:['отрицательный наклон','горизонтальная','15–30°','45°','60°'],
};

// «v2» names this list. No recorded set carried a «settings-v1» key (grip width, bench angle…) when
// the list changed, so an older or unknown key reads as no settings.
const prefix='settings-v2:';
export function normalizeConfiguration(input={}) {
  return Object.fromEntries(configurationFields.map(([key,label])=>{
    const raw=input?.[key];
    if(raw==null || String(raw).trim()==='')return [key,null];
    const text=String(raw).trim();
    if(text.length>500)throw new Error(`${label}: не более 500 символов.`);
    return [key,text];
  }));
}
export function configurationKey(input) {
  const normalized=normalizeConfiguration(input);
  if(Object.values(normalized).every(v=>v==null))return 'standard';
  // Snapshot VALUES, never a mutable template id. Machine id is compared separately.
  return prefix+JSON.stringify(configurationFields.map(([key])=>normalized[key]));
}
export function parseConfigurationKey(key) {
  if(!key||!key.startsWith(prefix))return normalizeConfiguration({});
  try {const values=JSON.parse(key.slice(prefix.length));return normalizeConfiguration(Object.fromEntries(configurationFields.map(([field],i)=>[field,values[i]])));}
  catch {return normalizeConfiguration({});}
}

const capital=text=>text.charAt(0).toUpperCase()+text.slice(1);
const listed=(field,value)=>settingOptions[field]?.includes(value);
const labelOf=field=>configurationFields.find(([key])=>key===field)?.[1]??field;

// How one chosen value reads in a card or a history line: «Узкая постановка ног», «Носки наружу»,
// «Скамья 45°». A value of the user's own is shown under the name of its field.
function phrase(field,value) {
  if(!listed(field,value))return `${labelOf(field)}: ${value}`;
  switch(field){
    case 'grip_width_setting':return `${capital(value)} хват`;
    case 'grip_type_setting':return value==='разнохват'?'Разнохват':`${capital(value)} хват`;
    case 'stance_width_setting':return `${capital(value)} постановка ног`;
    case 'platform_height_setting':return value==='посередине'?'Ноги посередине платформы':`Ноги ${value} на платформе`;
    case 'heels_setting':return `Пятки ${value}`;
    case 'bench_angle_setting':return value==='отрицательный наклон'?'Скамья с отрицательным наклоном':`Скамья ${value}`;
    default:return `${labelOf(field)}: ${value}`;
  }
}

// The phrases shown for the settings `fields` of `settings`, in the order of the list above. The width
// and the kind of a grip read as one («Широкий обратный хват»), and so do a handle and where it hangs
// («Рукоять канат, сверху») and the two things said about the toes («Носки параллельно, на себя»). A machine's own settings are named shortly: «Сиденье 4», «Упор 3».
export function describeSettings(settings,fields=configurationFields.map(([field])=>field)) {
  const value=field=>fields.includes(field)&&settings?.[field]!=null&&String(settings[field]).trim()!==''?String(settings[field]).trim():null;
  const phrases=[];
  for(const [field,short] of [['seat_setting','Сиденье'],['back_setting','Спинка'],['foot_support_setting','Упор']]){
    if(value(field))phrases.push(`${short} ${value(field)}`);
  }
  const handle=[value('handle_setting'),value('handle_position_setting')].filter(Boolean);
  if(handle.length)phrases.push(`Рукоять ${handle.join(', ')}`);
  const width=value('grip_width_setting'),kind=value('grip_type_setting');
  if(width&&kind&&listed('grip_width_setting',width)&&listed('grip_type_setting',kind))phrases.push(kind==='разнохват'?`${capital(width)} разнохват`:`${capital(width)} ${kind} хват`);
  else {
    if(width)phrases.push(phrase('grip_width_setting',width));
    if(kind)phrases.push(phrase('grip_type_setting',kind));
  }
  if(value('stance_width_setting'))phrases.push(phrase('stance_width_setting',value('stance_width_setting')));
  // Where the toes point and whether they are pulled up are said once: «Носки параллельно, на себя».
  const toes=[value('toes_direction_setting'),value('toes_pitch_setting')].filter(Boolean);
  if(toes.length)phrases.push(`Носки ${toes.join(', ')}`);
  for(const field of ['platform_height_setting','heels_setting','bench_angle_setting']){
    if(value(field))phrases.push(phrase(field,value(field)));
  }
  return phrases;
}
