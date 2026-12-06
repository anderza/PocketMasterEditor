import {connection} from './vendor/core/connection.js';
import {COMMAND_LIBRARY_DATA as commands} from './vendor/data/command-library.js';
import {
  buildSavePresetCommand, buildStreamingFlashPackets, buildClonePayload,
  calculateSonicakeCRC16, decodeNativePresetNames, HARDWARE_FXID_TO_INTERNAL_ID,
  MODULE_NAMES
} from './vendor/core/protocol.js';
import {PrstParser,POCKET_MASTER_RAW_SIZE,PRESET_RAW_SIZE} from './vendor/core/prst-parser.js';

export {connection, MODULE_NAMES};
export const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
export const slotCode = slot => (slot>50?'F':'U')+String(slot>50?slot-50:slot).padStart(2,'0');
export const asciiName = (name, fallback='Preset') =>
  String(name??'').normalize('NFKD').replace(/[^\x20-\x7e]/g,'').trim().slice(0,10) || fallback;

function decodeFrame(hex) {
  const match=hex.match(/^(?:8080)?f0((?:0[0-9a-f]){8})((?:0[0-9a-f])+)f7$/i);
  if(!match||match[2].length%4)return null;
  return Uint8Array.from(match[2].match(/.{4}/g), part=>parseInt(part[1]+part[3],16));
}
const viewOf = bytes => new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
const rawScream=0x03000000;
const modelsByRaw=Object.fromEntries(Object.entries(commands.effectTypes).map(([block,models])=>[
  block,new Map(Object.entries(models).map(([model,command])=>{
    const data=decodeFrame(command);
    return [data.length>=14?viewOf(data).getUint32(10,true):rawScream,Number(model)];
  }))
]));
const orderDefault=[0,1,2,3,4,5,6,7,8];

function record(bytes,tag,size) {
  for(let i=2;i+4+size<=bytes.length;i++){
    if(bytes[i]===tag&&bytes[i+1]===0x30&&bytes[i+2]===(size&255)&&bytes[i+3]===(size>>8))return i+4;
  }
  throw Error('В пресете отсутствует запись '+tag+'.');
}

export function decodePreset(bytes) {
  const view=viewOf(bytes);
  const mask=view.getUint32(record(bytes,1,4),true);
  const orderStart=record(bytes,2,10);
  const chain=Array.from(bytes.subarray(orderStart,orderStart+10));
  const cloneInChain=chain.includes(9)&&!chain.includes(3);
  const order=cloneInChain?chain.filter(k=>k!==255).map(k=>k===9?3:k):chain.filter(k=>k!==9);
  if(order.length!==9||new Set(order).size!==9||order.some(k=>k>8))throw Error('Получена неверная цепочка эффектов.');
  const modelStart=record(bytes,3,40);
  const paramStart=record(bytes,4,320);
  const rawIds=Array.from({length:10},(_,i)=>view.getUint32(modelStart+i*4,true));
  // Some dumps expose the active Clone ID in the AMP model field.
  const ampCloneSlot=rawIds[3]-0x0f000000;
  const ampIsClone=ampCloneSlot>=0&&ampCloneSlot<5;
  const cloneMode=Boolean(mask&512)||cloneInChain||ampIsClone;
  const models=rawIds.map((id,k)=>{
    if(k===0)return 1;
    if(k===9){
      const slot=ampIsClone?ampCloneSlot:id&255;
      return slot<5?901+slot:null;
    }
    return modelsByRaw[k]?.get(id)??HARDWARE_FXID_TO_INTERNAL_ID[id]??null;
  });
  const parameters=Array.from({length:80},(_,i)=>view.getFloat32(paramStart+i*4,true));
  if(!parameters.every(Number.isFinite))throw Error('Получены некорректные значения параметров.');
  let volume=75,bpm=120;
  for(let i=2;i+8<=orderStart;i++){
    if(bytes[i+1]!==0x20||bytes[i+2]!==4||bytes[i+3]!==0)continue;
    const value=view.getUint32(i+4,true);
    if(bytes[i]===1&&value<=100)volume=value;
    if(bytes[i]===2&&value>=40&&value<=260)bpm=value;
  }
  return {mask,cloneMode,order,models,rawIds,parameters,volume,bpm};
}

async function send(packet) {
  const ok=typeof packet==='string'?await connection.writeCommand(packet):await connection.writeRawBytes(packet);
  if(!ok)throw Error('Не удалось отправить команду. Проверь подключение.');
}
const frame = payload => buildStreamingFlashPackets(Uint8Array.from(payload))[0];

function exchange(packet, accept, timeout=6000) {
  return new Promise((resolve,reject)=>{
    const stop=connection.onMessage(hex=>{
      const bytes=decodeFrame(hex);
      if(bytes&&accept(bytes)){finish();resolve(bytes)}
    });
    const stopStatus=connection.onStatusChange(({isConnected})=>{
      if(!isConnected){finish();reject(Error('Соединение с Pocket Master потеряно.'))}
    });
    const timer=setTimeout(()=>{finish();reject(Error('Pocket Master не ответил на команду.'))},timeout);
    const finish=()=>{clearTimeout(timer);stop();stopStatus()};
    send(packet).catch(error=>{finish();reject(error)});
  });
}
function request(code, suffix=[], size=2, timeout) {
  return exchange(frame([0x12,code,...suffix]),b=>b[0]===0x12&&b[1]===code&&b.length>=size,timeout);
}
export async function beginSession() {
  await send(frame([0x12,0x30]));
  await delay(240);
}
export const readSlot = async () => {
  const slot=(await request(0x43,[],4))[2]+1;
  if(slot>100)throw Error('Pocket Master передал неверный номер пресета.');
  return slot;
};
export async function readActive() {
  const before=await readSlot();
  const patch=decodePreset(await request(0x41,[],460,10000));
  if(await readSlot()!==before)throw Error('Активный пресет успел измениться. Обнови данные.');
  return {slot:before,patch};
}
export async function readNames() {
  const data=await request(0x40,[],2002,18000);
  return decodeNativePresetNames(data);
}
export async function readLibrary(kind) {
  const data=await request(kind==='nam'?0x24:0x20,[],87);
  return Array.from({length:5},(_,i)=>({
    empty:data[i+2]!==0,
    name:new TextDecoder().decode(data.subarray(7+i*16,23+i*16)).split('\0')[0].trim()
  }));
}
export function availableModels(block,limits) {
  if(block===0)return [1];
  const options=Object.keys(commands.effectTypes[block]??{}).map(Number);
  return limits[block]?options.filter(id=>limits[block].includes(id)):options;
}
export async function selectPreset(slot) {
  await send(frame([0x11,0x43,slot-1,0,0,0]));
  for(let attempt=0;attempt<7;attempt++){
    await delay(120);
    if(await readSlot()===slot)return;
  }
  throw Error('Pocket Master не переключился на '+slotCode(slot)+'.');
}
export const setPower = (block,on) => send(commands.moduleStates[block][on?'on':'off']);
export const isCloneProfile = id => Number.isInteger(id)&&id>=901&&id<=905;
export async function setModel(block,id) {
  const clone=block===3&&isCloneProfile(id);
  const command=commands.effectTypes[clone?9:block]?.[id];
  if(!command)throw Error('Для этой модели нет команды Pocket Master.');
  if(block===3)await send(commands.ampModes[clone?'clone':'factory']);
  if(block===2&&id===201){
    await send(frame([0x11,0x47,2,0,0,0,2,0,0,0,0,0,0,3]));
  }else await send(command);
}
export function setParameter(block,id,value) {
  const payload=new Uint8Array(14);
  payload.set([0x11,0x48,block,0,0,0,id,0,0,0]);
  viewOf(payload).setFloat32(10,value,true);
  return send(frame(payload));
}
export const setField = (field,value) => send(frame([0x11,0x42,field,0x20,1,0,value&255,value>>8]));
function chainUnits(order) {
  const blockUnit=block=>block>=2&&block<=5?'fixed':block;
  return [...new Set(order.map(blockUnit))];
}
const expandOrder=units=>units.flatMap(unit=>unit==='fixed'?[2,3,4,5]:[unit]);
export function moveBlock(order,id,direction) {
  const units=chainUnits(order);
  const i=units.indexOf(id);
  const j=i+direction;
  if(i<0||j<0||j>=units.length)return null;
  [units[i],units[j]]=[units[j],units[i]];
  return expandOrder(units);
}
export function reorderBlock(order,id,target,after) {
  if(!movable(id)||id===target)return null;
  const units=chainUnits(order).filter(unit=>unit!==id);
  const i=units.indexOf(target>=2&&target<=5?'fixed':target);
  if(i<0)return null;
  units.splice(i+Number(after),0,id);
  const result=expandOrder(units);
  return result.every((value,index)=>value===order[index])?null:result;
}
export function setOrder(order) {
  const command=commands.chainOrderCommands[order.map(k=>MODULE_NAMES[k]).join('-')];
  if(!command)throw Error('Pocket Master не поддерживает такой порядок блоков.');
  return send(command);
}
export const movable = id => orderDefault.includes(id)&&(id<2||id>5);

async function exportRaw(slot) {
  const raw=await request(0x4f,[slot-1,0,0,0],6,8000);
  if(![POCKET_MASTER_RAW_SIZE,PRESET_RAW_SIZE].includes(raw.length)||raw.subarray(2,6).some(b=>b!==255)){
    throw Error('Pocket Master вернул неподдерживаемый ответ для '+slotCode(slot)+' ('+raw.length+' байт).');
  }
  if(raw.length===POCKET_MASTER_RAW_SIZE)decodePreset(raw);
  return raw;
}
export async function savePreset(active,target,name) {
  const command=buildSavePresetCommand(target,name);
  if(await readSlot()!==active)throw Error('Активный пресет успел измениться. Сохранение отменено.');
  await send(command);
  await delay(650);
  const raw=await exportRaw(target);
  const recorded=PrstParser.readName(raw.subarray(6));
  if(recorded!==name)throw Error('Pocket Master не подтвердил имя сохранённого пресета.');
  return decodePreset(raw);
}
export async function exportFile(slot) {
  try{
    const raw=await exportRaw(slot);
    return {bytes:PrstParser.build(raw,'Pocket Master'),name:PrstParser.readName(raw.subarray(6))};
  }catch(error){
    throw Error('Не удалось скачать '+slotCode(slot)+'. '+error.message);
  }
}
export function inspectFile(buffer) {
  if(buffer.byteLength===515){
    throw Error('Для записи этого 515-байтного файла используй Sonicake Manager. Этот формат поддерживается здесь при скачивании.');
  }
  const parsed=PrstParser.parse(buffer);
  if(!/^(pocket master|qme[- ]?10)( |$)/i.test(parsed.header))throw Error('Выбери файл .prst для Sonicake Pocket Master.');
  decodePreset(parsed.raw);
  return parsed;
}
async function stream(bytes,progress) {
  const packets=buildStreamingFlashPackets(bytes);
  for(const [i,packet] of packets.entries()){
    for(let attempt=0;;attempt++){
      try{
        await exchange(packet,b=>b[0]===0x14&&b[1]===0x08&&b[2]===0,1200);
        break;
      }catch(error){
        if(attempt>=2||!connection.isConnected)throw Error('Pocket Master не подтвердил пакет '+(i+1)+'/'+packets.length+'. '+error.message);
      }
    }
    progress(i+1,packets.length);
    await delay(10);
  }
}
export async function importFile(parsed,slot,progress) {
  const bytes=Uint8Array.from(parsed.raw);
  bytes.set([0x11,0x4f,slot-1,0,0,0]);
  await stream(bytes,progress);
  await delay(550);
  const actual=await exportRaw(slot);
  if(!actual.subarray(6).every((v,i)=>v===parsed.raw[i+6]))throw Error('Пресет после записи отличается от файла.');
}

export function validateClo(bytes) {
  if(![2696,8840].includes(bytes.length))throw Error('Неверный размер файла .clo.');
  const view=viewOf(bytes);
  if(view.getUint32(0,true)!==0x49535456||view.getUint32(4,true)!==bytes.length||
     view.getUint16(8,true)!==calculateSonicakeCRC16(bytes.subarray(12))||
     view.getUint32(124,true)!==128||view.getUint32(132,true)!==(bytes.length-648)/4){
    throw Error('Не удалось проверить формат и контрольную сумму .clo.');
  }
  for(let i=104;i<bytes.length;i+=4)if(!Number.isFinite(view.getFloat32(i,true)))throw Error('Файл .clo содержит некорректные коэффициенты.');
  return bytes;
}
export function makeIR(samples,rate,index,name) {
  if(!samples.length||!Number.isFinite(rate)||rate<=0)throw Error('Не удалось прочитать WAV.');
  const ir=new Uint8Array(2122);
  ir.set([0x11,0x21,0,0,0,0,index,0,0x10,0x0a]);
  ir.set(new TextEncoder().encode(name),10);
  const view=viewOf(ir);
  let nonZero=false;
  for(let i=0;i<512;i++){
    const source=i*rate/44100,offset=Math.floor(source),blend=source-offset;
    const sample=(samples[offset]??0)*(1-blend)+(samples[offset+1]??0)*blend;
    const value=Math.round(Math.max(-1,Math.min(1,sample))*8388607);
    if(value)nonZero=true;
    view.setInt32(74+4*i,value,true);
  }
  if(!nonZero)throw Error('В начале импульса тишина. Выбери WAV с импульсом у начала файла.');
  return ir;
}
export async function loadLibrarySlot(kind,index,name,data,progress) {
  await readLibrary(kind);
  const event=kind==='nam'?3:4;
  let committed=false;
  const unsubscribe=connection.onMessage(hex=>{
    const packet=decodeFrame(hex);
    if(packet?.[0]===0x12&&packet[1]===0x1b&&packet[2]===event)committed=true;
  });
  try{
    await stream(kind==='nam'?buildClonePayload(index,name,validateClo(data)):data,progress);
    for(let i=0;i<30&&!committed;i++)await delay(200);
    if(!committed)throw Error('Все пакеты получены, но Pocket Master не подтвердил сохранение в память.');
  }finally{unsubscribe()}
  for(let attempt=0;attempt<4;attempt++){
    const slot=(await readLibrary(kind))[index];
    if(!slot.empty&&slot.name===name)return;
    await delay(600);
  }
  throw Error('Pocket Master не подтвердил запись «'+name+'».');
}

export function watchDevice(callback) {
  connection.onProgramChange(callback);
  connection.onMessage(hex=>{
    const bytes=decodeFrame(hex);
    if(bytes?.[0]===0x12&&bytes[1]===0x43&&bytes.length>=4&&bytes[2]<100)callback(bytes[2]+1);
  });
}
