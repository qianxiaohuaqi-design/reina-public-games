import {clamp} from './space.js'
export function profile(storage,reduced){
 const key='sector07.tide.v1'
 const defaults={vol:58,sens:100,quality:1,reduce:reduced,light:0}
 let data
 try{data=JSON.parse(storage.getItem(key))}catch{}
 const settings={...defaults}
 const integer=v=>Number.isSafeInteger(v)&&v>=0
 const board=(Array.isArray(data?.board)?data.board:[]).filter(r=>r&&
   ['score','kills','wave','accuracy'].every(k=>integer(r[k]))).slice(0,5)
 function update(obj){
  if(!obj)return
  if(integer(obj.vol))settings.vol=clamp(obj.vol,0,100)
  if(integer(obj.sens))settings.sens=clamp(obj.sens,25,220)
  if([.75,1,1.5].includes(obj.quality))settings.quality=obj.quality
  if([0,1,2].includes(obj.light))settings.light=obj.light
  if(typeof obj.reduce==='boolean')settings.reduce=obj.reduce
 }
 update(data?.settings)
 let saved=!!storage
 function save(next){
  update(next)
  try{storage.setItem(key,JSON.stringify({settings,board}));saved=true}catch{saved=false}
 }
 function finish(match){
  board.push({score:match.score,kills:match.kills,wave:match.wave,won:match.phase==='won',
   accuracy:Math.round(match.hits*100/(match.shots||1))})
  board.sort((a,b)=>b.score-a.score||b.kills-a.kills)
  board.length=Math.min(5,board.length)
  save()
 }
 return {defaults,settings,save,board,finish,get saved(){return saved},get best(){return board[0]?.score||0}}
}
