import { SHOP_ITEMS, BALANCE, DIFFICULTIES, LEGENDS, PAGES } from './config.js';
import { shareCard } from './ShareCard.js';

const SAVE_KEY = 'lukla-to-base-camp-save';
const DEDICATION_KEY = 'lukla-to-base-camp-dedication';
const byId = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const number = (value) => Math.round(value).toLocaleString('ru-RU');
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

const DEATH_TEXT = {
  hypoxia: 'Воздуха не хватило. Ты сел отдохнуть на минуту и не встал.',
  gnomes: 'Их было слишком много, и ты перестал дышать, чтобы их слушать.',
  yeti: 'Он был огромный и белый. Утром на снегу нашли только твои следы.',
  avalanche: 'Склон ждал тысячу лет. Тебе не хватило трёх секунд.',
  yak: 'Як прошёл дальше. У него было расписание.',
  fall: 'Лёд не прощает спешки.',
};

const TUTORIAL = [
  { id: 'walk', when: (g) => g.time > 1 && g.stats.distance < 200, text: 'D или → — идти. Шагом кислород уходит медленно.', touch: 'Стрелки — идти. Шагом кислород уходит медленно.' },
  { id: 'breath', when: (g) => g.player.oxygenLevel < 78 && !g.stats.breaths, text: 'Удерживай Space, пока круг растёт. Отпусти, когда сжимается. Три раза подряд.', touch: 'Держи «Дыши», пока круг растёт. Отпусти, когда сжимается. Три раза подряд.' },
  { id: 'run', when: (g) => g.player.x > 1900, text: 'Shift + D — бег. Это быстро и дорого: кислород падает в пять раз быстрее.', touch: 'Держи «Бег» и стрелку. Это быстро и дорого: кислород падает в пять раз быстрее.' },
  { id: 'rest', when: (g) => g.player.x > 2700, text: 'S — присесть и отдышаться. За валуном или стеной отдых полезнее.', touch: '«Сесть» — отдышаться. За валуном или стеной отдых полезнее.' },
  { id: 'gnomes', when: (g) => g.monsters.list.some((m) => m.type === 'gnome' && m.state === 'windup'), text: 'Кольцо стало жёлтым — жми F, и гном исчезнет. Их много? Дыши (Space): уйдут все сразу.', touch: 'Кольцо стало жёлтым — жми «Удар», и гном исчезнет. Их много? «Дыши»: уйдут все сразу.' },
  { id: 'yeti', when: (g) => g.monsters.yetiActive, text: 'Йети: палки бесполезны. Ледоруб (2) или термос (3) собьют его, потом дыши. Укол (4) — на крайний случай.' },
  { id: 'gust', when: (g) => g.weather.gusting && !g.map.isSafe(g.player.x), text: 'Порыв ветра сносит назад. Присядь (S) или спрячься за камнем.' },
  { id: 'ladder', when: (g) => g.map.spans.some((s) => s.kind === 'ladder' && s.start - g.player.x > 0 && s.start - g.player.x < 260), text: 'Впереди трещина. По лестнице — только шагом.' },
];

export class UI {
  constructor(game, audio) {
    this.game = game;
    this.bannerTimer = 0;
    this.audio = audio;
    this.touch = window.matchMedia('(pointer: coarse)').matches;
    this.shown = new Set();
    this.hintQueue = [];
    this.hintTimer = 0;
    this.thoughtTimer = 0;
    this.cached = new Map();
    this.profile = this.buildProfile();
    this.listen();
    this.bind();
  }

  readSave() {
    try {
      const save = JSON.parse(localStorage.getItem(SAVE_KEY));
      return save && Number.isInteger(save.zoneIndex) && this.game.map.zones[save.zoneIndex] && save.stats ? save : null;
    } catch {
      return null;
    }
  }

  writeSave(snapshot) {
    try {
      if (snapshot) localStorage.setItem(SAVE_KEY, JSON.stringify(snapshot));
      else localStorage.removeItem(SAVE_KEY);
    } catch {
      this.saveUnavailable = true;
    }
  }

  buildProfile() {
    const { map } = this.game;
    const low = 2500;
    const high = 5450;
    const point = (x) => [(x / map.maxX) * 300, 40 - ((map.altitudeAt(x) - low) / (high - low)) * 34];
    const path = Array.from({ length: 101 }, (_, i) => point((i / 100) * map.maxX));
    byId('profile-line').setAttribute('points', path.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' '));
    byId('profile-area').setAttribute('points', `0,44 ${path.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')} 300,44`);
    byId('profile-stops').innerHTML = map.zones.map((zone) => {
      const [x, y] = point(zone.index === 7 ? map.stoneX : zone.start + 200);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.4"/>`;
    }).join('');
    return point;
  }

  listen() {
    const { events } = this.game;
    events.on('message', (text) => this.toast(text));
    events.on('thought', (text) => this.think(text));
    events.on('zone', (zone) => this.banner(zone));
    events.on('checkpoint', (snapshot) => this.writeSave(snapshot));
    events.on('dialog', (dialog) => this.renderDialog(dialog));
    events.on('pause', (paused) => {
      byId('pause').hidden = !paused;
      this.renderDiary();
    });
    events.on('start', () => this.showGame());
    events.on('ended', ({ kind }) => this.showEnding(kind));
  }

  bind() {
    byId('start').addEventListener('click', () => {
      byId('title').hidden = true;
      document.activeElement?.blur();
      this.dedicate(byId('dedication').value);
      this.game.prologue.begin(document.querySelector('[name=difficulty]:checked').value);
    });
    byId('resume-save').addEventListener('click', () => {
      this.dedicate(byId('dedication').value);
      this.game.start(this.readSave());
    });
    byId('continue').addEventListener('click', () => this.game.togglePause());
    byId('restart').addEventListener('click', () => this.game.start());
    byId('menu-button').addEventListener('click', () => this.game.togglePause());
    for (const name of ['music', 'sound']) this.bindVolume(name);
    byId('mute').addEventListener('click', () => this.showMuted(this.audio.toggleMute()));
    byId('phone-call').addEventListener('click', () => this.game.phone.call());
    byId('phone-close').addEventListener('click', () => this.game.phone.toggle());
    for (const slot of document.querySelectorAll('[data-item]')) {
      slot.addEventListener('click', () => {
        if (this.game.mode !== 'play') return;
        const { item } = slot.dataset;
        if (item === 'dexamethasone') this.game.dexamethasone.inject();
        else if (item === 'phone') this.game.phone.toggle();
        else this.game.inventory.select(item);
      });
    }
    byId('hud').addEventListener('click', (event) => event.target.closest('button')?.blur());
    byId('overlay').addEventListener('click', (event) => {
      const action = event.target.closest('[data-action]')?.dataset;
      if (action?.action === 'share') this.share(event.target.closest('button'));
      else if (action) this.overlayAction(action);
    });
    byId('dialog').addEventListener('click', (event) => {
      const choice = event.target.closest('[data-choice]')?.dataset.choice;
      if (choice !== undefined) this.choose(choice);
    });
  }

  bindVolume(name) {
    const input = byId(`volume-${name}`);
    const key = `lukla-to-base-camp-${name}`;
    let saved = null;
    try {
      saved = localStorage.getItem(key);
    } catch {
      this.saveUnavailable = true;
    }
    input.value = saved ?? 1;
    this.audio.setLevel(name, Number(input.value));
    input.addEventListener('input', () => {
      this.audio.setLevel(name, Number(input.value));
      try {
        localStorage.setItem(key, input.value);
      } catch {
        this.saveUnavailable = true;
      }
    });
  }

  readDedication() {
    try {
      return localStorage.getItem(DEDICATION_KEY) ?? '';
    } catch {
      return '';
    }
  }

  dedicate(name) {
    this.game.dedication = name.trim().replace(/\s+/g, ' ').slice(0, 20);
    try {
      localStorage.setItem(DEDICATION_KEY, this.game.dedication);
    } catch {
      this.saveUnavailable = true;
    }
  }

  showTitle() {
    byId('dedication').value = this.readDedication();
    byId('dedication-field').hidden = false;
    const save = this.readSave();
    byId('resume-save').hidden = !save;
    if (save) byId('resume-save').textContent = `Продолжить: ${this.game.map.zones[save.zoneIndex].name}, ${(DIFFICULTIES[save.difficultyId] ?? DIFFICULTIES.trek).name}`;
    byId('difficulty').innerHTML = Object.entries(DIFFICULTIES).map(([id, { name, hint }]) => `<label><input type="radio" name="difficulty" id="difficulty-${id}" value="${id}"${id === this.game.difficultyId ? ' checked' : ''}><b>${name}</b><small>${hint}</small></label>`).join('');
    byId('difficulty').hidden = false;
    byId('loading').hidden = true;
    byId('title-actions').hidden = false;
    byId('start').focus({ preventScroll: true });
  }

  progress(value) {
    byId('loading-bar').style.width = `${Math.round(value * 100)}%`;
  }

  showGame() {
    byId('title').hidden = true;
    byId('overlay').hidden = true;
    byId('pause').hidden = true;
    byId('dialog').hidden = true;
    byId('hud').hidden = false;
    byId('narration').textContent = '';
    this.hintQueue = [];
    this.hintTimer = 0;
    byId('hint').classList.remove('on');
    byId('toasts').replaceChildren();
    document.activeElement?.blur();
  }

  showMuted(muted) {
    byId('mute').textContent = muted ? 'Звук: выкл' : 'Звук: вкл';
  }

  toast(text) {
    const list = byId('toasts');
    const item = document.createElement('p');
    item.textContent = text;
    list.append(item);
    while (list.children.length > 3) list.firstChild.remove();
    setTimeout(() => item.remove(), 4600);
  }

  think(text) {
    byId('thought').textContent = text;
    byId('thought').classList.add('on');
    this.thoughtTimer = 5.5;
  }

  banner(zone) {
    byId('banner-name').textContent = zone.name;
    byId('banner-altitude').textContent = `${number(zone.altitude)} м`;
    const banner = byId('banner');
    banner.classList.remove('on');
    void banner.offsetWidth;
    banner.classList.add('on');
    this.bannerTimer = 3.6;
  }

  set(id, value, write) {
    if (this.cached.get(id) === value) return;
    this.cached.set(id, value);
    write(byId(id), value);
  }

  text(id, value) {
    this.set(id, value, (element) => { element.textContent = value; });
  }

  bar(id, value) {
    this.set(`${id}-bar`, Math.round(value * 2) / 2, (element, v) => { element.style.width = `${v}%`; });
    this.text(`${id}-value`, String(Math.ceil(value)));
  }

  flag(id, name, on) {
    const key = `${id}.${name}`;
    if (this.cached.get(key) === on) return;
    this.cached.set(key, on);
    byId(id).classList.toggle(name, on);
  }

  update(dt) {
    const { game } = this;
    const active = ['play', 'dialog', 'paused'].includes(game.mode);
    this.set('hud', active, (element, on) => { element.hidden = !on; });
    this.updateCutscene();
    if (game.mode === 'dead' && game.ending.time > 1.9 && byId('overlay').hidden) this.showDeath();
    if (this.thoughtTimer > 0) {
      this.thoughtTimer -= dt;
      if (this.thoughtTimer <= 0) byId('thought').classList.remove('on');
    }
    if (!active) return;
    this.updateGauges();
    this.updateItems();
    this.updatePhone();
    this.updateHints(dt);
    const interaction = game.interaction();
    this.text('prompt-label', interaction?.label ?? '');
    this.set('prompt', Boolean(interaction), (element, on) => { element.hidden = !on; });
  }

  updateGauges() {
    const { player, map, money, jobs, dexamethasone, weather } = this.game;
    this.bar('oxygen', player.oxygenLevel);
    this.bar('health', player.health);
    this.bar('stamina', player.stamina);
    this.flag('gauge-health', 'quiet', player.health > 97);
    this.flag('gauge-stamina', 'quiet', player.stamina > 92);
    this.flag('route', 'quiet', !map.isSafe(player.x) && !player.crouching);
    this.flag('items', 'quiet', !this.game.monsters.threats.length && !map.isSafe(player.x) && player.oxygenLevel > 35 && player.crouching === false);
    this.flag('gauge-oxygen', 'low', player.oxygenLevel < 30);
    this.flag('gauge-health', 'low', player.health < 30);
    this.flag('gauge-stamina', 'low', player.exhausted);
    const { suffocation } = player;
    this.text('suffocation', suffocation > 0 ? `Дыши! ${Math.ceil(BALANCE.oxygen.suffocationSeconds - suffocation)}` : '');
    this.text('altitude', number(player.altitude));
    const zone = map.zoneAt(player.x);
    const next = map.zones[zone.index + 1];
    this.text('place', map.isSafe(player.x) || !next ? zone.name : `${zone.name} → ${next.name}`);
    const [x, y] = this.profile(player.x);
    this.set('profile-dot', `${x.toFixed(1)},${y.toFixed(1)}`, (element) => {
      element.setAttribute('cx', x);
      element.setAttribute('cy', y);
    });
    this.text('money', `${number(money.amount)} NPR`);
    this.text('load', jobs.activeJob ? `Груз: 10 кг, ${map.zones[jobs.activeJob.toZone].name}` : '');
    this.text('effect', dexamethasone.effect > 0 ? `Дексаметазон: ${Math.ceil(dexamethasone.effect)} с` : player.runBuff > 0 ? `Шоколад: ${Math.ceil(player.runBuff)} с` : '');
    this.text('weather', weather.gust > 0.3 && !map.isSafe(player.x) ? 'Порыв ветра' : player.sheltered ? 'Укрытие' : '');
  }

  updateItems() {
    const { inventory, dexamethasone, phone } = this.game;
    for (const item of ['poles', 'axe', 'thermos']) this.flag(`slot-${item}`, 'selected', inventory.selected === item);
    this.flag('slot-thermos', 'away', inventory.thermosState !== 'hands');
    this.text('thermos-state', inventory.thermosState === 'hands' && inventory.pickedTimer <= 0 ? (inventory.sipCooldown > 0 ? `чай ${Math.ceil(inventory.sipCooldown)} с` : `${inventory.sips} глот.`) : { lost: 'в пропасти' }[inventory.thermosState] ?? inventory.thermosLabel);
    this.text('dexamethasone-count', `× ${dexamethasone.count}`);
    this.flag('slot-dexamethasone', 'away', dexamethasone.count === 0);
    this.text('phone-state', `${Math.ceil(phone.battery)}%`);
    this.signal('slot-signal', phone.signalStrength);
  }

  signal(id, strength) {
    this.set(id, strength, (element) => {
      [...element.children].forEach((bar, i) => bar.classList.toggle('on', i < strength));
    });
  }

  updatePhone() {
    const { phone } = this.game;
    this.set('phone', phone.open, (element, on) => { element.hidden = !on; });
    if (!phone.open) return;
    this.text('phone-battery', `${Math.ceil(phone.battery)}%`);
    this.signal('phone-signal', phone.signalStrength);
    this.set('phone-call', phone.canCall, (element, on) => { element.disabled = !on; });
    let status = 'Сеть есть. Стой на месте 10 секунд, и вертолёт вылетит.';
    if (phone.arrival !== null) status = `Вертолёт будет через ${Math.ceil(phone.arrival)} с`;
    else if (phone.callProgress !== null) status = phone.signalStrength ? `Соединение… ${Math.ceil(BALANCE.phone.callSeconds - phone.callProgress)} с. Не двигайся.` : 'Сеть пропала. Жди, не двигайся.';
    else if (phone.battery <= 0) status = 'Телефон разряжен.';
    else if (phone.signalStrength === 0) status = 'Нет сети. Связь ловит в Лукле, Намче, Тенгбоче и местами в Горак Шепе.';
    this.text('phone-status', status);
    this.set('phone-progress', Math.round((phone.callProgress ?? 0) * 10), (element, value) => { element.style.width = `${value}%`; });
  }

  updateHints(dt) {
    for (const hint of TUTORIAL) {
      if (this.shown.has(hint.id) || !hint.when(this.game)) continue;
      this.shown.add(hint.id);
      const text = this.touch && hint.touch ? hint.touch : hint.text;
      if (['yeti', 'gnomes', 'ladder'].includes(hint.id)) {
        this.hintQueue.unshift(text);
        this.hintTimer = 0;
      } else {
        this.hintQueue.push(text);
      }
    }
    this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    this.hintTimer -= dt;
    if (this.hintTimer > 0) return;
    if (this.bannerTimer > 0 && !this.game.monsters.threats.length) return;
    const element = byId('hint');
    if (this.hintQueue.length) {
      element.textContent = this.hintQueue.shift();
      element.classList.add('on');
      this.hintTimer = 6;
    } else {
      element.classList.remove('on');
      this.hintTimer = 0;
    }
  }

  updateCutscene() {
    const { ending, prologue, mode } = this.game;
    const line = mode === 'cutscene' ? ending.line : prologue.line;
    const element = byId('narration');
    if (line) {
      this.text('narration', line.text);
      element.style.opacity = line.opacity;
    } else {
      this.set('narration', '', () => { element.textContent = ''; });
    }
    this.set('skip', Boolean(line), (node, on) => { node.hidden = !on; });
  }

  renderDialog(dialog) {
    const element = byId('dialog');
    element.hidden = !dialog;
    if (!dialog) return;
    element.classList.toggle('paper', dialog.type === 'page');
    if (dialog.type === 'page') this.renderPage(dialog.zoneId);
    else if (dialog.type === 'legend') this.renderLegend(dialog.zoneId);
    else if (dialog.type === 'shop') this.renderShop();
    else this.renderRiddle(dialog.zoneId);
    element.querySelector('button')?.focus({ preventScroll: true });
  }

  renderShop() {
    const { money, map, player } = this.game;
    byId('dialog').innerHTML = `
      <h2>Лавка, ${escapeHtml(map.zoneAt(player.x).name)}</h2>
      <p class="purse">В кошельке <b>${number(money.amount)} NPR</b></p>
      <ul>${SHOP_ITEMS.map((item, i) => `<li><button data-choice="${item.id}"${money.amount < item.price ? ' class="poor"' : ''}>
        <kbd>${i + 1}</kbd><span><b>${escapeHtml(item.name)}</b><small>${escapeHtml(item.effect)}</small></span><em>${item.price}</em></button></li>`).join('')}</ul>
      <p class="note" id="shop-note" role="status"></p>
      <button class="plain" data-choice="close">Уйти — E</button>`;
  }

  renderPage(zoneId) {
    byId('dialog').innerHTML = `<p class="handwriting">${escapeHtml(PAGES[zoneId])}</p>
      <p class="note">Страница ${this.game.pages.length} из ${Object.keys(PAGES).length}</p>
      <button class="plain" data-choice="close">Сложить в карман — E</button>`;
  }

  renderLegend(zoneId) {
    const [name, text] = LEGENDS[zoneId];
    byId('dialog').innerHTML = `<h2>${escapeHtml(name)}</h2><p class="question">${escapeHtml(text)}</p><p class="note"></p>
      <button class="plain" data-choice="close">Поклониться — E</button>`;
  }

  renderDiary() {
    const { pages } = this.game;
    byId('diary').hidden = !pages.length;
    byId('diary').innerHTML = `<summary>Дневник отца: ${pages.length} из ${Object.keys(PAGES).length}</summary>${pages.map((id) => `<p>${escapeHtml(PAGES[id])}</p>`).join('')}`;
  }

  letterbox(on) {
    this.set('letterbox', on, () => document.body.classList.toggle('letterbox', on));
  }

  renderRiddle(zoneId) {
    const riddle = this.game.riddles.current(zoneId);
    byId('dialog').innerHTML = `
      <h2>Загадка старика</h2>
      <p class="question">${escapeHtml(riddle.question)}</p>
      <ul>${riddle.options.map((option, i) => `<li><button data-choice="${i}"><kbd>${i + 1}</kbd><span>${escapeHtml(option)}</span></button></li>`).join('')}</ul>
      <p class="note">Награда ${riddle.reward} NPR. Попытка одна.</p>
      <button class="plain" data-choice="close">Подумать ещё — Esc</button>`;
  }

  dialogKey(code) {
    if (code.startsWith('Digit')) byId('dialog').querySelectorAll('li [data-choice]')[Number(code.slice(5)) - 1]?.click();
    else this.game.closeDialog();
  }

  choose(choice) {
    const { game } = this;
    if (choice === 'close') {
      game.closeDialog();
      return;
    }
    if (game.dialog?.type === 'shop') {
      const bought = game.shop.buy(choice);
      this.renderShop();
      byId('shop-note').textContent = bought ? `Куплено: ${SHOP_ITEMS.find((item) => item.id === choice).name}` : 'Недостаточно рупий';
      return;
    }
    if (game.dialog?.answered) return;
    const { zoneId } = game.dialog;
    game.dialog.answered = true;
    const { correct, answer } = game.riddles.answer(zoneId, Number(choice));
    byId('dialog').querySelectorAll('li button').forEach((button, i) => {
      button.disabled = true;
      if (i === answer) button.classList.add('right');
      else if (i === Number(choice)) button.classList.add('wrong');
    });
    byId('dialog').querySelector('.note').textContent = correct ? `Верно. +${game.riddles.current(zoneId).reward} NPR` : 'Неверно. Старик молча подливает себе чай.';
    byId('dialog').querySelector('.plain').textContent = 'Поклониться и уйти — E';
  }

  overlayAction({ action }) {
    const { game } = this;
    if (action === 'respawn') game.respawn();
    if (action === 'restart') {
      game.ending.epilogue = false;
      game.start();
    }
    if (action === 'epilogue') {
      game.ending.epilogue = true;
      byId('overlay').className = 'epilogue';
      byId('overlay').innerHTML = `<p>Чай остывает быстрее, чем успеваешь допить. Никто никуда не спешит.</p>
        <button data-action="stats">К итогам</button>`;
    }
    if (action === 'stats') {
      game.ending.epilogue = false;
      this.showEnding('stone');
    }
  }

  overlay(kind, html) {
    const element = byId('overlay');
    element.className = kind;
    element.innerHTML = html;
    element.hidden = false;
    element.querySelector('button')?.focus({ preventScroll: true });
  }

  async share(button) {
    button.disabled = true;
    const label = button.textContent;
    const result = await shareCard(this.game, lukla.renderer).catch(() => 'Не получилось сохранить');
    button.disabled = false;
    button.textContent = result ?? label;
  }

  showDeath() {
    const { game } = this;
    const zone = game.map.zones[game.checkpoint.zoneIndex];
    this.overlay('death', `<h2>Гора не прощает</h2><p>${DEATH_TEXT[game.ending.cause]}</p>
      <div class="actions"><button data-action="respawn">Очнуться: ${escapeHtml(zone.name)}</button><button class="plain" data-action="share">Открытка с горы</button><button class="plain" data-action="restart">Начать путь заново</button></div>`);
  }

  showEnding(kind) {
    const { game } = this;
    const { stats, player, money } = game;
    const reached = kind === 'stone';
    const rows = [
      ['Пройдено', `${game.distanceKilometres.toFixed(1)} км`],
      ['Время в пути', clock(game.time)],
      ['Здоровье', `${Math.round(player.health)}%`],
      ['Уколов дексаметазона', `${stats.injections}`],
      ['Дыхание выровнено', `${stats.breaths} раз`],
      ['Отбито ударов', `${stats.parries}`],
      ['Пирамидок от гномов', `${stats.cairns}`],
      ['Видений рассеяно', `${stats.dispelled}`],
      ['Обманов зрения и слуха', `${stats.visions}`],
      ['Сложность', game.difficulty.name],
      ['Страниц дневника', `${game.pages.length} из ${Object.keys(PAGES).length}`],
      ['Падений', `${stats.deaths}`],
      ['Заработано', `${number(money.earned)} NPR`],
      ['Потрачено', `${number(money.spent)} NPR`],
    ];
    const table = `<dl>${rows.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
    if (reached) {
      this.overlay('arrived', `<h2>Вы дошли.</h2><p>Base Camp, 5364 м.</p>${table}
        <div class="actions"><button data-action="share">Сделать открытку</button><button class="plain" data-action="epilogue">Сесть у палатки</button><button class="plain" data-action="restart">Пройти снова</button></div>`);
    } else {
      this.overlay('evacuated', `<h2>Вы эвакуированы.</h2><p>Страховка покрыла расходы. Цель не достигнута.</p>${table}
        <div class="actions"><button data-action="restart">Вернуться в Луклу</button></div>`);
    }
  }
}
