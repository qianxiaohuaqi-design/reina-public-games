export const $=id=>document.getElementById(id)
const lights=['晴朗午后','黄金暮色','深海夜色']
export function createMenu(user,apply){
 const {settings}=user
 const panel=$('panel'),trigger=$('start'),toast=$('toast')
 const set=(id,txt)=>$(id).textContent=txt
 const show=(id,visible)=>$(id).hidden=!visible
 let muted=document.documentElement.hasAttribute('data-muted'),toastTimer
 function message(text){
  clearTimeout(toastTimer)
  toast.textContent=text;toast.hidden=false
  toastTimer=setTimeout(()=>{toast.hidden=true},1250)
 }
 function refresh(){
  for(const k of ['vol','sens','quality'])$(k).value=settings[k]
  set('volVal',muted?'已静音（'+settings.vol+'%）':settings.vol+'%');set('sensVal',settings.sens+'%')
  $('reduce').checked=settings.reduce
  document.querySelectorAll('[data-light]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.light===String(settings.light)))
  apply(muted)
 }
 function change(next){user.save(next);refresh()}
 for(const k of ['vol','sens','quality']){
  $(k).oninput=()=>{if(k==='vol')muted=false;change({[k]:Number($(k).value)})}
 }
 $('reduce').onchange=()=>change({reduce:$('reduce').checked})
 $('defaults').onclick=()=>{muted=false;change({...user.defaults,light:settings.light})}
 function toggleSound(){
  muted=!muted
  if(!settings.vol){muted=false;change({vol:user.defaults.vol})}
  else refresh()
  message(muted?'已静音':'音量 '+settings.vol+'%')
 }
 function cycle(){
  change({light:(settings.light+1)%3})
  message(lights[settings.light])
 }
 function board(){
  const box=$('board')
  box.replaceChildren()
  const p=document.createElement('p')
  if(user.board.length){
   const table=document.createElement('table')
   const row=(values,head)=>{
    const tr=table.insertRow()
    for(const value of values){
     const cell=document.createElement(head?'th':'td')
     cell.textContent=value;tr.append(cell)
    }
   }
   row(['排名','结果','击破','命中率','分数'],true)
   user.board.forEach((r,i)=>row(['0'+(i+1),r.won?'通关':'第 '+r.wave+' 波',r.kills,r.accuracy+'%',r.score]))
   box.append(table)
   p.textContent=user.saved?'记录本机最高的五次成绩。':'浏览器未开放本地存储，成绩保留至关闭页面。'
  }else p.textContent='完成一场挑战后，这里会显示最高的五次成绩。'
  box.append(p)
 }
 for(const [b,id,title] of [['how','guide','操作说明'],['ranking','board','战绩榜'],['settings','options','设置']]){
  $(b).onclick=()=>{
   for(const section of panel.querySelectorAll('section'))section.hidden=section.id!==id
   if(id==='board')board()
   set('dialogTitle',title);panel.showModal()
  }
 }
 $('close').onclick=()=>panel.close()
 panel.addEventListener('click',e=>{if(e.target===panel){
  const r=panel.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)panel.close()
 }})
 for(const b of document.querySelectorAll('[data-light]'))b.onclick=()=>change({light:Number(b.dataset.light)})
 if(!document.fullscreenEnabled)$('fullscreen').hidden=true
 $('fullscreen').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
  catch{message('当前窗口无法进入全屏')}
 }
 function display(mode,m){
  document.body.dataset.mode=mode
  show('hud',mode==='play');show('menu',mode!=='play')
  set('notice','');trigger.disabled=false;toast.hidden=true
  if(mode==='play')return
  const paused=mode==='paused',end=mode==='end',win=m.phase==='won'
  show('summary',end);show('secondary',mode!=='menu');show('retry',paused)
  set('label',paused?'PAUSED':end?(win?'MISSION CLEAR':'RUN OVER'):'TIDAL RANGE')
  set('headline',paused?'挑战暂停':end?(win?'全波次完成':'挑战结束'):'潮汐试验场')
  trigger.querySelector('span').textContent=paused?'继续挑战':end?'再来一局':'开始挑战'
  set('mission',paused?'第 '+m.wave+' 波　 /　'+m.kills+' 架已击破　 /　'+m.score+' 分':
   end?(win?'能源站恢复运转。':m.hp<=0?'第 '+m.wave+' 波，生命值耗尽。':'第 '+m.wave+' 波，挑战时间已到。'):'守住海上能源站，击破三波失控无人机。')
  if(end){
   const list=$('summary');list.replaceChildren()
   for(const [name,val] of [['分数',m.score],['击破',m.kills+'/13'],['核心命中',m.crits],['命中率',Math.round(m.hits*100/(m.shots||1))+'%']]){
    const item=document.createElement('span'),v=document.createElement('strong')
    v.textContent=val;item.append(v,name);list.append(item)
   }
  }
  set('record',user.board.length?user.best:'—')
 }
 refresh()
 return {display,toggleSound,cycle,message,get muted(){return muted}}
}
