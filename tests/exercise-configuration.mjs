import assert from 'node:assert/strict';
import {configurationFields,configurationKey,describeSettings,machineCharacteristics,parseConfigurationKey,normalizeConfiguration,settingOptions} from '../src/lib/exerciseConfiguration.js';
import {catalogVariationAxesOf,machineSettingFields,settingFieldsFor} from '../src/lib/executionSettingFields.js';
import {catalogDrafts} from '../data/exercise-catalog/index.mjs';
import {compatibleProfiles} from '../data/exercise-catalog/machine-profiles.mjs';

// Issue #149: the conditions a set is recorded with, all short texts. Five are a machine's.
assert.deepEqual(configurationFields.map(([,label])=>label),['Положение сиденья','Положение спинки','Положение упора для ног','Рукоять','Положение рукояти',
  'Ширина хвата','Вид хвата','Постановка ног','Носки','Носки: на себя или от себя','Ноги на платформе','Пятки','Угол скамьи']);
assert.deepEqual(machineCharacteristics,['seat_setting','back_setting','foot_support_setting','handle_setting','handle_position_setting']);
const known=new Set(configurationFields.map(([field])=>field));

// The lists agreed with the owner, worded as the exercise catalog words its variations.
assert.deepEqual(settingOptions.grip_width_setting,['узкий','средний','широкий']);
assert.deepEqual(settingOptions.grip_type_setting,['прямой','обратный','параллельный','разнохват']);
assert.deepEqual(settingOptions.stance_width_setting,['узкая','средняя','широкая']);
assert.deepEqual(settingOptions.toes_direction_setting,['параллельно','наружу','внутрь']);
assert.deepEqual(settingOptions.toes_pitch_setting,['на себя','от себя']);
assert.deepEqual(settingOptions.platform_height_setting,['высоко','посередине','низко']);
assert.deepEqual(settingOptions.heels_setting,['на полу','на возвышении']);
assert.deepEqual(settingOptions.bench_angle_setting,['отрицательный наклон','горизонтальная','15–30°','45°','60°']);
assert.deepEqual(settingOptions.handle_setting,['прямая','изогнутая (EZ)','канат','V-образная','одиночная (D-образная)','узкая параллельная','широкая прямая','широкая параллельная']);
assert.deepEqual(settingOptions.handle_position_setting,['сверху','на уровне груди','снизу']);
// A seat, a back and a foot support are typed as numbered on the machine; everything else is chosen.
assert.deepEqual(configurationFields.map(([field])=>field).filter(field=>!settingOptions[field]),['seat_setting','back_setting','foot_support_setting']);
assert.ok(Object.keys(settingOptions).every(field=>known.has(field)));
assert.doesNotMatch(JSON.stringify(settingOptions),/нейтральн|врозь|разнозват/i,'the catalog says «параллельный», «наружу», «разнохват»');

assert.equal(configurationKey({}),'standard');
assert.equal(configurationKey({seat_setting:'  '}),'standard');
assert.equal(configurationKey({seat_setting:' 4 '}),configurationKey({seat_setting:'4'}));
const key=configurationKey({seat_setting:'4',grip_width_setting:'широкий'});
assert.match(key,/^settings-v2:/);
assert.notEqual(key,configurationKey({seat_setting:'5',grip_width_setting:'широкий'}));
assert.deepEqual(parseConfigurationKey(key),normalizeConfiguration({seat_setting:'4',grip_width_setting:'широкий'}));
// A key of the first list, or free text, reads as no settings; a field of the first list is dropped.
const none=normalizeConfiguration({});
assert.deepEqual(parseConfigurationKey('standard'),none);
assert.deepEqual(parseConfigurationKey('settings-v1:[null,30,"3",null,null,null,null]'),none);
assert.deepEqual(parseConfigurationKey('Старые условия'),none);
assert.deepEqual(normalizeConfiguration({bench_angle_degrees:30,notes:'x'}),none);
assert.throws(()=>configurationKey({heels_setting:'a'.repeat(501)}),/Пятки: не более 500 символов/);

// How settings read in a card and in the history. A grip is one phrase, «… хват»; so is a handle.
assert.deepEqual(describeSettings({grip_width_setting:'широкий'}),['Широкий хват']);
assert.deepEqual(describeSettings({grip_type_setting:'обратный'}),['Обратный хват']);
assert.deepEqual(describeSettings({grip_width_setting:'широкий',grip_type_setting:'обратный'}),['Широкий обратный хват']);
assert.deepEqual(describeSettings({grip_width_setting:'узкий',grip_type_setting:'разнохват'}),['Узкий разнохват']);
assert.deepEqual(describeSettings({grip_type_setting:'разнохват'}),['Разнохват']);
assert.deepEqual(describeSettings({handle_setting:'канат'}),['Рукоять канат']);
assert.deepEqual(describeSettings({handle_position_setting:'сверху'}),['Рукоять сверху']);
assert.deepEqual(describeSettings({handle_setting:'канат',handle_position_setting:'сверху'}),['Рукоять канат, сверху']);
assert.deepEqual(describeSettings({seat_setting:'4',back_setting:'2',foot_support_setting:'3'}),['Сиденье 4','Спинка 2','Упор 3']);
assert.deepEqual(describeSettings({stance_width_setting:'узкая',toes_direction_setting:'наружу',toes_pitch_setting:'на себя',platform_height_setting:'высоко',heels_setting:'на возвышении'}),
  ['Узкая постановка ног','Носки наружу, на себя','Ноги высоко на платформе','Пятки на возвышении']);
// «Носки» is said once, whichever of the two is set.
assert.deepEqual(describeSettings({toes_direction_setting:'параллельно',toes_pitch_setting:'на себя'}),['Носки параллельно, на себя']);
assert.deepEqual(describeSettings({toes_direction_setting:'внутрь'}),['Носки внутрь']);
assert.deepEqual(describeSettings({toes_pitch_setting:'от себя'}),['Носки от себя']);
assert.deepEqual(describeSettings({toes_direction_setting:'наружу',toes_pitch_setting:'чуть вверх'}),['Носки наружу, чуть вверх'],'a value of the user\'s own reads the same way');
assert.deepEqual(describeSettings({platform_height_setting:'посередине'}),['Ноги посередине платформы']);
assert.deepEqual(describeSettings({bench_angle_setting:'45°'}),['Скамья 45°']);
assert.deepEqual(describeSettings({bench_angle_setting:'горизонтальная'}),['Скамья горизонтальная']);
assert.deepEqual(describeSettings({bench_angle_setting:'отрицательный наклон'}),['Скамья с отрицательным наклоном']);
// A value of the user's own («Другое») is shown under the name of its field.
assert.deepEqual(describeSettings({grip_type_setting:'молот'}),['Вид хвата: молот']);
assert.deepEqual(describeSettings({grip_width_setting:'широкий',grip_type_setting:'молот'}),['Широкий хват','Вид хвата: молот']);
// Only the asked fields, and nothing for an empty one.
assert.deepEqual(describeSettings({seat_setting:'4',grip_width_setting:'широкий'},['seat_setting']),['Сиденье 4']);
assert.deepEqual(describeSettings({seat_setting:' ',grip_width_setting:null}),[]);
assert.deepEqual(describeSettings(undefined),[]);

// Which conditions an exercise shows. Every catalog exercise tied to machine types has its own list,
// of known fields only, written in the order they are shown, and the lists name no exercise the
// catalog does not have.
const onMachines=catalogDrafts.filter(card=>compatibleProfiles[card.equipment_code]).map(card=>card.canonical_key);
assert.ok(onMachines.length>=33);
assert.deepEqual(Object.keys(machineSettingFields).sort(),[...onMachines].sort());
const order=configurationFields.map(([field])=>field);
for(const [exercise,fields] of Object.entries(machineSettingFields)){
  assert.ok(fields.length>0&&fields.every(field=>known.has(field)),exercise);
  assert.equal(new Set(fields).size,fields.length,exercise);
  assert.deepEqual(fields,order.filter(field=>fields.includes(field)),exercise);
  // The two halves of a grip, and of a handle, always go together.
  assert.equal(fields.includes('grip_width_setting'),fields.includes('grip_type_setting'),exercise);
  assert.equal(fields.includes('handle_setting'),fields.includes('handle_position_setting'),exercise);
}
// Two lists: the machine's own characteristics, and how the exercise itself is done.
assert.deepEqual(settingFieldsFor({canonicalKey:'seated_leg_extension',muscleGroup:'Ноги',onMachine:true}),{machine:['seat_setting','back_setting','foot_support_setting'],exercise:['toes_direction_setting','toes_pitch_setting']});
assert.deepEqual(settingFieldsFor({canonicalKey:'sled_leg_press_45',muscleGroup:'Ноги',onMachine:true}),{machine:['back_setting'],exercise:['stance_width_setting','toes_direction_setting','platform_height_setting']});
assert.deepEqual(settingFieldsFor({canonicalKey:'seated_machine_calf_raise',muscleGroup:'Икры',onMachine:true}),{machine:['foot_support_setting'],exercise:[]});
// A Smith machine has nothing of its own to set: only how the feet stand, which is the exercise's.
assert.deepEqual(settingFieldsFor({canonicalKey:'smith_squat',muscleGroup:'Ноги',onMachine:true}),{machine:[],exercise:['stance_width_setting','toes_direction_setting','heels_setting']});
// Issue #187: a handle is no characteristic of a machine: it said the grip a second time
// («Рукоять Средняя параллельная» over «Средний параллельный хват»). No card asks it.
const cables=catalogDrafts.filter(card=>(compatibleProfiles[card.equipment_code]??[]).includes('cable_stack')).map(card=>card.canonical_key);
assert.equal(cables.length,8);
assert.deepEqual(Object.keys(machineSettingFields).filter(exercise=>machineSettingFields[exercise].some(field=>field.startsWith('handle'))),[]);
// Issue #285: at a crossover there is no machine to choose, so nothing of a machine to set, chosen or not.
for(const onMachine of [true,false])assert.deepEqual(settingFieldsFor({canonicalKey:'rope_pushdown',muscleGroup:'Трицепс',onMachine}),{machine:[],exercise:['grip_width_setting','grip_type_setting']});
// The pulldown and the seated row keep the machine with its seat and foot support.
assert.deepEqual(settingFieldsFor({canonicalKey:'lat_pulldown',muscleGroup:'Спина',onMachine:true}),{machine:['seat_setting','foot_support_setting'],exercise:['grip_width_setting','grip_type_setting']});
// Issue #184: the pads for the feet of the seated hip machines.
assert.deepEqual(settingFieldsFor({canonicalKey:'seated_hip_abduction',muscleGroup:'Ягодицы',onMachine:true}).machine,['seat_setting','back_setting','foot_support_setting']);
// Issue #226: a person's own exercise asks nothing. «Кардио» of the group «Всё тело» had «Хват ·
// Постановка ног» in its card: an exercise of one's own has no axes, and the lists of the muscle
// groups are for the old shared cards only.
for(const own of [{owner_id:'me',muscle_group:'Всё тело',variation_axes:[]},{owner_id:'me',muscle_group:'Спина',variationAxes:[]}]){
  assert.deepEqual(catalogVariationAxesOf(own),[]);
  assert.deepEqual(settingFieldsFor({muscleGroup:own.muscle_group,variationAxes:catalogVariationAxesOf(own),onMachine:false}),{machine:[],exercise:[],definitions:[]});
}
// Issue #180: a row with the chest free has no stance to set.
assert.deepEqual(settingFieldsFor({canonicalKey:'unsupported_t_bar_row',muscleGroup:'Спина',onMachine:true}),{machine:[],exercise:['grip_width_setting','grip_type_setting']});
// A machine exercise added to the catalog later is not left without conditions.
assert.deepEqual(settingFieldsFor({canonicalKey:'new_leg_machine',muscleGroup:'Ноги',onMachine:true}),{machine:['seat_setting','back_setting','foot_support_setting'],exercise:['stance_width_setting','toes_direction_setting']});
assert.deepEqual(settingFieldsFor({canonicalKey:'new_arm_machine',muscleGroup:'Бицепс',onMachine:true}),{machine:['seat_setting','back_setting'],exercise:['grip_width_setting','grip_type_setting']});
// Without a machine: by the muscle group. The bench where exercises are done on one, the heels for squats.
assert.deepEqual(settingFieldsFor({canonicalKey:'barbell_bench_press',muscleGroup:'Грудь'}),{machine:[],exercise:['grip_width_setting','grip_type_setting','bench_angle_setting']});
assert.deepEqual(settingFieldsFor({muscleGroup:'Спина'}),{machine:[],exercise:['grip_width_setting','grip_type_setting']});
assert.deepEqual(settingFieldsFor({muscleGroup:'Ноги'}),{machine:[],exercise:['stance_width_setting','toes_direction_setting','heels_setting']});
assert.deepEqual(settingFieldsFor({muscleGroup:'Ягодицы'}),{machine:[],exercise:['stance_width_setting','toes_direction_setting']});
assert.deepEqual(settingFieldsFor({muscleGroup:'Икры'}),{machine:[],exercise:['toes_direction_setting']});
assert.deepEqual(settingFieldsFor({muscleGroup:'Всё тело'}),{machine:[],exercise:['grip_width_setting','grip_type_setting','stance_width_setting','toes_direction_setting']});
assert.deepEqual(settingFieldsFor({}),{machine:[],exercise:['grip_width_setting','grip_type_setting','stance_width_setting','toes_direction_setting']});

console.log('Configuration snapshots passed.');
