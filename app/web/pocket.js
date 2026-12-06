import {
  connection, MODULE_NAMES, slotCode, asciiName, delay, beginSession, readSlot, readActive, readNames, readLibrary,
  availableModels, selectPreset, setPower, setModel, isCloneProfile, setParameter, setField, moveBlock, reorderBlock, setOrder, movable,
  savePreset, exportFile, inspectFile, importFile, makeIR, validateClo, loadLibrarySlot, watchDevice
} from './device.js';
import {readBackup,storeBackup} from './library-backups.js';

const $=id=>document.getElementById(id);
window.esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const getJSON=async path=>{
  const response=await fetch(path);
  if(!response.ok)throw Error('Не удалось открыть каталог Pocket Master.');
  return response.json();
};
const [effects,capabilities]=await Promise.all([
  getJSON('vendor/data/effect_library.json'),getJSON('vendor/data/device_capabilities.json')
]);
const limits=capabilities.models.pocketMaster.effects;
const editor=$('hardwareEditor');
const banks=[...document.querySelectorAll('[data-bank]')];
const presetBanks=[...document.querySelectorAll('[data-preset-bank]')];
const controlIds=['importPreset','exportPreset','savePreset','refresh'];
const slotMenu=$('slotMenu'), slotDownload=$('slotDownload');
let bank='presets',presetBank='user',names=[],libraries={nam:[],ir:[]};
let active=null,selected=3,dirty=false,busy=false,pendingFile=null,mediaTarget=null;
let deviceReady=false,dragging=null;
let menuTarget=null;

function note(text,error=false) {
  $('hardwareMessage').textContent=text;
  $('hardwareMessage').toggleAttribute('data-error',error);
}
function power(block) {return Boolean(active.patch.mask&(1<<block))}
function actualBlock(block) {return block===3&&active.patch.cloneMode?9:block}
const isPocketName=name=>!/(smart[\s_-]*box|qme[\s_-]*20)/i.test(name)&&/(pocket|qme[\s_-]*10|sonic[\s_-]*(?:master|ake))/i.test(name);
function modelLabel(model,block) {
  if(isCloneProfile(model)){
    const item=libraries.nam[model-901];
    return (item&&!item.empty&&item.name)||'NAM '+(model-900);
  }
  if(model===null&&block===9)return 'NAM / Clone';
  if(model>=416&&model<=420)return libraries.ir[model-416]?.name||'User IR '+(model-415);
  return effects[model]?.name??'Неизвестная модель';
}
function populateList() {
  const list=$('slotList'),scroll=list.scrollTop;
  const query=$('slotSearch').value.toLowerCase().trim();
  const presets=bank==='presets';
  $('presetBanks').hidden=!presets;
  $('slotSearch').hidden=!presets;
  banks.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.bank===bank)));
  presetBanks.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.presetBank===presetBank)));
  if(!active){list.innerHTML='';return}
  if(presets){
    const from=presetBank==='user'?1:51;
    list.innerHTML=Array.from({length:50},(_,i)=>from+i).filter(slot=>
      (slotCode(slot)+' '+(names[slot-1]??'')).toLowerCase().includes(query)
    ).map(slot=>`<button class="slot ${slot===active.slot?'on':''}" type="button" data-slot="${slot}" ${busy?'disabled':''}>
     <span class="mono">${slotCode(slot)}</span><span>${esc(names[slot-1]||'—')}</span></button>`).join('');
  }else{
    list.innerHTML=libraries[bank].map((item,i)=>`<button class="slot" type="button" data-library-slot="${i}" ${busy||item.empty?'disabled':''}>
     <span class="mono">${bank.toUpperCase()} ${i+1}</span><span>${esc(item.empty?'Пусто':item.name)}</span></button>`).join('');
  }
  list.scrollTop=scroll;
}
function status() {
  const connected=deviceReady&&connection.isConnected;
  $('connectionStatus').textContent=connected?(connection.connectionType==='usb'?'USB':'Bluetooth')+' · подключён':'Процессор отключён';
  $('connectionStatus').classList.toggle('online',connected);
  $('disconnect').hidden=!connection.isConnected;
  $('disconnect').disabled=busy;
  for(const id of ['usb','bluetooth'])$(id).disabled=busy||connection.isConnected;
  for(const id of controlIds)$(id).disabled=busy||!connected||!active;
  for(const element of [...banks,...presetBanks,$('slotSearch')])element.disabled=busy;
  const fieldset=editor.querySelector('fieldset');
  if(fieldset)fieldset.disabled=busy;
}
function render() {
  closeSlotMenu();
  $('editorSource').textContent=active?'POCKET MASTER / '+slotCode(active.slot):'SONICAKE / QME‑10';
  $('currentTitle').textContent=active?names[active.slot-1]||slotCode(active.slot):'Pocket Master';
  populateList();
  if(!active){
    editor.innerHTML='<section class="box welcome"><h2>Подключи Pocket Master</h2><p>Используй USB или выбери процессор в окне Bluetooth.</p></section>';
  }else if(bank!=='presets'){
    const kind=bank;
    editor.innerHTML=`<section class="box library-panel"><div class="bar"><h2>${kind==='nam'?'Профили усилителя':'Импульсы кабинетов'}</h2></div>
     <div class="library-rows">${libraries[kind].map((item,index)=>`<div class="library-row"><span><strong>${kind.toUpperCase()} ${index+1}</strong> · ${esc(item.empty?'Пусто':item.name)}</span>
      <div class="tools">${kind==='nam'&&!item.empty?`<button type="button" data-use-profile="${901+index}" ${busy?'disabled':''}>Выбрать в AMP</button>`:''}
      <button type="button" data-load="${index}" ${busy?'disabled':''}>Загрузить ${kind==='nam'?'NAM / CLO':'WAV'}</button></div></div>`).join('')||
      '<p class="muted">Список не прочитан. Нажми «Обновить».</p>'}</div></section>`;
  }else{
    const patch=active.patch;
    const paramBlock=actualBlock(selected);
    const model=patch.models[paramBlock];
    const definition=effects[model]??(paramBlock===9?effects[901]:null);
    const title=modelLabel(model,paramBlock);
    const allowed=availableModels(selected,limits).filter(id=>effects[id]&&(id<416||id>420||!libraries.ir[id-416]?.empty));
    if(selected===3)for(let i=0;i<5;i++)if(!libraries.nam[i]?.empty&&libraries.nam[i]?.name)allowed.push(901+i);
    if(!allowed.includes(model))allowed.unshift(model);
    const params=(definition?.alg??[]).map(p=>({
      name:p.name,algId:p.algId,default:p.defaultValue,step:p.step||1,unit:p.unit??'',
      toggle:p.widgetType===1,options:p.options,min:p.min??0,max:p.max??(p.options?p.options.length-1:1)
    }));
    const chain=patch.order.map(block=>`<div class="chain-card">
     <button type="button" data-real-block="${block}" draggable="${movable(block)}" data-movable="${movable(block)}" aria-pressed="${selected===block}">
     ${MODULE_NAMES[block]}<small>${esc(modelLabel(patch.models[actualBlock(block)],actualBlock(block)))}</small></button>
     <button type="button" data-chain-power="${block}" class="chain-power" aria-pressed="${power(block)}"
      aria-label="${MODULE_NAMES[block]} · Включение эффекта" title="${power(block)?'Выключить':'Включить'} ${MODULE_NAMES[block]}"></button></div>`).join('');
    editor.innerHTML=`<fieldset class="editor-shell" ${busy?'disabled':''}><section class="box">
     <div class="bar"><h2>Цепочка сигнала</h2><small>${dirty?'Есть несохранённые изменения':'Параметры прочитаны с Pocket Master'}</small></div>
     <div class="chain">${chain}</div>
     <div class="bar"><h2>${MODULE_NAMES[selected]}</h2><div class="tools">
     ${movable(selected)?[-1,1].map(dir=>`<button type="button" class="square" data-move="${dir}" ${moveBlock(patch.order,selected,dir)?'':'disabled'} aria-label="${dir<0?'Переместить эффект влево':'Переместить эффект вправо'}">${dir<0?'←':'→'}</button>`).join(''):''}
     <label><input id="effectOn" type="checkbox" ${power(selected)?'checked':''}> Включён</label>
     <select id="model" aria-label="Модель эффекта">${allowed.map(id=>`<option value="${id??''}" ${id===model?'selected':''}>${esc(modelLabel(id,id===model?paramBlock:selected))}</option>`).join('')}</select>
     </div></div>
     ${renderGear(selected,definition?{...definition,origin:definition.descriptionEn,params}:null,title,
      paramBlock===9?patch.parameters.map((v,i)=>i>=24&&i<32?patch.parameters[i+48]:v):patch.parameters,power(selected))}
     <div class="field-grid"><label>Громкость пресета<input id="volume" type="number" min="0" max="100" value="${patch.volume}"></label>
     <label>BPM<input id="bpm" type="number" min="40" max="260" value="${patch.bpm}"></label></div>
    </section></fieldset>`;
  }
  status();
}
async function run(action,{syncAfterError=true}={}) {
  if(busy)return;
  busy=true;status();
  try{await action()}
  catch(error){
    note(error.message||String(error),true);
    if(syncAfterError&&deviceReady&&connection.isConnected){
      try{active=await readActive()}catch{active=null}
    }
  }finally{busy=false;render()}
}
async function connect(type) {
  await run(async()=>{
    note('Подключаюсь к Pocket Master…');
    try{
      if(type==='usb'){
        const devices=(await connection.getAvailableUsbDevices()).filter(pair=>pair.output&&
          /pocket|qme[ -]?10|sonic master|sonicake/i.test(pair.name)&&!/smart box|qme[ -]?20/i.test(pair.name)&&
          pair.input.name.replace(/\s*\[\d+\]$/,'')===pair.output.name.replace(/\s*\[\d+\]$/,''));
        if(devices.length!==1)throw Error(devices.length?'Оставь подключённым один Pocket Master.':'Порт Pocket Master не найден. Проверь USB-кабель и разрешение MIDI/SysEx.');
        await connection.connectUsb(devices[0]);
        connection.midiAccess.onstatechange=()=>{
          if(connection.midiInput?.state==='disconnected'||connection.midiOutput?.state==='disconnected')connection.disconnect();
        };
      }else{
        await connection.connectBle(device=>!device.name||isPocketName(device.name));
      }
      note('Открываю сессию редактирования…');
      await beginSession();
      note('Читаю активный пресет…');
      try{active=await readActive()}
      catch(error){throw Error('Не удалось прочитать активный пресет. '+error.message)}
      presetBank=active.slot>50?'factory':'user';
      deviceReady=true;dirty=false;
      await syncLibraries();
    }catch(error){connection.disconnect();throw error}
  },{syncAfterError:false});
}
async function syncLibraries() {
  const missing=[];
  try{names=await readNames()}catch{missing.push('пресетов')}
  for(const kind of ['nam','ir']){
    if(!connection.isConnected)throw Error('Соединение с Pocket Master потеряно.');
    try{libraries[kind]=await readLibrary(kind)}catch{missing.push(kind.toUpperCase())}
  }
  if(!connection.isConnected)throw Error('Соединение с Pocket Master потеряно.');
  note(missing.length?'Пресет открыт. Не прочитаны списки: '+missing.join(', ')+'. Нажми «Обновить».':
    'Пресет и банки прочитаны с Pocket Master.',missing.length>0);
}
connection.onStatusChange(({isConnected})=>{
  if(isConnected)return;
  active=null;dirty=false;deviceReady=false;names=[];libraries={nam:[],ir:[]};
  note('Pocket Master отключён.');render();
});
watchDevice(slot=>{
  if(busy||!active||slot===active.slot)return;
  void run(async()=>{
    active=await readActive();dirty=false;presetBank=active.slot>50?'factory':'user';
    note('На Pocket Master выбран '+slotCode(active.slot)+'.');
  });
});
async function edit(action,verified,focusSelector) {
  await run(async()=>{
    const slot=active.slot;
    if(await readSlot()!==slot)throw Error('Активный пресет успел измениться. Повтори настройку.');
    await action();
    await delay(connection.connectionType==='ble'?140:85);
    active=await readActive();
    if(active.slot!==slot||!verified(active.patch))throw Error('Pocket Master не подтвердил изменение. Показаны считанные параметры.');
    dirty=true;
    note('Изменение применено. Чтобы оставить его в памяти, сохрани пресет.');
  });
  if(focusSelector)editor.querySelector(focusSelector)?.focus({preventScroll:true});
}
function togglePower(block,focus) {
  const enabled=!power(block);
  return edit(()=>setPower(block,enabled),patch=>Boolean(patch.mask&(1<<block))===enabled,focus);
}
function changeParameter(id,value,focus=false) {
  if(busy||!active||!Number.isFinite(value))return;
  const block=actualBlock(selected);
  return edit(()=>setParameter(block,id,value),patch=>Math.abs(patch.parameters[block*8+id]-value)<.001,
    focus?`[data-gear-dial="${id}"]`:null);
}
async function changeModel(block,id,{openAmp=false}={}) {
  await edit(()=>setModel(block,id),patch=>{
    const clone=block===3&&isCloneProfile(id);
    const verified=patch.models[clone?9:block]===id&&(block!==3||patch.cloneMode===clone);
    if(verified&&openAmp){selected=3;bank='presets'}
    return verified;
  },'#model');
}
attachGearControls(editor,changeParameter);

editor.onclick=event=>{
  const d=event.target.closest('button')?.dataset;
  if(!d||busy||!active)return;
  if(d.chainPower!==undefined){const k=+d.chainPower;void togglePower(k,`[data-chain-power="${k}"]`);return}
  if(d.gearPower!==undefined){void togglePower(selected);return}
  if(d.realBlock!==undefined){selected=+d.realBlock;render();editor.querySelector(`[data-real-block="${selected}"]`)?.focus();return}
  if(d.useProfile!==undefined){void changeModel(3,+d.useProfile,{openAmp:true});return}
  if(d.move){
    const order=moveBlock(active.patch.order,selected,+d.move);
    if(order)void edit(()=>setOrder(order),patch=>order.every((v,i)=>v===patch.order[i]),`[data-move="${d.move}"]`);
  }
  if(d.load!==undefined){
    mediaTarget={kind:bank,index:+d.load};
    const input=$('toneFile');input.value='';input.accept=bank==='nam'?'.nam,.clo':'.wav';input.click();
  }
};
function clearDropHighlight(){
  editor.querySelector('[data-drop-edge]')?.removeAttribute('data-drop-edge');
}
editor.ondragstart=event=>{
  const button=event.target.closest('button[data-real-block][draggable=true]');
  if(!button||busy||!active){event.preventDefault();return}
  dragging=Number(button.dataset.realBlock);
  event.dataTransfer.effectAllowed='move';
  event.dataTransfer.setData('text/plain',String(dragging));
};
function readDrop(event){
  const button=event.target.closest('.chain-card')?.querySelector('[data-real-block]');
  if(!button||dragging===null||busy||!active)return null;
  const bounds=button.getBoundingClientRect();
  const after=event.clientX>=bounds.left+bounds.width/2;
  const order=reorderBlock(active.patch.order,dragging,Number(button.dataset.realBlock),after);
  return order&&{button,after,order};
}
editor.ondragover=event=>{
  clearDropHighlight();
  const drop=readDrop(event);
  if(!drop)return;
  event.preventDefault();event.dataTransfer.dropEffect='move';
  drop.button.dataset.dropEdge=drop.after?'after':'before';
};
editor.ondrop=event=>{
  const drop=readDrop(event);
  if(!drop)return;
  event.preventDefault();clearDropHighlight();
  dragging=null;
  void edit(()=>setOrder(drop.order),patch=>drop.order.every((v,i)=>v===patch.order[i]));
};
editor.ondragend=()=>{clearDropHighlight();dragging=null};
editor.onchange=event=>{
  const el=event.target;
  if(busy||!active)return;
  if(el.dataset.realParam!==undefined){changeParameter(+el.dataset.realParam,el.type==='checkbox'?Number(el.checked):+el.value);return}
  if(el.id==='effectOn'){void togglePower(selected,'#effectOn');return}
  if(el.id==='model'&&el.value){
    void changeModel(selected,+el.value);
    return;
  }
  if(['volume','bpm'].includes(el.id)&&el.value!==''&&el.validity.valid){
    const field=el.id,value=+el.value;
    void edit(()=>setField(field==='volume'?1:2,value),patch=>patch[field]===value,`#${field}`);
  }
};
$('slotList').onclick=event=>{
  const slot=Number(event.target.closest('[data-slot]')?.dataset.slot);
  if(!active||busy||!slot||slot===active.slot)return;
  if(dirty&&!confirm('Переключить пресет без сохранения изменений?'))return;
  void run(async()=>{
    await selectPreset(slot);active=await readActive();dirty=false;
    note('Выбран '+slotCode(slot)+'.');
  });
};
$('slotSearch').oninput=populateList;
for(const button of banks)button.onclick=()=>{bank=button.dataset.bank;render()};
for(const button of presetBanks)button.onclick=()=>{presetBank=button.dataset.presetBank;populateList()};
$('usb').onclick=()=>connect('usb');
$('bluetooth').onclick=()=>connect('ble');
$('disconnect').onclick=()=>{
  if(!dirty||confirm('Отключиться без сохранения изменений текущего пресета?'))connection.disconnect({forget:true});
};
$('refresh').onclick=()=>run(async()=>{
  const current=await readActive();
  if(current.slot!==active?.slot)dirty=false;
  active=current;presetBank=active.slot>50?'factory':'user';
  await syncLibraries();
});
function download(file,name) {
  const blob=file instanceof Blob?file:new Blob([file],{type:'application/octet-stream'});
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');link.href=url;link.download=name;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function downloadPreset(slot) {
  return run(async()=>{
    note('Читаю пресет '+slotCode(slot)+' из памяти Pocket Master…');
    const {bytes,name}=await exportFile(slot);
    const filename=(name||names[slot-1]||'Preset').replace(/[<>:"/\\|?*]/g,'_').trim();
    download(bytes,`${slotCode(slot)}-${filename}.prst`);
    note('Пресет '+slotCode(slot)+' скачан из памяти процессора.');
  },{syncAfterError:false});
}
$('exportPreset').onclick=()=>downloadPreset(active.slot);
function backupKey(kind,index,name) {
  const device=connection.connectionType==='ble'?connection.bleDevice?.id:connection.midiInput?.id;
  return JSON.stringify([connection.connectionType,device??connection.deviceName,kind,index,name]);
}
function closeSlotMenu() {
  slotMenu.hidden=true;menuTarget=null;
}
function openSlotMenu(row,x,y) {
  if(!row||row.disabled||!active||busy||!connection.isConnected)return false;
  const kind=bank,index=Number(kind==='presets'?row.dataset.slot:row.dataset.librarySlot);
  if(!Number.isInteger(index))return false;
  menuTarget={kind,index,row};
  slotDownload.textContent=kind==='presets'?'Скачать пресет':kind==='nam'?'Скачать профиль NAM / CLO':'Скачать импульс IR';
  slotMenu.hidden=false;
  slotMenu.style.left=Math.max(4,Math.min(x,innerWidth-slotMenu.offsetWidth-4))+'px';
  slotMenu.style.top=Math.max(4,Math.min(y,innerHeight-slotMenu.offsetHeight-4))+'px';
  slotDownload.focus();
  return true;
}
$('slotList').oncontextmenu=event=>{
  if(openSlotMenu(event.target.closest('button.slot'),event.clientX,event.clientY))event.preventDefault();
};
$('slotList').onkeydown=event=>{
  if(event.key!=='ContextMenu'&&!(event.shiftKey&&event.key==='F10'))return;
  const bounds=event.target.getBoundingClientRect();
  if(openSlotMenu(event.target.closest('button.slot'),bounds.left,bounds.bottom))event.preventDefault();
};
document.addEventListener('pointerdown',event=>{if(!slotMenu.contains(event.target))closeSlotMenu()});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&menuTarget){menuTarget.row.focus();closeSlotMenu();event.preventDefault()}
});
slotDownload.onclick=()=>{
  if(!menuTarget)return;
  const {kind,index}=menuTarget;
  closeSlotMenu();
  if(kind==='presets'){void downloadPreset(index);return}
  void run(async()=>{
    const remote=(await readLibrary(kind))[index];
    const file=remote&&!remote.empty?await readBackup(backupKey(kind,index,remote.name)):null;
    if(!file)throw Error('Для этой ячейки нет локальной копии. Pocket Master передаёт название, а чтение самого файла не подтверждено.');
    download(file,file.name);
    note('Скачана локальная копия «'+file.name+'».');
  },{syncAfterError:false});
};
function openWriteDialog(parsed) {
  pendingFile=parsed;
  $('writeTitle').textContent=parsed?'Импорт пресета':'Сохранить пресет';
  $('writeNameRow').hidden=Boolean(parsed);
  $('writeName').disabled=Boolean(parsed);
  $('writeName').value=asciiName(names[active.slot-1]);
  $('writeSlot').innerHTML=Array.from({length:50},(_,i)=>`<option value="${i+1}">${slotCode(i+1)} · ${esc(names[i]||'—')}</option>`).join('');
  $('writeSlot').value=String(active.slot<=50?active.slot:1);
  $('writeHint').textContent=(parsed?'Файл «'+parsed.name+'». ':'')+'Запись заменит пресет в выбранной ячейке.';
  $('writeDialog').returnValue='';
  $('writeDialog').showModal();
}
$('savePreset').onclick=()=>openWriteDialog(null);
$('importPreset').onclick=()=>{$('prstFile').value='';$('prstFile').click()};
$('prstFile').onchange=async event=>{
  const file=event.target.files[0];
  if(!file||!active||busy)return;
  try{openWriteDialog(inspectFile(await file.arrayBuffer()))}
  catch(error){note(error.message,true)}
};
$('writeDialog').onclose=()=>{
  const parsed=pendingFile;pendingFile=null;
  if($('writeDialog').returnValue!=='commit'||busy||!active)return;
  const target=Number($('writeSlot').value),name=asciiName($('writeName').value);
  if(!Number.isInteger(target)||target<1||target>50)return;
  void run(async()=>{
    if(parsed)await importFile(parsed,target,(n,total)=>note(`Записываю пресет · ${n}/${total}`));
    else{
      const expected=active.patch;
      const recorded=await savePreset(active.slot,target,name);
      if(recorded.mask!==expected.mask||recorded.order.some((v,i)=>v!==expected.order[i])||
        recorded.rawIds.some((v,i)=>v!==expected.rawIds[i])||recorded.volume!==expected.volume||recorded.bpm!==expected.bpm||
        recorded.parameters.some((v,i)=>Math.abs(v-expected.parameters[i])>.001)){
        throw Error('Записанный пресет отличается от активного. Проверь выбранную ячейку.');
      }
    }
    await selectPreset(target);
    active=await readActive();names=await readNames();dirty=false;presetBank='user';
    note('Пресет '+slotCode(target)+' записан и прочитан обратно.');
  });
};
async function readIR(file,index,name) {
  if(file.size>32*1024*1024)throw Error('Выбери WAV до 32 МБ.');
  const bytes=await file.arrayBuffer();
  const header=new Uint8Array(bytes,0,Math.min(12,bytes.byteLength));
  if(String.fromCharCode(...header.subarray(0,4))!=='RIFF'||String.fromCharCode(...header.subarray(8,12))!=='WAVE'){
    throw Error('Выбери импульс в формате RIFF/WAV.');
  }
  const context=new AudioContext({sampleRate:44100});
  try{
    const audio=await context.decodeAudioData(bytes);
    const samples=new Float32Array(Math.min(audio.length,1024));
    for(let i=0;i<audio.numberOfChannels;i++){
      const channel=audio.getChannelData(i);
      for(let j=0;j<samples.length;j++)samples[j]+=channel[j]/audio.numberOfChannels;
    }
    return makeIR(samples,audio.sampleRate,index,name);
  }finally{await context.close()}
}
async function convertNam(file) {
  if(file.size>10*1024*1024)throw Error('Выбери NAM до 10 МБ.');
  const [nam,response]=await Promise.all([file.text(),fetch('nam_reference_di_44100.f32')]);
  if(!response.ok)throw Error('Тестовый сигнал для преобразования NAM недоступен.');
  const di=new Float32Array(await response.arrayBuffer());
  return new Promise((resolve,reject)=>{
    const worker=new Worker('nam-worker.js');
    function finish(error,result) {
      clearTimeout(timer);worker.terminate();
      if(error)reject(error);else resolve(result);
    }
    const timer=setTimeout(()=>finish(Error('Преобразование NAM не завершилось за 15 минут.')),900000);
    worker.onerror=()=>finish(Error('Не запустилось преобразование NAM.'));
    worker.onmessage=event=>{
      try{
        if(event.data.error)throw Error('NAM не обработан: '+event.data.error);
        finish(null,validateClo(event.data.payload));
      }catch(error){finish(error)}
    };
    worker.postMessage({nam,di},[di.buffer]);
  });
}
$('toneFile').onchange=event=>{
  const file=event.target.files[0],target=mediaTarget;
  mediaTarget=null;
  if(!file||!target||!active||busy)return;
  const {kind,index}=target,name=asciiName(file.name.replace(/\.[^.]+$/,''),kind==='nam'?'Profile':'User IR');
  if(!confirm(`Записать «${name}» в ${kind.toUpperCase()} ${index+1}?`))return;
  void run(async()=>{
    note(kind==='nam'?'Готовлю профиль усилителя…':'Читаю импульс…');
    const data=kind==='ir'?await readIR(file,index,name):
      /\.nam$/i.test(file.name)?await convertNam(file):validateClo(new Uint8Array(await file.arrayBuffer()));
    await loadLibrarySlot(kind,index,name,data,(n,total)=>note(`Запись ${kind.toUpperCase()} · ${n}/${total}`));
    libraries[kind]=await readLibrary(kind);
    const confirmed=`${kind.toUpperCase()} ${index+1} · «${name}» подтверждён процессором.`;
    try{
      await storeBackup(backupKey(kind,index,libraries[kind][index].name),file);
      note(confirmed);
    }catch{note(confirmed+' Локальную копию сохранить не удалось.',true)}
  });
};
function heartbeat(){fetch('/heartbeat',{cache:'no-store'}).catch(()=>{})}
heartbeat();setInterval(heartbeat,20000);
render();
