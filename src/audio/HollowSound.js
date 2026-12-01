// All cues are synthesized locally and pass through the game's master limiter.
const pitches = {
  church: [196, 491, 807],
  rail: [220, 277, 330],
  wharf: [62, 93],
  mine: [347, 331],
  hospital: [911, 893],
  garage: [100, 150],
  fuel: [101, 203],
  factory: [110, 457, 733],
  static: [1170, 1530],
  scare: [127, 1967, 1051],
  tunnel: [215, 430],
  step: [85, 73],
  crow: [734, 498],
  drip: [1240, 2080],
  creak: [285, 391],
  bats: [2150, 3100, 3950, 2680],
  cave: [44, 66],
  bell: [196, 392],
  gibbet: [162, 238, 412],
  whistle: [311, 466, 622],
  howl: [295, 442],
  whisper: [940, 1480, 2120],
};

export class HollowSound {
  constructor(engine, settings) {
    this.engine = engine;
    this.offSilence = engine?.onSilence?.(() => this.quiet());
    this.settings = settings;
    this.nodes = [];
    this.phase = 0;
    this.due = 6;
    this.batDue = 9;
    this.caveDue = 3.5;
    this.bellDue = 36;
    this.howlDue = 26;
    this.insideCave = false;
  }

  open() {
    const e = this.engine;
    if (this.bus || !e._canPlay()) return;
    const c = e.ctx;
    const gain = (value, dest) => {
      const n = c.createGain();
      n.gain.value = value;
      n.connect(dest);
      this.nodes.push(n);
      return n;
    };
    this.bus = gain(0, e._g.envBus);
    this.wind = gain(0, this.bus);
    this.pad = gain(0, this.bus);
    this.pan = c.createStereoPanner();
    this.pan.connect(this.bus);
    this.nodes.push(this.pan);
    this.windFilter = c.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 370;
    this.windFilter.Q.value = .55;
    this.windFilter.connect(this.wind);
    this.nodes.push(this.windFilter);
    const noise = c.createBufferSource();
    noise.buffer = e._g.noiseBuffer;
    noise.loop = true;
    noise.connect(this.windFilter);
    noise.start();
    this.nodes.push(noise);
    for (const freq of [48.9, 49.37, 73.4, 116.3]) {
      const osc = c.createOscillator();
      osc.frequency.value = freq;
      osc.connect(this.pad);
      osc.start();
      this.nodes.push(osc);
    }
  }

  quiet() {
    if (this.bus) this.bus.gain.setTargetAtTime(0, this.engine.ctx.currentTime, .065);
  }

  update(dt, nearest, distance, state) {
    this.open();
    if (!this.bus) return;
    const now = this.engine.ctx.currentTime;
    this.phase += dt;
    this.due -= dt;
    this.engine._bed(this.bus.gain, 1, .22, now);
    const breath = .55 + .45 * Math.sin(this.phase * .07);
    // Inside the cave, outer storm wind drops to a deep hollow subterranean draft.
    const windGain = this.insideCave ? (.028 + .022 * breath) : (.065 + .095 * breath);
    this.wind.gain.setTargetAtTime(windGain * this.settings.ambience, now, .8);
    this.windFilter.frequency.setTargetAtTime(this.insideCave ? 135 : (350 + 110 * breath), now, .8);
    this.pad.gain.setTargetAtTime((.009 + .011 * breath) * this.settings.music, now, 1.3);

    if (this.due <= 0) {
      this.due = 7 + Math.random() * 13;
      const nearby = distance < 165;
      const pan = nearby
        ? ((nearest.x - state.position.x) * state.right.x + (nearest.z - state.position.z) * state.right.z) / Math.max(1, distance)
        : Math.sin(this.phase);
      let cue;
      if (this.insideCave) {
        cue = Math.random() < .55 ? 'drip' : Math.random() < .5 ? 'creak' : 'step';
      } else if (nearby) {
        if (nearest.id === 'rail' && Math.random() < .42) cue = 'whistle';
        else cue = Math.random() < .68 ? nearest.id : (nearest.id === 'mine' || nearest.id === 'hospital' ? 'drip' : 'gibbet');
      } else {
        const roll = Math.random();
        cue = roll < .42 ? 'crow' : roll < .75 ? 'step' : 'gibbet';
      }
      this.play(cue, nearby ? 1 / (1 + distance / 50) : .26, pan);
    }

    this.batDue -= dt;
    if (this.batDue <= 0) {
      this.batDue = this.insideCave ? (5 + Math.random() * 7) : (10 + Math.random() * 16);
      this.play('bats', this.insideCave ? .32 : .21, Math.random() * 2 - 1);
    }

    this.bellDue -= dt;
    if (this.bellDue <= 0) {
      this.bellDue = 68 + Math.random() * 82;
      if (!this.insideCave) this.play('bell', .19, Math.sin(this.phase) * .75);
    }

    this.howlDue -= dt;
    if (this.howlDue <= 0) {
      this.howlDue = 34 + Math.random() * 45;
      if (!this.insideCave) this.play('howl', .22, (Math.random() - .5) * 1.6);
    }

    this.caveDue -= dt;
    if (this.insideCave && this.caveDue <= 0) {
      this.caveDue = 2.8 + Math.random() * 4.5;
      const r = Math.random();
      this.play(r < .52 ? 'drip' : r < .84 ? 'creak' : 'cave', .34, (Math.random() - .5) * 1.5);
    }
  }

  play(key, gain = 1, pan = 0, delay = 0) {
    this.open();
    const e = this.engine;
    if (!this.bus || !e._canPlay()) return;
    const loud = gain * (key === 'scare' ? this.settings.scares : this.settings.effects);
    if (loud <= 0) return;
    const target = this.pan, now = e.ctx.currentTime;
    target.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), now, .06);
    const list = pitches[key] || pitches.step;
    const sudden = key === 'scare' || key === 'factory';
    const bat = key === 'bats';
    const bell = key === 'bell';
    const whistle = key === 'whistle';
    const howl = key === 'howl';
    const gibbet = key === 'gibbet';

    for (let i = 0; i < list.length; i += 1) {
      const freq = list[i] * (.992 + .016 * Math.random());
      const freqEnd = bat ? freq * .48
        : bell ? freq * .996
        : whistle ? freq * .94
        : howl ? freq * .62
        : gibbet ? freq * .84
        : key === 'crow' ? freq * .65
        : key === 'scare' ? freq * .52
        : key === 'drip' ? freq * 1.45
        : key === 'creak' ? freq * .74
        : freq * .988;
      e._tone({
        freq,
        freqEnd,
        type: ['rail', 'wharf', 'crow', 'bell', 'gibbet', 'whistle'].includes(key) ? 'triangle' : 'sine',
        dur: bat ? .16 : bell ? 4.8 : whistle ? 2.4 : howl ? 2.1 : gibbet ? .95 : sudden ? .52 : key === 'drip' ? .14 : key === 'static' ? .18 : 1.8,
        vol: (bat ? .062 : bell ? .05 : whistle ? .055 : howl ? .06 : gibbet ? .055 : .09) * loud / (i + 1),
        attack: bat ? .003 : bell ? .008 : whistle ? .14 : howl ? .35 : gibbet ? .06 : sudden ? .008 : key === 'church' ? .014 : .08,
        when: delay + (bat ? i * .045 : bell ? i * .018 : whistle ? i * .01 : howl ? i * .08 : key === 'static' ? i * .32 : i * .06),
        target,
      });
    }
    if (['static', 'scare', 'tunnel', 'step', 'bats', 'gibbet', 'cave'].includes(key)) {
      const layers = key === 'tunnel' ? 4 : bat ? 3 : 2;
      for (let i = 0; i < layers; i += 1) {
        e._noise({
          dur: key === 'step' ? .13 : bat ? .085 : key === 'cave' ? 1.1 : .36,
          filter: key === 'cave' ? 'lowpass' : 'bandpass',
          freq: key === 'step' ? 230 : bat ? 4400 : key === 'gibbet' ? 680 : key === 'cave' ? 95 : 1800,
          freqEnd: bat ? 2100 : key === 'cave' ? 42 : 340,
          vol: (bat ? .11 : key === 'cave' ? .18 : .19) * loud / (i + 1),
          when: delay + i * (bat ? .065 : .19),
          target,
        });
      }
    }
  }

  thunder(delay = 0, gain = 1, muffle = false) {
    this.open();
    const e = this.engine;
    if (!this.bus || !e._canPlay()) return;
    const loud = gain * this.settings.effects;
    if (loud <= 0) return;
    const target = this.pan;
    // Sharp initial lightning snap for close outdoor strikes.
    if (!muffle && gain > .45) {
      e._noise({ dur: .28, filter: 'highpass', freq: 1950, freqEnd: 580, q: .7, vol: .18 * loud, attack: .002, when: delay, target });
    }
    // Primary thunder clap + sub-bass boom.
    e._noise({ dur: muffle ? 2.1 : 3.2, filter: 'lowpass', freq: muffle ? 130 : 120, freqEnd: muffle ? 48 : 32, q: .65, vol: .58 * loud, attack: .018, when: delay + .01, target });
    e._tone({ freq: muffle ? 48 : 42, freqEnd: 19, dur: 2.7, type: 'sine', vol: .26 * loud, attack: .035, when: delay + .02, target });
    // Rolling valley after-claps / echoes bouncing off surrounding ridges.
    e._noise({ dur: 2.2, filter: 'lowpass', freq: muffle ? 90 : 140, freqEnd: 38, q: .55, vol: .28 * loud, attack: .12, when: delay + .62, target });
    e._noise({ dur: 2.0, filter: 'lowpass', freq: muffle ? 75 : 105, freqEnd: 32, q: .5, vol: .17 * loud, attack: .18, when: delay + 1.38, target });
  }

  dispose() {
    this.offSilence?.();
    for (const n of this.nodes) {
      n.stop?.();
      n.disconnect();
    }
    this.nodes = [];
  }
}
