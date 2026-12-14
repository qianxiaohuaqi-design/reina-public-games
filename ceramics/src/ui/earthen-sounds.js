// Envelopes use the existing game's audio clock and output, including mute.
// Tone tuples are [delay, initial Hz, final Hz, amplitude, duration, waveform].
const cues = {
  tap:    [[0, 695, 466, .036, .073], [.015, 1046, 870, .016, .055]],
  clay:   [[0, 152, 76, .062, .19], [.04, 216, 114, .021, .09, 'triangle']],
  brush:  [[0, 307, 226, .018, .09, 'triangle']],
  glaze:  [[0, 465, 660, .046, .21], [.08, 784, 884, .028, .34]],
  kiln:   [[0, 131, 55, .104, .66, 'triangle'], [.085, 342, 156, .03, .24], [.25, 237, 92, .033, .43]],
  chime:  [[0, 784, 784, .043, .54], [.117, 1046, 1046, .039, .72]],
  reveal: [[0, 523, 523, .055, .93], [.116, 659, 659, .045, .84],
           [.218, 784, 784, .04, .9], [.38, 1046, 1046, .044, 1.21], [.38, 2096, 2096, .008, .67]]
};

export function createPotteryPlayer(outputBus) {
  const next = new Map();
  return function play(name) {
    const bus = outputBus();
    if (!bus?.output || bus.ctx?.state !== 'running' || !Object.hasOwn(cues,name)) return false;
    const {ctx,output} = bus;
    const now = ctx.currentTime;
    if (now < next.get(name)) return false;
    next.set(name, now + (name === 'clay' ? .31 : name === 'brush' ? .17 : .065));
    for (const [delay, start, finish, level, duration, type] of cues[name]) {
      const source=ctx.createOscillator(), envelope=ctx.createGain();
      const t=now+delay;
      source.type=type || 'sine';
      source.frequency.setValueAtTime(start,t);
      source.frequency.exponentialRampToValueAtTime(finish,t+duration);
      envelope.gain.setValueAtTime(0,t);
      envelope.gain.linearRampToValueAtTime(level,t+.008);
      envelope.gain.exponentialRampToValueAtTime(.00001,t+duration);
      source.connect(envelope);
      envelope.connect(output);
      source.start(t);
      source.stop(t+duration+.01);
    }
    return true;
  };
}

export function installPotterySounds(outputBus) {
  const play=createPotteryPlayer(outputBus);
  window.addEventListener('pottery:sound', event=>play(event.detail));
  window.addEventListener('cottage:time', ()=>play('chime'));
  document.addEventListener('click', event=>{
    if (!event.isTrusted || !event.target.closest('button:not([disabled])')) return;
    if (!event.target.closest('[data-gbase],#porchSound,#soundBtn,#setSoundBtn,#porchTime,#exTimeBtn')) play('tap');
  });
}
