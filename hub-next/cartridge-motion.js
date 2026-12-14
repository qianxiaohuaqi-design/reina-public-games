// Original DECK timings. The card travels on the slot axis and leans forward
// only once there is room above the bezel for the bottom edge to pivot.
const EJECT = .38, INSERT = .54, HEIGHT = 1.61;
const clamp = x => Math.min(1,Math.max(0,x));
const smooth = t => t*t*(3-2*t);

export class CartridgeMotion {
  constructor(id) {
    this.physical = this.target = id;
    this.phase = 'idle';
    this.time = 0;
  }

  get moving() { return this.phase !== 'idle'; }

  height() {
    if (!this.moving) return 0;
    if (this.phase === 'eject') return HEIGHT * (1 - (1-this.time/EJECT)**3);
    // Tip the contacts into the guides, then drive home. Match vertical
    // speed at the join so the card never hangs halfway into the machine.
    const u = this.time/INSERT;
    if (u < .48) {
      const t = u/.48;
      return HEIGHT * (1 - .45*t*t*(2-t));
    }
    const t = (u-.48)/.52;
    return HEIGHT * .55 * (1-t) * (1 + (5/44)*t + .4*t*(1-t));
  }

  get lean() { return smooth(clamp((this.height()-.75)/(HEIGHT-.75))); }
  get align() { return this.phase==='insert' ? smooth(clamp(this.time/.22)) : 0; }
  get pitch() { return -this.lean*(.24 + .09*this.align); }
  get yaw() { return this.lean*(-.16 + .36*this.align); }
  get depth() { return this.lean*(.25 + .06*this.align); }

  select(id) {
    this.target = id;
    // The menu and launch button follow the latest choice immediately.
    // Retargeting never restarts a moving card or replays the release.
    if (this.phase==='insert' && id) this.physical=id;
    if (this.moving || this.physical===id) return;
    this.time = 0;
    this.phase = this.physical ? 'eject' : 'insert';
    this.physical ??= id;
  }

  advance(dt, reduced = false) {
    if (!this.moving) return;
    const previous = this.time;
    this.time += dt;
    if (!reduced && this.phase==='eject') {
      if (this.time < EJECT) return;
      this.time -= EJECT;
      this.physical = this.target;
      this.phase = this.target ? 'insert' : 'idle';
    }
    if (!reduced && this.phase==='insert' && !this.target && this.time>=INSERT) {
      // B was pressed on the downstroke. The catch releases as soon as
      // the card reaches the spring, without falsely signalling a lock.
      this.phase = 'eject';
      this.time -= INSERT;
      return 'release';
    }
    if (reduced || this.time >= INSERT) {
      this.physical = this.target;
      this.phase = 'idle';
    } else if (this.phase==='insert' && this.target &&
               previous < INSERT-.125 && this.time >= INSERT-.125) {
      return 'slide';
    }
  }
}

// Exact underdamped spring for the original vertical recoil and shoulder
// roll. Independent of frame rate, including the last frames after locking.
class Spring {
  constructor(stiffness, friction) {
    this.decay = friction/2;
    this.omega = Math.sqrt(stiffness-this.decay**2);
    this.reset();
  }

  reset() { this.x = this.v = 0; }

  step(dt) {
    const {decay,omega,x,v} = this;
    const c = Math.cos(omega*dt), s = Math.sin(omega*dt)/omega;
    const attenuation = Math.exp(-decay*dt);
    this.x = attenuation*(x*c + (v+decay*x)*s);
    this.v = attenuation*(v*c - (decay*v+(decay**2+omega**2)*x)*s);
    if (Math.abs(this.x)+Math.abs(this.v)/omega < .00012) this.reset();
  }
}

export class DeckFeedback {
  constructor() {
    this.bounce = new Spring(210,17);
    this.roll = new Spring(180,15);
    this.rattle = new Spring(2600,35);
  }

  release(direction) {
    this.bounce.v = 1.12;
    this.roll.v = direction ? -.42*direction : .18;
    this.rattle.v = -.62;
  }

  lock() {
    this.bounce.v = -1.68;
    this.roll.v = -.23;
    this.rattle.v = .94;
  }

  get lift() { return this.bounce.x+this.rattle.x; }
  get moving() {
    return !!(this.bounce.x || this.bounce.v || this.roll.x || this.roll.v ||
              this.rattle.x || this.rattle.v);
  }

  advance(dt, reduced) {
    if (reduced) {
      this.bounce.reset();
      this.roll.reset();
      this.rattle.reset();
    } else if (this.moving) {
      this.bounce.step(dt);
      this.roll.step(dt);
      this.rattle.step(dt);
    }
  }
}
