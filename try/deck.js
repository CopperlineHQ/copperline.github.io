// The /try page around the emulator: the row of controls under the screen,
// its menus, the Settings panel and the start screen. The emulator glue
// (try.js, published by Copperline's WASM workflow) finds every control by
// its element id and does the real work; this file only lays them out, and
// must keep working when a newer try.js is published.
const $ = (id) => document.getElementById(id);
const page = document.documentElement;
const params = new URLSearchParams(location.search);
// null until a machine is running.
const machine = () => window.__emu ?? null;
const touchFirst = matchMedia('(pointer: coarse)').matches;

// These run several times a second, so write only what changed.
function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}
function setHidden(el, hidden) {
  if (el.hidden !== hidden) el.hidden = hidden;
}

// --- menus ---------------------------------------------------------------
// Written out rather than using the popover attribute, which Safari only
// gained in version 17.

let openMenu = null; // { button, menu }

function placeMenu() {
  if (!openMenu) return;
  const { button, menu } = openMenu;
  const at = button.getBoundingClientRect();
  const above = at.top > innerHeight - at.bottom;
  menu.style.left = `${Math.max(8, Math.min(at.left, innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.top = above ? 'auto' : `${at.bottom + 8}px`;
  menu.style.bottom = above ? `${innerHeight - at.top + 8}px` : 'auto';
  menu.style.maxHeight = `${(above ? at.top : innerHeight - at.bottom) - 16}px`;
}

function closeMenu() {
  if (!openMenu) return;
  const { button, menu } = openMenu;
  openMenu = null;
  if (menu.contains(document.activeElement)) button.focus({ preventScroll: true });
  menu.hidden = true;
  button.setAttribute('aria-expanded', 'false');
  // Let the glue know its list is no longer showing.
  if (menu.id === 'menu-allsaves' && savesPanelShown()) $('savedstates').click();
}

function showMenu(button, menu) {
  closeMenu();
  openMenu = { button, menu };
  menu.hidden = false;
  button.setAttribute('aria-expanded', 'true');
  placeMenu();
}

for (const button of document.querySelectorAll('[data-menu]')) {
  const menu = $(button.dataset.menu);
  button.addEventListener('click', (e) => {
    if (openMenu?.button === button) return closeMenu();
    showMenu(button, menu);
    // detail is 0 for a click made with the keyboard.
    if (e.detail === 0) menu.querySelector('button:enabled, input:enabled, .item')?.focus();
  });
}
for (const menu of document.querySelectorAll('.menu')) {
  // An action is done with the menu; a check box or a slider is not, and
  // neither is a label, which has yet to open its file picker.
  menu.addEventListener('click', (e) => {
    if (e.target.closest('button.item') && openMenu?.menu === menu) closeMenu();
  });
  menu.addEventListener('change', (e) => {
    if (e.target.type === 'file') closeMenu();
  });
}
// A press outside the menu closes it. On the picture that is all it does:
// passed on, it would capture the mouse or fire in the game.
let dismissing = false;
addEventListener('pointerdown', (e) => {
  dismissing = false;
  if (!openMenu || openMenu.menu.contains(e.target) || openMenu.button.contains(e.target)) return;
  closeMenu();
  dismissing = $('shell').contains(e.target) || $('touchpad').contains(e.target);
}, true);
for (const type of ['mousedown', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend']) {
  addEventListener(type, (e) => {
    if (dismissing) e.stopImmediatePropagation();
  }, true);
}
addEventListener('resize', placeMenu);
addEventListener('scroll', placeMenu, { passive: true });

// try.js builds the list of saved states and puts it below the screen, where
// it would push the page about. Show it over the Saves button instead.
const savesPanelShown = () => {
  const list = $('savedstates-panel');
  return Boolean(list && list.style.display !== 'none');
};
$('savedstates').addEventListener('click', () => {
  if (!savesPanelShown()) return;
  $('menu-allsaves').appendChild($('savedstates-panel'));
  showMenu($('saves'), $('menu-allsaves'));
});

// --- settings panel ------------------------------------------------------

function setPanel(open) {
  page.dataset.sidebar = open ? 'open' : 'closed';
  $('sidebar-toggle').setAttribute('aria-expanded', String(open));
}
$('sidebar-toggle').addEventListener('click', () => setPanel(page.dataset.sidebar !== 'open'));
$('sidebar-close').addEventListener('click', () => {
  setPanel(false);
  $('sidebar-toggle').focus({ preventScroll: true });
});
setPanel(params.get('sidebar') === '1');

const netplay = $('netplay-panel');
if (netplay) {
  netplay.querySelector('summary').textContent = 'Play with a friend';
  $('sidebar').insertBefore(netplay, $('more'));
}

$('show-stat').addEventListener('change', (e) => page.classList.toggle('show-stat', e.target.checked));

// The Esc that closes a menu or the panel is spent on it. In a game Esc can
// mean "give up", so the Amiga must see neither the press nor the release.
let escSpent = false;
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (openMenu) closeMenu();
  else if ($('sidebar').contains(document.activeElement)) setPanel(false);
  else return;
  escSpent = true;
  e.preventDefault();
  e.stopImmediatePropagation();
}, true);
addEventListener('keyup', (e) => {
  if (e.key !== 'Escape' || !escSpent) return;
  escSpent = false;
  e.stopImmediatePropagation();
}, true);

// --- controls try.js keeps as words --------------------------------------

$('pause-key').addEventListener('click', () => $('pause').click());
$('fullscreen-key').addEventListener('click', () => $('fullscreen').click());

// The joystick button steps through its modes and names the current one.
const joyMode = () => $('joy').textContent.replace(/^.*:\s*/, '');
const joyModes = [...$('joymodes').children];

function setJoyMode(mode) {
  for (let step = 0; step < joyModes.length && joyMode() !== mode; step++) $('joy').click();
}
for (const button of joyModes) button.addEventListener('click', () => setJoyMode(button.dataset.mode));
$('joymodes').querySelector('[data-mode="touch"]').hidden =
  !(navigator.maxTouchPoints > 0 || 'ontouchstart' in window);
$('hint-joy').addEventListener('click', () => setJoyMode(joyMode() === 'touch' ? 'off' : 'touch'));

// --- start screen --------------------------------------------------------

const SAMPLE = { file: 'Galaforce.adf', url: './adf/Galaforce.adf', loadSeconds: 20 };
const status = $('load-status');
const baseName = (path) => {
  const name = path.split('/').pop();
  try { return decodeURIComponent(name); } catch { return name; }
};
const title = (name) => name.replace(/(\.(adf|adz|dms|ipf|scp|gz|zip|cue|chd|nrg|iso))+$/i, '');

// What is in each drive when the machine starts. try.js says so in its status
// line, however the disk got here: picked, dropped, linked or fetched.
const queued = { DF0: null, DF1: null, CD: null, HD: null };
let linked = params.get('df0') ? baseName(params.get('df0').split(/[?#]/)[0]) : null;
let onQueued = null;
let linkProblem = null;
const READY = /^ready - (boots the open-source AROS ROM|(DF[01]|CD|WHDLoad): .* at boot)$/;

// A WHDLoad game goes on the hard disk of an A1200. One that needs a
// Kickstart the page does not have waits for it: { name, rom }.
let shortOfRom = null;

function readWhdloadStatus(text) {
  const ready = /^WHDLoad: (.+) \(starts when the A1200 boots\)$/.exec(text);
  const short = /^WHDLoad: (.+) needs Kickstart (?:([\d.]+(?: or [\d.]+)*): )?/.exec(text);
  if (ready) queued.HD = ready[1];
  if (short) shortOfRom = { name: short[1], rom: short[2] ? `Kickstart ${short[2]}` : 'a Kickstart ROM' };
  // Picked while a machine runs, a game starts at once and is never "ready".
  const started = text.startsWith('booted ') && runningGame() === shortOfRom?.name;
  if (ready || started || text === 'Kickstart remembered for WHDLoad games') shortOfRom = null;
}

// The name of the game in the running machine. A saved state can bring one
// back too, so take it from try.js's status bar, which lists it last.
function runningGame() {
  if (machine()?.whdload_id?.() === undefined) return null;
  return /WHDLoad: (.+)$/.exec($('ledbar').textContent)?.[1] ?? 'WHDLoad game';
}

new MutationObserver(() => {
  const text = status.textContent;
  const disk = /^(DF[01]|CD): (.+) \((?:writable; )?inserts (?:at boot|when the CD32 boots)\)$/.exec(text);
  if (disk) {
    queued[disk[1]] = disk[2];
    if (disk[1] === 'DF0') linked = null;
    onQueued?.();
  }
  readWhdloadStatus(text);
  const ejected = /^(DF[01]|CD) ejected/.exec(text);
  if (ejected) queued[ejected[1]] = null;
  if (/^disk (fetch failed|URL:)/.test(text)) {
    linked = null;
    linkProblem = text;
  } else if (disk) {
    linkProblem = null;
  } else if (linkProblem && READY.test(text)) {
    // A bad link fails while the ROM is still loading, and "ready" would
    // wipe out the reason before anyone could read it.
    status.textContent = linkProblem;
  }
  refresh();
}).observe(status, { childList: true, characterData: true, subtree: true });

const cd32Chosen = () => $('machine').value === 'CD32';
// The game waits while another machine is chosen, and starts ahead of a disk.
const queuedGame = () => ($('machine').value === 'A1200' ? queued.HD : null);
const firstUp = () => (cd32Chosen() ? queued.CD : queuedGame() ?? queued.DF0 ?? linked ?? queued.DF1);

function pick(select, value) {
  if (select.value === value) return;
  select.value = value;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

async function playSample() {
  $('start').disabled = true;
  try {
    status.textContent = 'fetching Galaforce\u2026';
    const response = await fetch(SAMPLE.url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const file = new File([await response.arrayBuffer()], SAMPLE.file);
    const inserted = new Promise((resolve) => (onQueued = resolve));
    const files = new DataTransfer();
    files.items.add(file);
    $('df0').files = files.files;
    $('df0').dispatchEvent(new Event('change', { bubbles: true }));
    await inserted;
  } catch (e) {
    status.textContent = `could not fetch Galaforce: ${e.message ?? e}`;
    return;
  } finally {
    onQueued = null;
    $('start').disabled = false;
  }
  if (touchFirst && joyMode() === 'off') setJoyMode('touch');
  pick($('floppy-speed'), '0'); // nothing on this disk minds a turbo drive
  $('boot').click();
}

$('start').addEventListener('click', () => {
  if (shortOfRom) $('whdload').click();
  else if (firstUp()) $('boot').click();
  else playSample();
});
$('start-open').addEventListener('click', () => $(cd32Chosen() ? 'cd' : 'df0').click());
// One picker takes games and the Kickstarts they need.
for (const id of ['start-whdload', 'df0-whdload', 'cd-whdload', 'whdload-rom']) {
  $(id).addEventListener('click', () => $('whdload').click());
}
$('ejectwhdload').addEventListener('click', () => {
  queued.HD = null;
  shortOfRom = null;
  refresh();
});
$('start-bare').addEventListener('click', () => $('boot').click());

function refreshStart() {
  const ready = !$('boot').disabled;
  const name = firstUp();
  const cd32 = cd32Chosen();
  // While netplay sets up, the drives are its own and so is the start.
  setHidden($('start-box'), $('df0').disabled);
  const game = queuedGame();
  setHidden($('start'), cd32 && !name && !shortOfRom);
  setText($('start'), shortOfRom ? `Choose ${shortOfRom.rom}\u2026` : name ? `Start ${title(name)}` : 'Play Galaforce');
  setHidden($('start-credit'), cd32 || Boolean(name || shortOfRom));
  setText($('start-open'), `Open a ${name && !game ? 'different ' : ''}${cd32 ? 'CD' : 'disk'}\u2026`);
  setText($('start-whdload'), `${game || shortOfRom ? 'Another ' : ''}WHDLoad game\u2026`);
  setText($('start-bare'), `Start without ${shortOfRom ? 'the game' : cd32 ? 'a CD' : 'a disk'}`);
  setHidden($('start-bare'), Boolean(name) && !shortOfRom);
  for (const id of ['start', 'start-bare']) {
    if ($(id).dataset.ready === String(ready)) continue;
    $(id).dataset.ready = String(ready);
    $(id).disabled = !ready;
    if (ready && id === 'start' && document.activeElement === document.body) {
      $(id).focus({ preventScroll: true });
    }
  }
  // Nothing to report: the buttons already say what will start.
  $('overlay').classList.toggle('quiet', ready && READY.test(status.textContent));
}

// --- drives and hints ----------------------------------------------------

function refreshSlot(id, control, name, empty) {
  const slot = $(id);
  slot.classList.toggle('full', Boolean(name));
  setText(slot.querySelector('.slot__label'), name ? title(name) : empty);
  if (slot.title !== (name ?? '')) slot.title = name ?? '';
  slot.disabled = $(control).disabled;
}

function refreshHint(emu) {
  const mode = joyMode();
  // The CD32's pad is too tall to make room for on a short phone.
  page.classList.toggle('touch-joy', mode === 'touch' && !cd32Chosen());
  let text = 'Click the picture to use the mouse, Esc to let go.';
  if (emu?.disk_name(0) === SAMPLE.file && !runningGame()) {
    const loading = emu.emulated_seconds() < SAMPLE.loadSeconds ? 'Loading takes about 20 seconds. ' : '';
    // One line on a phone: a second would take room from the joystick.
    if (mode === 'touch') text = loading || 'Fire starts a game.';
    else text = `${loading}Space starts a game: arrows move, Return fires.`;
  } else if (touchFirst) {
    text = mode === 'touch' ? '' : 'Drag on the picture to move the mouse, tap to click.';
  }
  setText($('hint-text'), text);
  setHidden($('hint-joy'), !touchFirst || !emu);
  setText($('hint-joy'), mode === 'touch' ? 'Hide joystick' : 'Show joystick');
}

function refresh() {
  const emu = machine();
  const cd32 = emu ? emu.cd_led() !== undefined : cd32Chosen();
  const game = emu ? runningGame() : queuedGame();
  const df1 = (emu ? emu.disk_name(1) : queued.DF1) ?? null;
  setHidden($('slot-hd'), !game && !shortOfRom);
  setHidden($('slot-df0'), cd32);
  // The row is short of room for three drives, and a game seldom needs DF1.
  setHidden($('slot-df1'), cd32 || Boolean((game || shortOfRom) && !df1));
  setHidden($('slot-cd'), !cd32);
  refreshSlot('slot-df0', 'df0', (emu ? emu.disk_name(0) : queued.DF0 ?? linked) ?? null, 'Insert disk');
  refreshSlot('slot-df1', 'df1', df1, 'Insert disk');
  refreshSlot('slot-cd', 'cd', (emu ? emu.cd_name() : queued.CD) ?? null, 'Insert CD');
  refreshSlot('slot-hd', 'whdload', game, shortOfRom ? `Needs ${shortOfRom.rom}` : '');
  setHidden($('whdload-rom'), !shortOfRom);
  if (shortOfRom) setText($('whdload-rom'), `Choose ${shortOfRom.rom} for ${shortOfRom.name}\u2026`);

  $('activity').classList.toggle('on', Boolean(emu && (cd32 ? emu.cd_led() : emu.fdd_led() || emu.hdd_led())));
  const track = emu && !cd32 ? emu.fdd_track() : undefined;
  if (track !== undefined) setText($('track'), String(track).padStart(3, '0'));
  else if (!emu) setText($('track'), '---');
  setHidden($('track'), cd32);

  const paused = $('pause').textContent !== 'Pause';
  const pauseKey = $('pause-key');
  pauseKey.setAttribute('aria-pressed', String(paused));
  pauseKey.disabled = !emu || $('pause').disabled;
  for (const button of joyModes) button.setAttribute('aria-pressed', String(button.dataset.mode === joyMode()));
  if (openMenu?.menu.id === 'menu-allsaves' && !savesPanelShown()) closeMenu();
  refreshStart();
  refreshHint(emu);
}
refresh();
setInterval(refresh, 150);
