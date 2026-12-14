import {$} from './menu.js'

// Only the trusted same-document reader mounts this chapter as srcdoc.
export const story=parent!==window&&document.documentElement.hasAttribute('data-archive')

export function signal(event,detail={}){
 if(story)parent.postMessage({type:'archive-'+event,...detail},'*')
}

export function archiveScreen(mode,m){
 if(mode==='menu'){
  $('menu').hidden=true
  $('return').textContent='归还借书卡'
  document.querySelector('.brand span').textContent='第 0 层　/　BH-0007'
  return
 }
 if(mode==='play'){signal('play');return}
 const won=m.phase==='won',paused=mode==='paused'
 $('label').textContent=paused?'潮汐回声　/　暂停':'潮汐回声　/　'+(won?'终章':'未完')
 $('headline').textContent=paused?'留在这一页':won?'潮声归档':'信号中断'
 if(won)$('mission').textContent='日志第三页　「灯又亮了。谢谢你，我能回岸了。」'
 else if(!paused)$('mission').textContent=(m.hp<=0?'连接断开':'时间已到')+'，第 '+m.wave+' 页尚未找回。'
 if(paused)signal('pause')
 else signal('end',{won,score:m.score})
}
