'use strict';

const gearTypes = ['Шумоподавление','Предэффекты','Перегруз','Усилитель','Кабинет','Эквалайзер','Модуляция','Дилей','Реверберация','Clone AMP'];
const ampSkins = [
 [/tweed|bassman/i,'tweed'],[/twin|vibrolux|blackface/i,'blackface'],
 [/vox|foxy|ac30|ac15/i,'vox'],[/roland|j-120/i,'jazz'],
 [/marshall|friedman|uk (?:grn|45|50|800)/i,'brit'],[/orange|juice/i,'orange-amp'],
 [/diezel|dizz/i,'blueplate'],[/mesa|rectifier|mess|l-star/i,'diamond'],
 [/soldano|solo100|solo 4/i,'soldano'],[/ampeg|ampg/i,'ampeg'],
 [/matchless|badcat|bad-k/i,'boutique'],[/supro|supdual/i,'supro'],
 [/peavey|engl|bogner|ev 51/i,'metal'],[/aer|ac pre/i,'acoustic']
];
const ampHeads=new Set(['brit','orange-amp','blueplate','diamond','soldano','ampeg','metal','acoustic']);
const pedalSkins = [
 [/scream|ts808|green (?:od|drive|overdrive)/i,'green'],[/od-1|sd-1|odb-3|yellow od/i,'yellow'],
 [/ds-1|phase 90|o-phase/i,'orange'],[/distortion\+|plustortion/i,'yellow'],
 [/crunch box|la charger|fuzz face|red haze/i,'red'],[/tone bender|sora fuzz/i,'hammer'],
 [/rat\b|darktale|decimator|cry baby|arion|micro vibe|tremulator/i,'dark'],
 [/comp4|comparoma/i,'silver'],[/ross/i,'red'],[/xotic ep/i,'hammer'],[/keeley|bb preamp/i,'silver'],
 [/octa/i,'aqua'],[/pitch|harmony/i,'pink'],[/boss ce-2b|b-chorus/i,'aqua'],[/boss vb-2|v-roto/i,'blue'],[/boss dm-2|sweet echo/i,'pink']
];
function gearIdentity(index,entry,name){
 const context=[name,entry?.fxtitle,entry?.type,entry?.origin].filter(Boolean).join(' ');
 if(index===3||index===4){
  const skin=ampSkins.find(([pattern])=>pattern.test(context))?.[1]||'metal';
  const cabinet=/(\d)\s*[x×]\s*(\d{1,2})/i.exec(context);
  const speakers=cabinet?Number(cabinet[1]):index===3&&['blackface','jazz','vox'].includes(skin)?2:1;
  return {skin,form:index===4?'cabinet':ampHeads.has(skin)?'head':'combo',speakers};
 }
 if(index===5)return {skin:/mess|v-eq/i.test(context)?'dark':'silver',form:'eq'};
 const type=index===7?'delay':index===8?'reverb':'pedal';
 let skin=pedalSkins.find(([pattern])=>pattern.test(context))?.[1];
 if(!skin){
  if(index===7)skin=/tape|slapback/i.test(context)?'warm':/analog|tube/i.test(context)?'red':'blue';
  else if(index===8)skin=/spring/i.test(context)?'warm':/plate/i.test(context)?'silver':'violet';
  else if(index===6)skin=/chorus|jet/i.test(context)?'aqua':'violet';
  else skin=index===2?'red':index===9?'violet':'dark';
 }
 let form=type;
 if(/fuzz face|red haze/i.test(context))form='round';
 else if(/cry wah|cry baby/i.test(context))form='wah';
 else if(index===7&&/tape|sweep|ring echo/i.test(context))form='rack';
 return {skin,form};
}
function gearValue(value,param){
 if(param.toggle)return value?'Вкл.':'Выкл.';
 return String(Number(value.toFixed(3)))+(param.unit?' '+param.unit:'');
}
function gearRotation(value,min,max){
 return -137+274*Math.max(0,Math.min(1,(value-min)/(max-min||1)));
}
function renderGearControl(parameter,values,index){
 const p=parameter,raw=values[index*8+p.algId],value=Number.isFinite(raw)?raw:p.default;
 const display=gearValue(value,p), label=esc(p.name);
 if(p.options)return `<label class="gear-control gear-toggle"><span>${label}</span><select class="gear-option" data-real-param="${p.algId}" aria-label="${label}">${p.options.map((text,n)=>`<option value="${n}" ${n===value?'selected':''}>${esc(text)}</option>`).join('')}</select><output>${esc(p.options[value]??'')}</output></label>`;
 if(p.toggle)return `<label class="gear-control gear-toggle"><span>${label}</span><input type="checkbox" class="gear-lever" data-real-param="${p.algId}" aria-label="${label}" ${value?'checked':''}><output>${display}</output></label>`;
 if(index===5)return `<label class="gear-control gear-channel"><span>${label}</span><input type="range" class="gear-fader" min="${p.min}" max="${p.max}" step="${p.step||1}" value="${value}" data-real-param="${p.algId}" data-unit="${esc(p.unit)}" aria-label="${label}"><output>${display}</output></label>`;
 return `<div class="gear-control"><span>${label}</span><button type="button" class="gear-knob" role="slider" aria-label="${label}" aria-valuemin="${p.min}" aria-valuemax="${p.max}" aria-valuenow="${value}" aria-valuetext="${esc(display)}" data-gear-dial="${p.algId}" data-step="${p.step||1}" data-unit="${esc(p.unit)}" style="--rotation:${gearRotation(value,p.min,p.max)}deg"><span class="gear-knob-cap" aria-hidden="true"></span></button><output>${display}</output></div>`;
}

function renderGear(index,entry,name,values,on){
 const {skin,form,speakers}=gearIdentity(index,entry,name);
 const params=entry?.params||[];
 const speakerCount=Math.min(4,Math.max(1,speakers||1));
 const isAmp=form==='combo'||form==='head';
 const powerLabel='Включить или выключить модуль';
 const lamp=isAmp?`<button type="button" class="gear-lamp gear-amp-power" data-gear-power aria-pressed="${on}" aria-label="${powerLabel}"></button>`:'<i class="gear-lamp" aria-hidden="true"></i>';
 const header=`<div class="gear-brand"><div><strong>${esc(name)}</strong><small>${esc(gearTypes[index])}</small></div>${lamp}</div>`;
 const controls=params.length?`<div class="gear-controls">${params.map(p=>renderGearControl(p,values,index)).join('')}</div>`:'';
 const style=`--control-count:${Math.max(1,params.length)};--pedal-width:${Math.max(276,params.length*67+42)}px`;
 const attributes=`data-gear-form="${form}" data-gear-skin="${skin}" data-powered="${on}" style="${style}"`;
 const grille=`<div class="gear-grille" aria-hidden="true" data-speakers="${speakerCount}">${'<i></i>'.repeat(speakerCount)}</div>`;
 let content;
 if(form==='cabinet')content=grille+header+controls;
 else if(isAmp){
  const speakerBody=form==='combo'?grille:'<div class="gear-head-vent" aria-hidden="true"></div>';
  content=`${speakerBody}<div class="gear-amp-panel">${header}${controls}</div>`;
 }else{
  const wideStomp=skin==='green'||form==='wah';
  const stomp=`<button type="button" class="gear-stomp ${wideStomp?'gear-stomp-wide':''}" data-gear-power aria-pressed="${on}" aria-label="${powerLabel}"></button>`;
  content=header+controls+`<div class="gear-base">${stomp}</div>`;
 }
 return `<div class="gear-stage"><div class="gear-unit" ${attributes}>${content}</div></div>`;
}

function knobNumber(knob,value){
 const min=Number(knob.getAttribute('aria-valuemin')),max=Number(knob.getAttribute('aria-valuemax'));
 const step=Number(knob.dataset.step);
 return Number(Math.max(min,Math.min(max,min+Math.round((value-min)/step)*step)).toFixed(4));
}
function updateKnob(knob,value){
 const min=Number(knob.getAttribute('aria-valuemin')),max=Number(knob.getAttribute('aria-valuemax'));
 const display=gearValue(value,{unit:knob.dataset.unit});
 knob.style.setProperty('--rotation',gearRotation(value,min,max)+'deg');
 knob.setAttribute('aria-valuenow',value);
 knob.setAttribute('aria-valuetext',display);
 knob.parentElement.querySelector('output').textContent=display;
}
function attachGearControls(container,commit){
 let drag=null;
 container.addEventListener('pointerdown',event=>{
  const knob=event.target.closest('[data-gear-dial]');
  if(!knob||knob.matches(':disabled')||event.button!==0||drag)return;
  drag={knob,id:event.pointerId,x:event.clientX,y:event.clientY,start:Number(knob.getAttribute('aria-valuenow'))};
  knob.setPointerCapture(event.pointerId);
  knob.classList.add('moving');
 });
 container.addEventListener('pointermove',event=>{
  if(!drag||event.pointerId!==drag.id)return;
  const {knob,x,y,start}=drag;
  const extent=Number(knob.getAttribute('aria-valuemax'))-Number(knob.getAttribute('aria-valuemin'));
  const distance=y-event.clientY+(event.clientX-x)*0.65;
  updateKnob(knob,knobNumber(knob,start+distance*extent/(event.shiftKey?760:190)));
 });
 function finish(event){
  if(!drag||event.pointerId!==drag.id)return;
  const {knob,id,start}=drag;
  drag=null;
  if(knob.hasPointerCapture(id))knob.releasePointerCapture(id);
  knob.classList.remove('moving');
  if(event.type!=='pointerup'){updateKnob(knob,start);return}
  const value=Number(knob.getAttribute('aria-valuenow'));
  if(value!==start)commit(Number(knob.dataset.gearDial),value,true);
 }
 container.addEventListener('pointerup',finish);
 container.addEventListener('pointercancel',finish);
 container.addEventListener('lostpointercapture',finish);
 container.addEventListener('keydown',event=>{
  const knob=event.target.closest('[data-gear-dial]');
  if(!knob||knob.matches(':disabled')||drag)return;
  const start=Number(knob.getAttribute('aria-valuenow')),step=Number(knob.dataset.step);
  const changes={ArrowUp:step,ArrowRight:step,ArrowDown:-step,ArrowLeft:-step,PageUp:step*10,PageDown:-step*10};
  const proposed=event.key==='Home'?Number(knob.getAttribute('aria-valuemin')):
   event.key==='End'?Number(knob.getAttribute('aria-valuemax')):start+changes[event.key];
  if(!Number.isFinite(proposed))return;
  event.preventDefault();
  const value=knobNumber(knob,proposed);
  if(value===start)return;
  updateKnob(knob,value);
  commit(Number(knob.dataset.gearDial),value,true);
 });
 const wheelTimers=new WeakMap();
 container.addEventListener('wheel',event=>{
  const fader=event.target.closest('.gear-fader');
  if(!fader||fader.matches(':disabled')||event.ctrlKey||!event.deltaY)return;
  event.preventDefault();
  const before=fader.value;
  if(event.deltaY<0)fader.stepUp();else fader.stepDown();
  if(fader.value===before)return;
  fader.parentElement.querySelector('output').textContent=gearValue(Number(fader.value),{unit:fader.dataset.unit});
  clearTimeout(wheelTimers.get(fader));
  wheelTimers.set(fader,setTimeout(()=>{
   if(fader.isConnected&&!fader.matches(':disabled'))commit(Number(fader.dataset.realParam),Number(fader.value));
  },160));
 },{passive:false});
 container.addEventListener('input',event=>{
  const fader=event.target.closest('.gear-fader');
  if(fader)fader.parentElement.querySelector('output').textContent=gearValue(Number(fader.value),{unit:fader.dataset.unit});
 });
}
