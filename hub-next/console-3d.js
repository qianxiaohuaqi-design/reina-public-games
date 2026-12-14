import { CartridgeMotion, DeckFeedback } from "./cartridge-motion.js?v=deck14a";
import { GAMES } from "./screen-os.js?v=deck14a";
import { buildDeck, SHELL_ORDER } from "./deck-model.js?v=deck14a";
export { SHELL_ORDER };

const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));

export class FlagshipConsole3D {
  constructor(canvas,oled,callbacks){
    const T=window.THREE;
    this.canvas=canvas;
    this.oled=oled;
    this.callbacks=callbacks;
    this.insertedGameId=callbacks.initialGameId;
    this.shellFinish=SHELL_ORDER[0];
    this.asleep=false;
    this.reduced=matchMedia('(prefers-reduced-motion: reduce)');
    this.yaw=this.pitch=this.targetYaw=this.targetPitch=0;
    this.pulse=this.shake=0;
    this.drawer=this.focus=this.focusTarget=0;
    this.feedback=new DeckFeedback();
    this.slot=new CartridgeMotion(this.insertedGameId);
    this.brightness=1;
    this.request=0;
    this.ray=new T.Raycaster();
    this.camera=new T.PerspectiveCamera(25,1,.5,65);
    this.camera.position.set(0,3.78,23);
    this.baseDistance=this.camera.position.length();
    this.camera.lookAt(0,0,0);
    this.scene=new T.Scene();
    this.renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});
    this.renderer.outputEncoding=T.sRGBEncoding;
    this.renderer.setClearColor(0,0);
    this.texture=new T.CanvasTexture(oled.canvas);
    this.texture.encoding=T.sRGBEncoding;
    this.texture.generateMipmaps=false;
    this.texture.minFilter=T.LinearFilter;
    this.texture.anisotropy=Math.min(4,this.renderer.capabilities.getMaxAnisotropy());
    this.pedestal=new T.Group();
    this.scene.add(this.pedestal);
    this.model=buildDeck(T,this.pedestal,this.texture,0xd4f542,this.renderer.capabilities.isWebGL2);
    this.color=new T.Color();
    this.updateColor();
    this.bind();
    this.observer=new ResizeObserver(()=>this.resize());
    this.observer.observe(canvas);
    this.resize();
    oled.onDirty=()=>this.invalidate();
    this.tick(performance.now());
  }

  resize(){
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    if(!w||!h||this.lost)return;
    const aspect=w/h;
    const portrait=aspect<=1;
    const fraction=portrait ? .934 : w<=830 ? .766 : w<=1100 ? .72 : .686;
    const floorClearance=portrait ? (h<760 ? 11.9 : 9.35) : (h<=550 ? 9.82 : h<=800 ? 9.42 : 9.1);
    const span=Math.max(floorClearance,10.8/(aspect*fraction));
    this.camera.fov=Math.atan(span*.5/this.baseDistance)*360/Math.PI;
    const lift=portrait ? (h<=720 ? .052 : .03) : .04;
    this.camera.setViewOffset(w,h,0,h*lift,w,h);
    this.camera.updateProjectionMatrix();
    // Hard cap on the number of pixels sampled even for 4K or high-DPI monitors.
    const ratio=Math.min(Math.max(devicePixelRatio,1.18),2,Math.sqrt(3000000/(w*h)));
    this.renderer.setSize(Math.round(w*ratio),Math.round(h*ratio),false);
    this.invalidate();
  }

  invalidate(){
    if(!this.request && !document.hidden && !this.lost)
      this.request=requestAnimationFrame(t=>{this.request=0;this.tick(t)});
  }

  updateColor(){
    this.color.set(this.asleep?'#484f5b':GAMES.find(g=>g.id===this.insertedGameId)?.accent||'#667383').convertSRGBToLinear();
    this.invalidate();
  }

  applyShellFinish(id){
    const cfg=this.model.apply(id);
    if(cfg){
      this.shellFinish=id;
      this.invalidate();
    }
    return cfg;
  }
  pulseRailLeds(){this.pulse=1;this.invalidate()}
  triggerShakeError(){this.shake=1;this.invalidate()}
  setDrawerFocus(open){this.focusTarget=Number(open);this.invalidate()}
  resetOrbit(){this.targetYaw=this.targetPitch=0;this.invalidate()}
  nudgeStickVisual(side){this.pressButtonVisual(side==='left'?'stick_l':'stick_r')}
  pressButtonVisual(name){
    const btn=this.model.push.get(name?.startsWith('dpad')?'dpad':name);
    if(btn){btn.time=.195;btn.name=name;this.invalidate()}
  }
  setSleepState(flag){
    this.asleep=flag;
    if(flag){
      this.pulse=0;
      if(this.slot.moving)this.oled.powerAnim=0;
    }
    this.oled.setSleep(flag);
    this.updateColor();
  }
  insertCartridge(id,direction=0){
    if(!GAMES.some(g=>g.id===id))return;
    if(this.asleep)this.setSleepState(false);
    if(this.insertedGameId===id)return this.pulseRailLeds();
    this.changeCard(id,direction);
  }
  ejectCurrentCartridge(){
    if(this.insertedGameId)this.changeCard(null);
  }
  releaseCard(direction=0){
    this.feedback.release(direction);
    if(!this.asleep)this.callbacks.onCartridgeEjectStart();
  }
  changeCard(id,direction=0){
    if(!this.slot.moving){
      if(this.slot.physical)this.releaseCard(direction);
      this.last=performance.now();
    }
    this.slot.select(id);
    this.insertedGameId=id;
    if(id)this.oled.triggerLoaded(id,true);
    else this.oled.triggerEjected();
    this.invalidate();
  }

  poseCard(dt,instant){
    const {slot,model}=this;
    const wasMoving=slot.moving;
    const cue=slot.advance(dt,instant);
    if(cue==='slide' && !this.asleep)this.callbacks.onCartridgeSlide();
    if(cue==='release')this.releaseCard();
    const {physical}=slot;
    const {cart}=model;
    if(physical!==this.stickerId){
      this.stickerId=physical;
      if(physical){
        const game=GAMES.find(g=>g.id===physical);
        const cover=this.oled.imageCache.get(game.slides[0]);
        model.setLabel(game,cover);
        if(cover && !cover.complete)cover.addEventListener("load",()=>{
          if(this.stickerId===physical){
            model.setLabel(game,cover);
            this.invalidate();
          }
        },{once:true});
      }
    }
    cart.visible=Boolean(physical);
    cart.position.y=1.65+slot.height();
    cart.position.z=-.045+slot.depth;
    cart.rotation.set(slot.pitch,slot.yaw,0);
    if(wasMoving && !slot.moving){
      this.updateColor();
      if(physical){
        if(!instant)this.feedback.lock();
        if(!instant && !this.asleep){
          this.pulse=1;
          this.oled.bootProgress=0;
        }
        if(!this.asleep)this.callbacks.onCartridgeInserted(physical);
      }else this.callbacks.onCartridgeEjected();
    }
  }
  pick(e){
    const rect=this.canvas.getBoundingClientRect();
    this.ray.setFromCamera({x:2*(e.clientX-rect.left)/rect.width-1,y:1-2*(e.clientY-rect.top)/rect.height},this.camera);
    const intersections=this.ray.intersectObjects(this.model.hits,true);
    for(const {object} of intersections){
      let obj=object;
      while(obj && !obj.userData.action)obj=obj.parent;
      if(obj===this.model.cart && this.slot.moving)continue;
      if(obj?.visible)return obj.userData.action;
    }
    return null;
  }

  bind(){
    const {canvas,callbacks}=this;
    const hide=()=>{canvas.style.cursor='';callbacks.onHoverChange('')};
    const finish=()=>{this.drag=null;hide()};
    canvas.addEventListener('pointerdown',e=>{
      if(!e.isPrimary || e.button!==0)return;
      canvas.setPointerCapture(e.pointerId);
      this.drag={x:e.clientX,y:e.clientY,yaw:this.targetYaw,pitch:this.targetPitch,id:e.pointerId};
      hide();
    });
    canvas.addEventListener('pointermove',e=>{
      const drag=this.drag;
      if(drag){
        if(e.pointerId!==drag.id)return;
        const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
        if(!drag.moved && dx*dx+dy*dy<36)return;
        drag.moved=true;canvas.style.cursor='grabbing';
        this.targetYaw=clamp(drag.yaw+dx/canvas.clientWidth*2.82,-.82,.82);
        this.targetPitch=clamp(drag.pitch+dy/canvas.clientHeight*1.52,-.34,.36);
        this.invalidate();
      }else if(e.pointerType==='mouse'){
        const meta=this.pick(e);
        if(!meta){hide();return}
        canvas.style.cursor='pointer';
        callbacks.onHoverChange(meta.type==='screen'?'':meta.label,clamp(e.clientX,76,canvas.clientWidth-76),e.clientY);
      }
    });
    canvas.addEventListener('pointerup',e=>{
      if(e.pointerId!==this.drag?.id)return;
      const {moved,x,y}=this.drag;
      finish();
      if(moved||Math.hypot(e.clientX-x,e.clientY-y)>6)return;
      const meta=this.pick(e);
      if(meta){
        const visual=meta.type==='dpad' ? 'dpad_'+meta.dir :
          {power:'btn_pwr',volume:'btn_vol',shoulder_l:'btn_l',shoulder_r:'btn_r',screen:'btn_a'}[meta.type]||meta.type;
        this.pressButtonVisual(visual);
        callbacks.onHardwareAction(meta);
      }
    });
    canvas.addEventListener('pointerleave',hide);
    canvas.addEventListener('pointercancel',finish);
    canvas.addEventListener('lostpointercapture',finish);
    canvas.addEventListener('webglcontextlost',()=>{
      this.lost=true;
      this.observer.disconnect();
      this.oled.onDirty=null;
      cancelAnimationFrame(this.request);
    });
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){
        cancelAnimationFrame(this.request);this.request=0;finish();
      }else {
        this.last=performance.now();
        this.invalidate();
      }
    });
  }

  tick(t){
    if(this.lost || document.hidden)return;
    const elapsed=(t-(this.last??t-16))/1000;
    const dt=clamp(elapsed,.001,.05);
    this.last=t;
    const instant=this.reduced.matches;
    const {deck,push,emission,railLeds}=this.model;
    let animate=false;
    for(const btn of push.values()){
      if(!btn.time)continue;
      btn.time=instant?0:Math.max(0,btn.time-dt);
      const pressure=Math.sin(Math.PI*btn.time/.195);
      btn.g.position[btn.axis]=btn.rest-btn.amount*pressure;
      if(btn.name?.startsWith('dpad')){
        btn.g.rotation.x=(btn.name==='dpad_up' ? -1 : btn.name==='dpad_down' ? 1 : 0)*.09*pressure;
        btn.g.rotation.y=(btn.name==='dpad_left' ? -1 : btn.name==='dpad_right' ? 1 : 0)*.09*pressure;
      }
      if(btn.time>0)animate=true;
    }
    const approach=(value,end,speed=15)=>{
      if(instant||Math.abs(end-value)<.0005)return end;
      animate=true;
      return value+(end-value)*(1-Math.exp(-dt*speed));
    };
    this.yaw=approach(this.yaw,this.targetYaw);
    this.pitch=approach(this.pitch,this.targetPitch);
    this.shake=approach(this.shake,0);
    this.drawer=approach(this.drawer,this.focusTarget,10);
    this.focus=approach(this.focus,this.drawer,12);
    const lookY=.80*this.focus;
    this.camera.position.set(0,3.78+lookY+.72*this.focus,23+1.95*this.focus);
    this.camera.lookAt(0,lookY,0);
    this.pulse=instant ? 0 : Math.max(0,this.pulse-dt*2.2);
    this.feedback.advance(dt,instant);
    this.poseCard(dt,instant);
    if(this.slot.moving||this.feedback.moving||this.pulse>0)animate=true;
    // The hardware rocks inside its stationary dock. Keep user orbit separate.
    this.pedestal.rotation.y=-.106+this.yaw;
    const rx=-.046+this.pitch;
    deck.rotation.set(rx,0,.008+this.feedback.roll.x);
    deck.position.set(Math.sin(t*.053)*this.shake*.1,2.21*(Math.cos(rx)-1)+this.feedback.lift,.11+2.21*Math.sin(rx));
    emission.color.copy(this.color).multiplyScalar(1+this.pulse**3);
    railLeds.forEach((led,i)=>{
      const progress=clamp((1-this.pulse)*2.8-i*.50,0,1);
      const wave=this.pulse>0 ? Math.sin(Math.PI*progress)**2 : 0;
      led.color.copy(this.color).multiplyScalar((i===0 ? 1 : .006)+2.5*wave);
    });
    // Fade the old frame on the panel itself. Keep it resident until the new
    // label is seated so dimming never requires a canvas upload per frame.
    this.brightness=approach(this.brightness,this.slot.moving ? .64 : 1,17);
    this.model.panel.material.color.setScalar(this.brightness**2.2);
    if((!this.slot.moving || this.asleep) && (this.oled.dirty||this.oled.moving)){
      this.oled.render(dt,t/1000);
      this.texture.needsUpdate=true;
    }
    this.renderer.render(this.scene,this.camera);
    if(animate||this.oled.moving)this.invalidate();
  }
}

