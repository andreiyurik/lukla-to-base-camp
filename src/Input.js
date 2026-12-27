const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const DOWN = ['KeyS', 'ArrowDown'];
const DOUBLE_TAP = 280;

export class Input {
  constructor(game, ui, audio, canvas) {
    this.game = game;
    this.ui = ui;
    this.audio = audio;
    this.held = new Set();
    this.lastTap = { code: null, time: 0 };
    this.sprint = null;
    window.addEventListener('keydown', (event) => this.keyDown(event));
    window.addEventListener('keyup', (event) => this.keyUp(event));
    window.addEventListener('blur', () => this.releaseAll());
    window.addEventListener('pointerdown', () => audio.start(), true);
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      if (game.mode === 'prologue') game.prologue.next();
      else if (game.mode === 'cutscene') game.ending.skip();
      else if (game.mode === 'play' && event.pointerType === 'mouse') game.inventory.use(event.clientX < canvas.clientWidth * 0.42 ? -1 : event.clientX > canvas.clientWidth * 0.58 ? 1 : 0);
    });
    this.bindTouch();
  }

  bindTouch() {
    for (const button of document.querySelectorAll('[data-hold]')) {
      const code = button.dataset.hold;
      const press = (event) => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        this.press(code);
      };
      button.addEventListener('pointerdown', press);
      for (const name of ['pointerup', 'pointercancel']) button.addEventListener(name, () => this.release(code));
      button.addEventListener('contextmenu', (event) => event.preventDefault());
    }
  }

  releaseAll() {
    for (const code of [...this.held]) this.release(code);
  }

  sync() {
    const { controls } = this.game;
    const any = (codes) => codes.some((code) => this.held.has(code));
    controls.move = Number(any(RIGHT)) - Number(any(LEFT));
    controls.crouch = any(DOWN);
    controls.run = this.held.has('ShiftLeft') || this.held.has('ShiftRight') || (this.sprint !== null && this.held.has(this.sprint));
  }

  keyDown(event) {
    if (event.target.closest?.('input[type=text]')) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    this.audio.start();
    const playing = ['play', 'cutscene', 'prologue'].includes(this.game.mode);
    if (playing && ['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab'].includes(event.code)) event.preventDefault();
    if (event.repeat) return;
    if (this.game.mode === 'dialog' && /^(Digit[1-4]|Escape|KeyE)$/.test(event.code)) {
      this.ui.dialogKey(event.code);
      return;
    }
    this.press(event.code);
  }

  keyUp(event) {
    this.release(event.code);
  }

  press(code) {
    const { game, ui, audio } = this;
    this.held.add(code);
    if ([...LEFT, ...RIGHT].includes(code)) {
      const now = performance.now();
      if (this.lastTap.code === code && now - this.lastTap.time < DOUBLE_TAP) this.sprint = code;
      this.lastTap = { code, time: now };
    }
    this.sync();
    if (game.mode === 'prologue') {
      if (code === 'Escape') game.prologue.finish();
      else if (['Space', 'KeyE', 'Enter'].includes(code)) game.prologue.next();
      return;
    }
    if (code === 'KeyM') ui.showMuted(audio.toggleMute());
    if (code === 'Escape' && !game.phone.open) game.togglePause();
    if (game.mode === 'cutscene' && ['Space', 'KeyE', 'Enter'].includes(code)) game.ending.skip();
    if (game.mode !== 'play') return;
    const actions = {
      Space: () => game.breath.press(),
      Digit1: () => game.inventory.select('poles'),
      Digit2: () => game.inventory.select('axe'),
      Digit3: () => game.inventory.select('thermos'),
      Digit4: () => game.dexamethasone.inject(),
      KeyP: () => game.phone.toggle(),
      Escape: () => game.phone.toggle(),
      KeyF: () => game.inventory.use(),
      KeyE: () => game.interact(),
      KeyR: () => game.inventory.sip(),
      KeyG: () => game.jobs.drop(),
    };
    actions[code]?.();
  }

  release(code) {
    this.held.delete(code);
    if (this.sprint === code) this.sprint = null;
    this.sync();
    if (code === 'Space') this.game.breath.release();
  }
}
