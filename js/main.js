import * as E from './engine.js';
import { hostGame, joinGame, savedGame, forget, cleanCode, cleanName } from './net.js';
import { h, icon, cardEl, describe } from './cards.js';

const { CARDS, DISTRICTS } = E;
const app = document.getElementById('app');

let session = null;   // from net.js
let role = null;      // 'host' | 'guest'
let view = null;      // latest view of the game
let lobbyNames = [];  // who has joined, before the game starts
let online = [];      // which players are connected
let net = { status: 'idle' };
let sheet = null;     // function that draws the open sheet, or null
let keepSheet = false; // the open sheet stays when the game moves on (menu, log)
let picks = { key: '', ids: new Set() }; // cards ticked in the pay or discard sheet
let winSeen = new Set(); // players whose three districts I have been asked about
let peeking = false;  // a required sheet was put aside to look at the table
let toastTimer;

const me = () => view.players[view.me];
const nameOf = (i) => view.players[i].name;
// The other players still in the game, starting with whoever plays after me.
const rivals = () => view.players.map((_, k) => (view.me + k) % view.players.length).slice(1).filter((i) => !view.players[i].out);
const listNames = (ids) => ids.map(nameOf).join(ids.length > 2 ? ', ' : ' and ');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const tab = {
  get: () => { try { return sessionStorage.getItem('lanternrow.role'); } catch { return null; } },
  set: (r) => { try { r ? sessionStorage.setItem('lanternrow.role', r) : sessionStorage.removeItem('lanternrow.role'); } catch { /* private mode */ } },
};

// ---------- connection ----------

function start(as, opts) {
  session?.close();
  role = as;
  view = null;
  lobbyNames = [];
  winSeen = new Set();
  sheet = null;
  tab.set(as);
  session = (as === 'host' ? hostGame : joinGame)({ ...opts, on: onNet });
  render();
}

function onNet(e) {
  if (e.error) toast(e.error);
  if (e.status) {
    net = e;
    if (e.status === 'refused') {
      leave();
      return toast(e.note);
    }
  }
  if (e.lobby) { lobbyNames = e.lobby; view = null; }
  if (e.view) {
    online = e.online;
    if (!view || view.v !== e.view.v) { if (!keepSheet) sheet = null; peeking = false; }
    if (needsMe(e.view) && document.hidden) document.title = '● Your move: Lantern Row';
    view = e.view;
    for (const i of winSeen) if (!E.canWin(view, i)) winSeen.delete(i);
  }
  render();
}

// What the game is waiting for me to do, if anything.
function needsMe(v) {
  if (v.phase === 'respond') return E.askOf(v, v.me) ? 'respond' : null;
  if (v.turn !== v.me || v.phase === 'over') return null;
  return v.phase;
}

function leave() {
  session?.close(true);
  session = view = sheet = role = null;
  net = { status: 'idle' };
  tab.set(null);
  render();
}

function send(action) {
  session.act({ ...action, v: view.v });
}
function answer(action) {
  const x = E.askOf(view, view.me);
  send({ ...action, q: view.pending.id, target: x.target, step: x.step });
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) document.title = 'Lantern Row: a card game for 2 to 5'; });

function toast(text) {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  document.body.append(h('div', { class: 'toast', role: 'alert' }, text));
  toastTimer = setTimeout(() => document.querySelector('.toast')?.remove(), 3500);
}

// ---------- drawing ----------

function render() {
  const hand = document.querySelector('.hand')?.scrollLeft ?? 0;
  const page = document.querySelector('.table')?.scrollTop ?? 0;
  const rows = [...document.querySelectorAll('.sets')].map((x) => x.scrollLeft);
  if (!session) app.replaceChildren(home());
  else if (!view) app.replaceChildren(lobby());
  else {
    app.replaceChildren(game());
    document.querySelector('.hand').scrollLeft = hand;
    document.querySelector('.table').scrollTop = page;
    document.querySelectorAll('.sets').forEach((x, i) => { x.scrollLeft = rows[i] ?? 0; });
  }
  document.body.classList.toggle('has-sheet', !!document.querySelector('.sheet'));
}

const btn = (label, onclick, cls = '', disabled = false) => h('button', { type: 'button', class: `btn ${cls}`, onclick, disabled }, label);
const title = () => h('header', { class: 'brand' }, h('img', { src: 'icon.svg', alt: '', width: 72, height: 72 }), h('h1', {}, 'Lantern Row'),
  h('p', {}, 'Open stalls, collect dues, and complete three districts of the night market. For 2 to 5 players.'));

function home() {
  const invited = cleanCode(new URLSearchParams(location.hash.slice(1)).get('join') ?? '');
  let last = '';
  try { last = localStorage.getItem('lanternrow.name') ?? ''; } catch { /* private mode */ }
  const name = h('input', { id: 'name', maxlength: 14, autocomplete: 'nickname', value: last, placeholder: 'e.g. Robin' });
  const code = h('input', { id: 'code', class: 'code', maxlength: 8, autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', value: invited, placeholder: 'ABC123' });
  const myName = () => {
    const n = cleanName(name.value);
    if (!n) { toast('Enter your name first.'); name.focus(); return null; }
    try { localStorage.setItem('lanternrow.name', n); } catch { /* private mode */ }
    return n;
  };
  const join = (e) => {
    e.preventDefault();
    const n = myName();
    if (!n) return;
    const c = cleanCode(code.value);
    if (c.length !== 6) { toast('Game codes have 6 characters.'); return code.focus(); }
    const old = savedGame('guest');
    start('guest', old?.code === c ? { resume: old } : { code: c, name: n });
  };
  const create = () => { const n = myName(); if (n) start('host', { name: n }); };
  const hosted = savedGame('host');
  const joined = savedGame('guest');
  const resumes = [
    hosted?.state && hosted.state.phase !== 'over' && btn(`Resume game with ${hosted.seats.slice(1).map((x) => x.name).join(', ')}`, () => start('host', { resume: hosted }), 'quiet'),
    joined && joined.code !== invited && btn(`Rejoin game ${joined.code}`, () => start('guest', { resume: joined }), 'quiet'),
  ].filter(Boolean);
  return h('main', { class: 'home' }, title(),
    h('form', { class: 'panel', onsubmit: join },
      h('label', { for: 'name' }, 'Your name'), name,
      !invited && btn('Create a game', create, 'primary'),
      !invited && h('div', { class: 'or' }, 'or join one'),
      h('label', { for: 'code' }, 'Game code'), code,
      h('button', { type: 'submit', class: `btn ${invited ? 'primary' : ''}` }, 'Join game'),
      invited && btn('Create my own game instead', create, 'quiet'),
      resumes),
    rules());
}

function lobby() {
  const link = `${location.origin}${location.pathname}#join=${session.code}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); toast('Link copied.'); } catch { toast('Copy failed. Share the code instead.'); }
  };
  const share = () => navigator.share({ title: 'Lantern Row', text: `Join my game: ${session.code}`, url: link }).catch(() => {});
  const host = role === 'host';
  return h('main', { class: 'home' }, title(),
    h('div', { class: 'panel center' },
      host && h('p', {}, 'Game code'),
      host && h('output', { class: 'bigcode' }, session.code),
      host && h('div', { class: 'row' }, btn('Copy invite link', copy), navigator.share && btn('Share', share)),
      lobbyNames.length > 0 && h('ul', { class: 'joined', 'aria-label': 'Players' }, lobbyNames.map((n) => h('li', {}, n))),
      h('p', { class: 'wait', role: 'status' }, net.note ?? (net.status !== 'online' ? (host ? 'Opening the game…' : `Joining ${session.code}…`)
        : !host ? `Waiting for ${lobbyNames[0] ?? 'the host'} to start the game…`
          : lobbyNames.length < 2 ? 'Waiting for others to join…'
            : lobbyNames.length < E.MAX_PLAYERS ? 'Start when everyone is here. Nobody can join later.' : 'The table is full.')),
      host && btn(`Start with ${plural(lobbyNames.length, 'player')}`, () => session.start(), 'primary', lobbyNames.length < 2),
      host && h('p', { class: 'fine' }, 'Keep this page open. The game runs on this device.'),
      btn('Cancel', () => { if (host) forget('host'); leave(); }, 'quiet')),
    rules());
}

function rules() {
  return h('details', { class: 'rules' }, h('summary', {}, 'How to play'),
    h('ul', {}, [
      'Complete three districts, and the others can say that you have won. Two complete sets of the same district both count.',
      'You win when every other player has said so. Until then play goes on, and if you lose a district their votes are cleared.',
      'You draw 2 cards at the start of your turn, or 5 if your hand is empty.',
      'Play up to 3 cards: open a stall, put a card in your bank, or play it for its effect.',
      'Festival Night and two-district dues cards hit everyone. Collect Any Dues and Old Tab hit one player you choose.',
      'You choose how to pay: from your bank, your stalls or your decorations. There is no change, and cards in hand are never used.',
      'If you have nothing on the table, you pay nothing.',
      'Shutters Down can be played at any time a card is used against you, and does not use up a play.',
      'Travelling and wandering stalls can move between districts for free on your turn.',
      'If a decorated district is broken up, its decorations go to its owner\'s bank.',
      'If every card has been used, all banks are shuffled into a new deck.',
      'End your turn with 7 cards or fewer. Extra cards are discarded.',
    ].map((t) => h('li', {}, t))),
    h('table', {}, h('tbody', {}, E.COLORS.map((k) => h('tr', {},
      h('td', {}, h('span', { class: 'chip', style: `background:var(--${k})` }, icon(k))), h('td', {}, DISTRICTS[k].name),
      h('td', {}, plural(E.sizeOf(k), 'stall')), h('td', {}, DISTRICTS[k].dues.join(' · ')))))));
}

function game() {
  const need = needsMe(view);
  return h('div', { class: 'game' },
    h('div', { class: `table${rivals().length > 1 ? ' many' : ''}` },
      h('div', { class: 'rivals' }, rivals().map((i) => side(i))),
      middle(),
      side(view.me)),
    handBar(need),
    drawSheet(need));
}

function middle() {
  const top = view.discard.at(-1);
  return h('section', { class: 'middle', 'aria-label': 'Table' },
    h('div', { class: 'pile' }, h('div', { class: 'card small back' }, h('b', {}, String(view.deckCount))), h('small', {}, 'Deck')),
    h('div', { class: 'pile' }, top != null ? cardEl(top, { small: true }) : h('div', { class: 'card small empty' }), h('small', {}, 'Discard')),
    h('button', { type: 'button', class: 'log', onclick: () => open(logSheet, true), 'aria-label': 'Game log' },
      view.log.slice(-3).map((t) => h('span', {}, t))));
}

function side(i) {
  const p = view.players[i];
  const mine = i === view.me;
  const active = view.phase !== 'over' && view.turn === i;
  const bank = [...p.bank].sort((a, b) => CARDS[b].value - CARDS[a].value);
  return h('section', { class: `side ${mine ? 'mine' : 'theirs'}${active ? ' active' : ''}` },
    h('header', {},
      h('h2', {}, mine ? 'You' : p.name),
      !mine && h('span', { class: `stat${online[i] === false ? ' away' : ''}` }, online[i] === false ? 'Offline' : plural(p.handCount, 'card')),
      h('button', { type: 'button', class: 'stat bank', onclick: () => open(() => bankSheet(p, mine, bank)) }, icon('coin'), `Bank ${E.sum(p.bank)}`),
      h('span', { class: 'goal', role: 'img', 'aria-label': `${E.fullCount(p)} of 3 districts complete` },
        [0, 1, 2].map((i) => h('i', { class: i < E.fullCount(p) ? 'lit' : '' })))),
    winBar(i, mine),
    h('div', { class: 'sets' }, p.sets.length ? p.sets.map((s) => setEl(s, mine)) : h('p', { class: 'none' }, mine ? 'Your stalls will appear here.' : 'No stalls yet.')));
}

// Shown on anyone with three complete districts.
function winBar(i, mine) {
  if (view.phase === 'over' || !E.canWin(view, i)) return null;
  const votes = E.votesFor(view, i);
  const missing = E.others(view, i).filter((x) => !votes.includes(x));
  if (mine) return h('p', { class: 'winbar' }, `Three districts! You win when ${listNames(missing)} ${missing.length > 1 ? 'agree' : 'agrees'}.`);
  if (votes.includes(view.me)) return h('p', { class: 'winbar' }, `You said ${nameOf(i)} won. Waiting for ${listNames(missing)}.`);
  return h('div', { class: 'winbar' }, btn(`Say ${nameOf(i)} won`, () => send({ t: 'concede', to: i }), 'primary'));
}

function setEl(s, mine) {
  const d = DISTRICTS[s.color];
  const full = E.isFull(s);
  return h('div', { class: `set${full ? ' full' : ''}`, style: `--tint:var(--${s.color})` },
    h('h3', {}, d.name),
    h('div', { class: 'stack' }, s.cards.map((id) => cardEl(id, { as: s.color, small: true, onclick: () => open(() => tableCardSheet(id, s, mine)) }))),
    h('p', {}, h('span', {}, `${s.cards.length}/${E.sizeOf(s.color)}`), s.lantern != null && icon('lantern'), s.stage != null && icon('stage'), h('b', {}, `Dues ${E.duesOf(s)}`)));
}

function handBar(need) {
  const left = E.PLAYS_PER_TURN - view.plays;
  let text;
  if (net.status !== 'online') text = net.note ?? 'Reconnecting…';
  else if (view.phase === 'over') text = 'Game over';
  else if (need === 'respond') text = 'A card was played against you';
  else if (view.phase === 'respond') text = `Waiting for ${listNames([...new Set(view.pending.asks.filter((x) => !x.done).map((x) => x.waiting))])} to respond…`;
  else if (need === 'discard') text = 'Too many cards in hand';
  else if (need === 'play') text = left ? `Your turn: ${plural(left, 'play')} left` : 'No plays left. End your turn.';
  else text = `${nameOf(view.turn)}'s turn`;
  const order = { stall: 0, dues: 1, action: 2, coin: 3 };
  const hand = [...me().hand].sort((a, b) => order[CARDS[a].type] - order[CARDS[b].type] || a - b);
  return h('section', { class: 'handbar', 'aria-label': 'Your hand' },
    h('div', { class: `status${net.status !== 'online' ? ' offline' : ''}` },
      h('p', { role: 'status' }, text),
      peeking && need !== 'play' && btn('Continue', () => { peeking = false; render(); }, 'primary'),
      need === 'play' && btn('End turn', () => send({ t: 'end' }), left ? '' : 'primary'),
      btn('Menu', () => open(menuSheet, true), 'quiet')),
    h('div', { class: 'hand' }, hand.length
      ? hand.map((id) => cardEl(id, { onclick: () => open(() => handSheet(id)) }))
      : h('p', { class: 'none' }, 'Your hand is empty. You draw 5 next turn.')));
}

// ---------- sheets ----------

function open(draw, keep = false) { sheet = draw; keepSheet = keep; render(); document.querySelector('.sheet')?.focus(); }
function close() { sheet = null; render(); }

function drawSheet(need) {
  if (sheet) return frame(sheet(), close);
  const champ = view.phase === 'over' ? undefined : rivals().find((i) => E.canWin(view, i) && !winSeen.has(i) && !E.votesFor(view, i).includes(view.me));
  if (champ != null) {
    const later = () => { winSeen.add(champ); render(); };
    return frame(winSheet(champ), later, 'Keep playing');
  }
  if (peeking) return null;
  const aside = () => { peeking = true; render(); };
  if (view.phase === 'over') return frame(overSheet(), aside);
  if (need === 'respond') return frame(respondSheet(), aside, 'See table');
  if (need === 'discard') return frame(discardSheet(), aside, 'See table');
  return null;
}

const winSheet = (i) => [h('h2', {}, `${nameOf(i)} has three complete districts`),
  h('p', {}, rivals().length > 1 ? `${nameOf(i)} wins when everyone else says so. You can also keep playing and try to break them up.`
    : `Say that ${nameOf(i)} won, or keep playing and try to break them up.`),
  h('p', { class: 'fine' }, 'If you keep playing, you can still say it later on their part of the table.'),
  btn(`Say ${nameOf(i)} won`, () => send({ t: 'concede', to: i }), 'primary')];

function frame(kids, onclose, closeLabel = 'Close') {
  return h('div', { class: 'scrim', onclick: (e) => { if (e.target === e.currentTarget) onclose(); } },
    h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', tabindex: '-1', onkeydown: (e) => { if (e.key === 'Escape') onclose(); } },
      kids, btn(closeLabel, onclose, 'quiet')));
}

const intro = (id, as) => h('div', { class: 'intro' }, cardEl(id, { as }), h('div', {}, h('h2', {}, E.cardLabel(id)), h('p', {}, describe(id)),
  CARDS[id].value > 0 && CARDS[id].type !== 'coin' && h('p', { class: 'fine' }, `Worth ${CARDS[id].value} as payment.`)));
const districtBtn = (color, label, onclick) => h('button', { type: 'button', class: 'btn district', onclick }, h('span', { class: 'chip', style: `background:var(--${color})` }, icon(color)), label);

function handSheet(id) {
  const c = CARDS[id];
  const kids = [intro(id)];
  if (needsMe(view) !== 'play') return [...kids, h('p', { class: 'fine' }, "You can play cards on your turn.")];
  if (view.plays >= E.PLAYS_PER_TURN) return [...kids, h('p', { class: 'fine' }, 'You have used all 3 plays this turn.')];

  if (c.type === 'stall') {
    const count = (k) => me().sets.filter((s) => s.color === k).reduce((n, s) => n + s.cards.length, 0);
    const colors = [...c.colors].sort((a, b) => count(b) - count(a));
    return [...kids, h('div', { class: 'choices' }, colors.map((k) =>
      districtBtn(k, `Open in ${DISTRICTS[k].name}${count(k) ? ` (you have ${count(k)})` : ''}`, () => send({ t: 'stall', card: id, color: k }))))];
  }
  if (c.type !== 'coin') kids.push(h('div', { class: 'choices' }, playChoices(id, c)));
  return [...kids, btn(`Put in bank as ${c.value}`, () => send({ t: 'bank', card: id }), c.type === 'coin' ? 'primary' : '')];
}

function playChoices(id, c) {
  const act = (more) => send({ t: 'act', card: id, ...more });
  const note = (t) => h('p', { class: 'fine' }, t);

  if (c.type === 'dues') {
    const colors = c.colors.filter((k) => E.bestDues(me(), k));
    if (!colors.length) return note("You have no stalls in a matching district yet.");
    const rush = me().hand.filter((x) => CARDS[x].kind === 'rush').slice(0, E.PLAYS_PER_TURN - view.plays - 1);
    return colors.flatMap((k) => Array.from({ length: rush.length + 1 }, (_, n) =>
      districtBtn(k, `Collect ${E.bestDues(me(), k) * 2 ** n} for ${DISTRICTS[k].name}${n ? ` with ${n === 1 ? 'Rush Hour' : '2 Rush Hours'}` : ''}`, () => {
        const go = (target) => act({ color: k, rush: rush.slice(0, n), target });
        if (!c.any || rivals().length === 1) go(rivals()[0]);
        else open(() => [h('h2', {}, `Collect ${E.bestDues(me(), k) * 2 ** n} from whom?`), h('div', { class: 'choices' }, rivals().map((i) => btn(nameOf(i), () => go(i))))]);
      })));
  }
  const theirs = rivals().flatMap((i) => E.takeable(view.players[i]));
  switch (c.kind) {
    case 'delivery': return btn('Draw 2 cards', () => act(), 'primary');
    case 'debt': return rivals().map((i) => btn(`Ask ${nameOf(i)} for 5`, () => act({ target: i }), 'primary'));
    case 'festival': return btn(rivals().length > 1 ? 'Ask everyone for 2' : 'Ask for 2', () => act(), 'primary');
    case 'pinch':
      if (!theirs.length) return note('Nobody has a stall you can take.');
      return btn('Choose a stall to take', () => open(() => pickSheet('Take which stall?', rivals(), E.takeable, (x) => act({ theirs: x }))), 'primary');
    case 'swap': {
      const mine = E.tradeable(me());
      if (!theirs.length || !mine.length) return note('You both need a stall that can be traded.');
      return btn('Choose stalls to trade', () => open(() => pickSheet('Take which stall?', rivals(), E.takeable, (x) =>
        open(() => pickSheet(`Give which stall for ${E.cardLabel(x)}?`, [view.me], E.tradeable, (y) => act({ theirs: x, mine: y }))))), 'primary');
    }
    case 'takeover': {
      const sets = rivals().flatMap((i) => view.players[i].sets.filter(E.isFull).map((s) => [i, s]));
      if (!sets.length) return note('Nobody has a complete district.');
      return sets.map(([i, s]) => districtBtn(s.color, `Take ${nameOf(i)}'s ${DISTRICTS[s.color].name}`, () => act({ set: s.id })));
    }
    case 'lantern':
    case 'stage': {
      const sets = me().sets.filter((s) => E.canDecorate(s, c.kind));
      if (!sets.length) return note(c.kind === 'lantern' ? 'You need a complete district to decorate.' : 'You need a complete district with lanterns.');
      return sets.map((s) => districtBtn(s.color, `Add to ${DISTRICTS[s.color].name}`, () => act({ set: s.id })));
    }
    case 'rush': return note('To use it, tap a dues card and choose the Rush Hour option.');
    default: return note("You'll be offered this when a card is played against you.");
  }
}

function pickSheet(heading, owners, cardsOf, done) {
  return [h('h2', {}, heading), owners.map((i) => {
    const p = view.players[i];
    const ids = cardsOf(p);
    return ids.length > 0 && [owners.length > 1 && h('h3', {}, p.name), h('div', { class: 'grid' }, ids.map((id) =>
      cardEl(id, { as: p.sets.find((s) => s.cards.includes(id)).color, onclick: () => done(id) })))];
  })];
}

function tableCardSheet(id, set, mine) {
  const c = CARDS[id];
  const kids = [intro(id, set.color), h('p', { class: 'fine' }, `In ${DISTRICTS[set.color].name}, which now charges ${E.duesOf(set)}.`)];
  if (mine && c.wild && needsMe(view) === 'play') {
    if (E.extras(set).length) kids.push(h('p', { class: 'fine' }, "It can't leave a decorated district."));
    else kids.push(h('div', { class: 'choices' }, c.colors.filter((k) => k !== set.color).map((k) =>
      districtBtn(k, `Move to ${DISTRICTS[k].name}`, () => send({ t: 'move', card: id, color: k })))));
  }
  return kids;
}

const bankSheet = (p, mine, bank) => [h('h2', {}, `${mine ? 'Your' : `${p.name}'s`} bank: ${E.sum(bank)}`),
  bank.length ? h('div', { class: 'grid' }, bank.map((id) => cardEl(id, { small: true }))) : h('p', {}, 'Empty.')];
const logSheet = () => [h('h2', {}, 'What happened'), h('ol', { class: 'fulllog' }, [...view.log].reverse().map((t) => h('li', {}, t)))];
const menuSheet = () => [h('h2', {}, `Game ${session.code}`), rules(),
  h('p', { class: 'fine' }, 'You can leave and come back: the game is saved on the device that created it.'),
  role === 'host' && view.phase !== 'over' && rivals().filter((i) => !online[i]).map((i) => btn(`Remove ${nameOf(i)} (offline)`, () => session.remove(i), 'warn')),
  btn('Leave game', leave)];

// A grid where several cards can be chosen. The choice survives redraws while `key` stays the same.
function multiPick(key, ids, colorOf, onchange) {
  if (picks.key !== key) picks = { key, ids: new Set() };
  const chosen = picks.ids;
  onchange(chosen);
  const grid = h('div', { class: 'grid' });
  for (const id of ids) {
    const el = cardEl(id, { as: colorOf(id), selected: chosen.has(id), onclick: () => {
      chosen.has(id) ? chosen.delete(id) : chosen.add(id);
      el.classList.toggle('selected', chosen.has(id));
      el.setAttribute('aria-pressed', String(chosen.has(id)));
      onchange(chosen);
    } });
    grid.append(el);
  }
  return grid;
}

function respondSheet() {
  const q = view.pending;
  const x = E.askOf(view, view.me);
  const kids = [h('h2', {}, q.text)];
  const block = me().hand.some((id) => CARDS[id].kind === 'shutter') && btn('Play Shutters Down', () => answer({ t: 'block' }), 'warn');
  if (x.blocked) {
    const other = nameOf(view.me === q.actor ? x.target : q.actor);
    return [h('h2', {}, `${other} played Shutters Down`), h('p', {}, `Your card is cancelled${q.asks.length > 1 ? ` for ${other}` : ''} unless you cancel theirs.`),
      block, btn('Let it go', () => answer({ t: 'accept' }), 'primary')];
  }
  if (q.kind !== 'pay') {
    const ids = q.kind === 'takeover' ? me().sets.find((s) => s.id === q.set).cards : [q.theirs];
    const color = (id) => view.players.flatMap((p) => p.sets).find((s) => s.cards.includes(id)).color;
    const show = (label, list) => [h('p', { class: 'fine' }, label), h('div', { class: 'grid' }, list.map((id) => cardEl(id, { as: color(id), small: true })))];
    return [...kids, show('You lose', ids), q.kind === 'swap' && show('You get', [q.mine]), block, btn('Accept', () => answer({ t: 'accept' }), 'primary')];
  }
  const all = E.payable(me());
  if (!all.length) return [...kids, h('p', {}, 'You have nothing on the table, so you pay nothing.'), block, btn('OK', () => answer({ t: 'accept', cards: [] }), 'primary')];
  if (E.sum(all) <= q.amount) {
    return [...kids, h('p', {}, `Everything you have on the table is worth ${E.sum(all)}, so it all goes.`), block, btn('Pay everything', () => answer({ t: 'accept', cards: all }), 'primary')];
  }
  let picked = [];
  const pay = btn('', () => answer({ t: 'accept', cards: picked }), 'primary', true);
  const update = (chosen) => {
    picked = [...chosen];
    const total = E.sum(picked);
    pay.disabled = total < q.amount;
    pay.textContent = total < q.amount ? `Chosen ${total} of ${q.amount}` : total > q.amount ? `Pay ${total} (${total - q.amount} too much)` : `Pay ${total}`;
  };
  const bank = all.filter((id) => me().bank.includes(id)).sort((a, b) => CARDS[a].value - CARDS[b].value);
  const rest = all.filter((id) => !me().bank.includes(id));
  return [...kids, h('p', {}, 'Choose what to pay with. You get no change.'),
    multiPick(`pay ${q.id} ${x.step}`, [...bank, ...rest], (id) => me().sets.find((s) => s.cards.includes(id))?.color, update), pay, block];
}

function discardSheet() {
  const n = me().hand.length - E.HAND_LIMIT;
  let picked = [];
  const go = btn('', () => send({ t: 'discard', cards: picked }), 'primary', true);
  const update = (chosen) => { picked = [...chosen]; go.disabled = picked.length !== n; go.textContent = `Discard ${picked.length} of ${n}`; };
  return [h('h2', {}, `Discard ${plural(n, 'card')}`), h('p', {}, 'You can keep 7.'), multiPick(`discard ${view.v}`, me().hand, () => undefined, update), go];
}

function overSheet() {
  const won = view.winner === view.me;
  return [h('div', { class: 'win' }, h('img', { src: 'icon.svg', alt: '', width: 80, height: 80 }), h('h2', {}, won ? 'You win!' : `${nameOf(view.winner)} wins`),
    h('p', {}, view.log.at(-1))),
  btn('Play again', () => send({ t: 'rematch' }), 'primary'), btn('Leave game', () => { forget(role); leave(); })];
}

// ---------- start ----------

const last = tab.get();
const resume = last && savedGame(last);
if (!window.Peer) app.replaceChildren(h('p', { class: 'home' }, 'The connection library failed to load. Reload the page.'));
else if (resume) start(last, { resume });
else render();
window.addEventListener('hashchange', () => { if (!session) render(); });
