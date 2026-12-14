import { BOXES, HALF } from './layout.js'
import { names, tools } from './match.js'

const ivory = '#fffdf0', cyan = '#a7e4dc', gold = '#f4ce85', red = '#ff7058'
const navy = '#061d2a', ink = 'rgba(5,20,30,.64)', muted = '#cfdbda'
const pi = Math.PI, tau = pi * 2
const pad = n => String(n).padStart(2, '0')
const clamp = x => Math.min(1, Math.max(0,x))
const clock = sec => {
  const t = Math.max(0, Math.ceil(sec))
  return pad(Math.floor(t / 60)) + ':' + pad(t % 60)
}
const lightNames = ['晴朗午后','黄金暮色','深海夜色']

// Match is the source of truth. Only transient feedback and per-device
// statistics live here. All animation is on the pausable simulation clock.
export function createHUD(canvas) {
  const c = canvas.getContext('2d')
  let W, H, cx, cy, edge, compact, tiny, radar, chart, ringShade, hurtShade, frameShade
  let feedback, impacts, feed, summary, changeAt, noticeAt
  function reset() {
    feedback = null
    feed = []
    impacts = []
    summary = tools.map(() => ({shots:0, hits:0, crits:0, kills:0}))
    changeAt = noticeAt = -100
  }
  reset()

  function event(e,m) {
    if (e.type === 'hurt') {
      if (!e.source) return
      impacts.push({time:m.time, angle:Math.atan2(e.source.x-m.p.x,m.p.z-e.source.z)})
      if (impacts.length > 5) impacts.shift()
    } else if (e.type === 'pulse') {
      const data = summary[e.slot]
      data.shots++
      if (!e.hit.target) return
      const critical = e.hit.kind === 'core'
      data.hits++
      if (critical) data.crits++
      feedback = {time:m.time, critical, kill:e.kill, points:e.points}
      if (e.kill) {
        data.kills++
        feed.unshift({time:m.time, tool:tools[e.slot].name, target:names[e.hit.target.variant], critical, points:e.points})
        if (feed.length > 3) feed.pop()
      }
    } else if (e.type === 'select') changeAt = m.time
    else if (e.type === 'charged') noticeAt = m.time
    else if (e.type === 'wave') impacts.length = 0
  }

  function rect(x,y,w,h,color) {
    c.fillStyle = color
    c.fillRect(x,y,w,h)
  }
  function path(color,width,...points) {
    c.beginPath()
    c.moveTo(points[0],points[1])
    for (let i=2;i<points.length;i+=2) c.lineTo(points[i],points[i+1])
    if (width) {
      c.lineWidth = width
      c.strokeStyle = color
      c.stroke()
    } else {
      c.fillStyle = color
      c.fill()
    }
  }
  function txt(label,x,y,size,color=ivory,align='left',weight=700,num=false) {
    c.fillStyle = color
    c.font = weight+' '+size+'px '+(num ? '"Bahnschrift","Arial",sans-serif' : '"Microsoft YaHei","PingFang SC",sans-serif')
    c.textAlign = align
    c.textBaseline = 'middle'
    c.fillText(label,x,y)
  }
  function arc(x,y,r,a,b,color,width=1) {
    c.beginPath()
    c.arc(x,y,r,a,b)
    if (width===0) {
      c.fillStyle = color
      c.fill()
    } else {
      c.strokeStyle = color
      c.lineWidth = width
      c.stroke()
    }
  }
  function resize(width,height,dpr=1) {
    const scale = Math.max(.78,Math.min(1.36,Math.min(width/1190,height/760)))
    W = Math.max(1,width)/scale
    H = Math.max(1,height)/scale
    cx = W/2
    cy = H/2
    compact = W < 855 || H < 555
    tiny = W < 610
    edge = compact ? 12 : 22
    radar = tiny ? 82 : compact ? 100 : 120
    canvas.width = Math.max(1,Math.round(width*dpr))
    canvas.height = Math.max(1,Math.round(height*dpr))
    c.setTransform(canvas.width/W,0,0,canvas.height/H,0,0)
    chart = mapBackground(scale*dpr)
    // A soft vignette only needs a small cached texture. Reuse the same
    // canvas compositing path as the radar when the first impact arrives.
    hurtShade=document.createElement('canvas')
    hurtShade.width=256
    hurtShade.height=Math.max(1,Math.round(hurtShade.width*H/W))
    const vignette=hurtShade.getContext('2d')
    vignette.scale(hurtShade.width/W,hurtShade.height/H)
    const fade=vignette.createRadialGradient(cx,cy,Math.min(W,H)*.26,cx,cy,Math.max(W,H)*.57)
    fade.addColorStop(0,'#e1281600')
    fade.addColorStop(1,'#e1281660')
    vignette.fillStyle=fade
    vignette.fillRect(0,0,W,H)
    ringShade = c.createRadialGradient(cx,cy,0,cx,cy,Math.min(W,H)*.58)
    ringShade.addColorStop(0,'rgba(1,12,20,0)')
    ringShade.addColorStop(.54,'rgba(1,12,20,0)')
    ringShade.addColorStop(.56,'rgba(1,12,20,.48)')
    ringShade.addColorStop(1,'rgba(1,12,20,.8)')
    frameShade=c.createLinearGradient(0,0,0,H)
    frameShade.addColorStop(0,'#04121c99')
    frameShade.addColorStop(.155,'#03101a00')
    frameShade.addColorStop(.805,'#03101a00')
    frameShade.addColorStop(1,'#030f1ab5')
  }
  // Cache grid and deck geometry between resizes. The arrow, lens cone and
  // active drones are drawn separately at their current interpolated positions.
  function mapBackground(density) {
    const tile = document.createElement('canvas')
    tile.width = tile.height = Math.ceil(radar*density)
    const g = tile.getContext('2d')
    const side = HALF*2, pixel = side/tile.width
    g.scale(1/pixel,1/pixel)
    g.translate(HALF,HALF)
    g.fillStyle = '#0c252b'
    g.fillRect(-HALF,-HALF,side,side)
    g.fillStyle = '#224459'
    for (let i=-3;i<=3;i++) {
      g.fillRect(i*7,-HALF,pixel,side)
      g.fillRect(-HALF,i*7,side,pixel)
    }
    g.strokeStyle = '#33576b'
    g.lineWidth = pixel
    for (const r of [10,20]) {
      g.beginPath()
      g.arc(0,0,r,0,tau)
      g.stroke()
    }
    for (const o of BOXES) {
      const x=o.x-o.w/2,z=o.z-o.d/2
      g.fillStyle = o.h>4 ? '#668da0' : '#446a7d'
      g.fillRect(x,z,o.w,o.d)
      g.fillStyle = o.h>4 ? '#a9c9d0' : '#759dac'
      g.fillRect(x,z,o.w,.46)
    }
    return tile
  }
  function map(m,info) {
    const r=radar,k=r/(HALF*2)
    c.save()
    c.translate(edge,edge)
    rect(-1,-1,r+2,r+2,'#e0ede122')
    c.globalAlpha=.76
    c.drawImage(chart,0,0,r,r)
    c.globalAlpha=1
    c.save()
    c.beginPath()
    c.rect(0,0,r,r)
    c.clip()
    c.translate(r*.5,r*.5)
    const px=m.p.x*k,pz=m.p.z*k
    c.save()
    c.translate(px,pz)
    c.rotate(m.yaw)
    const range=Math.atan(Math.tan(m.fov*pi/360)*W/H)
    c.beginPath()
    c.moveTo(0,0)
    c.arc(0,0,r*.48,-pi/2-range,-pi/2+range)
    c.closePath()
    c.fillStyle='#78edff36'
    c.fill()
    c.restore()
    for (const o of m.orbs) arc(o.x*k,o.z*k,1.8,0,tau,'#ffeb91',0)
    c.restore()
    for (const o of m.enemies) {
      const x=r*.5+o.x*k, y=r*.5+o.z*k
      arc(x,y,compact?4.1:5,0,tau,'#28131c',0)
      arc(x,y,compact?3:3.8,0,tau,o.charge>.8?gold:red,0)
      if (o.charge) arc(x,y,6,-pi/2,tau*o.charge-pi/2,gold,1.7)
    }
    c.save()
    c.translate(r*.5+px,r*.5+pz)
    c.rotate(m.yaw)
    path(navy,0,0,-10,7,7,0,4,-7,7)
    path(cyan,0,0,-8,5,5,0,2.6,-5,5)
    c.restore()
    for (const s of [0,1]) for (const t of [0,1]) {
      path('#dbede7ca',1.1,r*s+(s?-8:8),r*t,r*s,r*t,r*s,r*t+(t?-8:8))
    }
    if (!compact) {
      rect(0,r,r,22,'#02141991')
      txt(lightNames[info.light],4,r+12,11,muted,'left',500)
      if (info.story)txt('BH  /  07',r-5,r+13,11,gold,'right',600,true)
      else if (info.fps>0) txt(Math.round(info.fps)+' FPS',r-3,r+13,11,cyan,'right',600,true)
    }
    c.restore()
  }
  function status(m) {
    c.save()
    c.translate(cx,edge-3)
    const active=m.phase==='active'
    const accent=active && m.timer<=10 ? red : gold
    const span=tiny?90:compact?113:125
    const h=tiny?39:44
    rect(-span,0,span*2,h,'#0a1a2496')
    for(let i=0;i<3;i++)rect(-span+i*span*2/3,h-2,span*2/3-2,2,i<m.wave?accent:'#d8e2dc43')
    if (tiny) {
      txt('第'+m.wave+'波',-55,19,13,ivory,'center')
      txt(clock(m.timer),0,21,22,accent,'center',700,true)
      txt(active?m.enemies.length+' 台':'准备',55,19,13,ivory,'center')
    } else {
      const dx=compact?78:84
      txt('波次',-dx-13,21,12,muted,'center',500)
      txt(pad(m.wave),-dx+15,22,17,ivory,'center',600,true)
      txt(active?'剩余':'状态',dx-15,21,12,muted,'center',500)
      if (active) txt(pad(m.enemies.length),dx+14,22,17,ivory,'center',600,true)
      else txt(m.phase==='rest'?'补给':'准备',dx+15,21,13,cyan,'center')
      txt(clock(m.timer),0,23,25,accent,'center',600,true)
      for (const s of [-1,1]) rect(s*43,12,1,18,'#cedce954')
    }
    c.restore()
  }
  function score(m,info) {
    c.save()
    c.translate(W-edge,edge-3)
    c.shadowColor='#050b10';c.shadowBlur=6
    if (!tiny) txt('积分',-90,20,12,muted,'center',500)
    txt(String(m.score).padStart(4,'0'),0,22,tiny?21:25,ivory,'right',600,true)
    c.shadowBlur=0
    if (!tiny) for (let i=0;i<feed.length;i++) {
      const row=feed[i], age=m.time-row.time
      if (age>3.7) continue
      const width=compact?148:180
      c.save()
      c.globalAlpha=clamp((3.7-age)/.42)
      c.translate(info.reduced?0:12*clamp(1-age/.14),50+29*i)
      rect(-width,0,width,25,'#061c2ad4')
      rect(-width,0,3,25,row.critical?gold:cyan)
      txt(row.tool,9-width,12.5,13,muted)
      txt(row.critical?'✦':'×',46-width,13,15,row.critical?gold:ivory,'center')
      txt(row.target,59-width,12.5,13,ivory)
      txt('+'+row.points,-8,14,14,row.critical?gold:cyan,'right',700,true)
      c.restore()
    }
    c.restore()
  }
  function meter(x,y,width,height,ratio,tint,segments) {
    const dx=width/segments
    for(let i=0;i<segments;i++){
      rect(x+dx*i,y,dx-2,height,'#ffffff35')
      rect(x+dx*i,y,(dx-2)*clamp(ratio*segments-i),height,tint)
    }
  }
  function vitals(m) {
    c.save()
    const width=tiny?152:compact?184:196
    c.translate(edge-8,H-edge-53)
    c.shadowColor='#000b11';c.shadowBlur=6
    const col=m.hp<31 ? red : ivory, w=width-25
    path(col,0,16,13,22,13,22,19,28,19,28,25,22,25,22,31,16,31,16,25,10,25,10,19,16,19)
    txt(m.hp,35,23,tiny?23:27,col,'left',600,true)
    const x=width-61
    path(cyan,0,x,14,x+8,11,x+16,14,x+15,24,x+8,31,x+1,24)
    path('#15435c',0,x+8,14,x+13.5,16,x+12.6,23,x+8,27)
    txt(m.shield,x+22,23,tiny?18:21,cyan,'left',600,true)
    c.shadowBlur=0
    meter(12,39,w,3,m.shield/60,cyan,1)
    meter(12,46,w,6,m.hp/100,col,5)
    c.restore()
  }
  function device(m,info) {
    const ammo=m.ammo[m.slot],size=m.weapon.size,low=ammo/size<=.2
    const slim=tiny || W/H<1.72
    const width=slim?143:compact?159:172
    // Lift above the on-device screen on narrower and portrait displays.
    const lift=W/H<1.59 && H>510 ? Math.round(.185*H) : 0
    c.save()
    c.translate(W-edge-width+9,H-edge-68-lift+(info.reduced?0:m.swap*5))
    c.shadowColor='#000b11';c.shadowBlur=5
    const color=low?gold:ivory
    if(!slim){
      txt(m.weapon.name,19,20,17,ivory)
      txt(m.weapon.mode,18,40,11,muted)
    }
    txt(pad(ammo),width-46,29,32,color,'right',600,true)
    path(muted,1.3,width-42,39,width-36,17)
    txt(size,width-9,33,17,muted,'right',700,true)
    if(slim) txt(m.weapon.name,17,28,14,ivory)
    c.shadowBlur=0
    for(let j=0;j<3;j++){
      const active=j===m.slot,x=14+j*29
      rect(x,51,24,17,active?gold:'#142830a1')
      txt(j+1,x+12,61,12,active?navy:ivory,'center',600,true)
    }
    meter(103,58,width-113,4,m.changing?1-m.changing/m.weapon.cycle:ammo/size,m.changing?cyan:color,1)
    if(!tiny && m.time-changeAt<1.15){
      c.globalAlpha=clamp((1.15-(m.time-changeAt))/.25)
      for(let i=0;i<3;i++){
        const x=width-67*(3-i)
        rect(x,-29,66,24,ink)
        txt(tools[i].name,x+5,-17,12,i===m.slot?gold:muted)
        txt(pad(m.ammo[i]),x+60,-16,14,i===m.slot?gold:ivory,'right',700,true)
      }
    }
    c.restore()
  }
  function lens(m) {
    if(m.slot!==1 || m.ads<.02)return
    c.save()
    c.globalAlpha=clamp(m.ads)
    rect(0,0,W,H,ringShade)
    const r=Math.min(W,H)*.318
    c.translate(cx,cy)
    arc(0,0,r,0,tau,'#081a28aa',5)
    arc(0,0,r,0,tau,'#c8f6fecc',1.2)
    for(let i=0;i<4;i++){
      arc(0,0,r+6,-.34,.34,cyan,2.5)
      for(let j=-6;j<=6;j++){
        c.save()
        c.rotate(j*.05)
        rect(r+9,0,j===0?11:5,1.25,ivory)
        c.restore()
      }
      path('#0b26369f',2.8,r-2,0,r*.64,0)
      path(ivory,1,r-2,0,r*.64,0)
      c.rotate(pi/2)
    }
    c.restore()
  }
  function damage(m,info) {
    if (m.hurt>.01 && !info.reduced) {
      c.save()
      c.globalAlpha=m.hurt
      c.drawImage(hurtShade,0,0,W,H)
      c.restore()
    }
    for(const mark of impacts){
      const age=m.time-mark.time
      if(age>=.87)continue
      c.save()
      c.translate(cx,cy)
      c.rotate(mark.angle-m.yaw)
      c.globalAlpha=clamp((.87-age)/.48)
      const r=Math.min(122,Math.min(W,H)*.194)
      arc(0,0,r,-pi*.592,-pi*.408,'#4e1a17bb',8)
      arc(0,0,r,-pi*.59,-pi*.41,red,5)
      path(red,0,-6,-r-6,0,-r-15,6,-r-6)
      c.restore()
    }
  }
  function banner(str,x,y,col,width) {
    path(ink,0,x-width/2+6,y-14,x+width/2,y-14,x+width/2-6,y+14,x-width/2,y+14)
    txt(str,x,y,14,col,'center')
  }
  function crosshair(m,info) {
    c.save()
    c.translate(cx,cy)
    const gap=5+(H/2)*Math.tan(m.spread)/Math.tan(m.fov*pi/360)
    const length=8-m.ads*3
    c.globalAlpha=1-.56*m.sprint
    for(let i=0;i<4;i++){
      rect(gap-1,-1.8,length+2,3.6,'#091e2cc7')
      rect(gap,-.88,length,1.76,ivory)
      c.rotate(pi/2)
    }
    arc(0,0,2.34,0,tau,navy,0)
    arc(0,0,1.32,0,tau,cyan,0)
    c.globalAlpha=1
    if(feedback){
      const age=m.time-feedback.time, tint=feedback.critical?gold:ivory
      if(age<.23){
        c.save()
        const r=7+(info.reduced?0:4*clamp(1-age/.11))
        c.globalAlpha=clamp((.23-age)/.1)
        c.rotate(pi/4)
        for(let j=0;j<4;j++){
          rect(r-1,-2.3,13,4.6,'#031523b8')
          rect(r,-1.24,11,2.48,tint)
          c.rotate(pi/2)
        }
        c.restore()
      }
      if(age<.64){
        c.save()
        c.globalAlpha=clamp((.64-age)/.23)
        const label=feedback.critical?'核心暴击':feedback.kill?'击破':'命中'
        banner(label+'  +'+feedback.points,0,-47,tint,feedback.critical?136:103)
        c.restore()
      }
    }
    if(m.changing>0){
      const progress=1-m.changing/m.weapon.cycle
      arc(0,0,25,0,tau,'#071f2db0',5)
      arc(0,0,25,-pi/2,-pi/2+tau*progress,cyan,3)
      banner('换能中  '+Math.ceil(100*progress)+'%',0,54,cyan,117)
    }else if(!m.ammo[m.slot]){
      banner('R  换能',0,48,gold,88)
    }else if(m.time-noticeAt<.53){
      banner('换能完成',0,48,cyan,96)
    }
    c.restore()
  }
  function countdown(m,info) {
    c.save()
    c.translate(cx,cy)
    const prep=m.phase==='ready'
    const shift=tiny||compact ? 82 : 116
    const number=Math.ceil(m.timer)
    c.shadowColor='#071f2eb0'
    c.shadowBlur=8
    txt(number,0,-shift+17,compact?50:68,ivory,'center',500,true)
    c.shadowBlur=0
    const caption=prep?'第 '+m.wave+' 波即将开始':'补给完成  ·  第 '+m.wave+' 波'
    const top=-shift-(compact?28:40)
    rect(-81,top-13,162,26,'#0a2029ad')
    txt(caption,0,top,14,ivory,'center',500)
    if(info.story){
      const titles=['BH-0007   /   潮汐回声','海上站日志   /   第一页','海上站日志   /   第二页']
      const lines=['无人机失控了。守住海上站，找回三页日志。','离岸三百里，我却听见了闭馆铃。','捡到借书卡的人，请替我写下结尾。']
      const size=Math.min(18,(W-40)/22)
      if(!info.reduced)c.globalAlpha=clamp(Math.min((prep?3:4)-m.timer,m.timer)*5)
      const w=Math.min(W-12,454)
      const gradient=c.createLinearGradient(-w*.5,0,w*.5,0)
      for(const [pos,color] of [[0,'#04182200'],[.12,'#041822c7'],[.88,'#041822c7'],[1,'#04182200']])gradient.addColorStop(pos,color)
      rect(-w*.5,-28,w,72,gradient)
      txt(titles[m.wave-1],0,-8,13,'#f1cf90','center',500)
      txt(lines[m.wave-1],0,18,size,ivory,'center',500)
    }
    c.restore()
  }
  function stats(m,info) {
    const short=H<640
    const width=Math.min(short?Math.max(W-328,Math.min(342,W-20)):W-32,538), h=short?113:211
    c.save()
    c.translate((W-width)*.5, short ? Math.max(edge+52,cy-h-59) : Math.max(edge+53,cy-h-70))
    rect(0,0,width,h,'#041b2bf5')
    if (!short) {
      rect(0,0,4,42,gold)
      txt('本局战绩',16,21,18)
      txt('最高分  '+Math.max(0,info.best||0),width-15,21,14,gold,'right')
      rect(15,42,width-30,1,'#93cbd261')
    }
    const columns=[.04,.39,.56,.74,.945]
    const row=(y,values,color,size)=>{
      values.forEach((v,i)=>txt(v,columns[i]*width,y,size,color,i?'right':'left'))
    }
    row(short?13:62,['装置','发射','命中率','核心','击破'],muted,13)
    const rate=(s,h)=>s?Math.round(100*h/s)+'%':'—'
    summary.forEach((d,i)=>{
      row(short?33+i*20:89+i*26,[tools[i].name,d.shots,rate(d.shots,d.hits),d.crits,d.kills],i===m.slot?gold:ivory,15)
    })
    rect(15,short?85:163,width-30,1,'#93cbd261')
    row(short?99:186,['合计',m.shots,rate(m.shots,m.hits),m.crits,m.kills],cyan,16)
    c.restore()
  }
  function draw(m,info) {
    if (!chart) resize(canvas.clientWidth||canvas.width,canvas.clientHeight||canvas.height)
    c.clearRect(0,0,W,H)
    rect(0,0,W,H,frameShade)
    const active=m.phase==='active'
    if (active) {
      lens(m)
      damage(m,info)
    }
    map(m,info)
    status(m)
    score(m,info)
    vitals(m)
    device(m,info)
    if (active) crosshair(m,info)
    else if (!info.showScore && (m.phase==='ready'||m.phase==='rest')) countdown(m,info)
    if (info.showScore) stats(m,info)
  }
  return {resize,draw,event,reset}
}

