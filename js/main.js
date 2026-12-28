import * as E from './engine.js';
import { hostGame, joinGame, savedGame, forget, cleanCode, cleanName } from './net.js';
import { h, icon, cardEl, describe } from './cards.js';

const { CARDS, DISTRICTS } = E;
const app = document.getElementById('app');

let session = null;   // from net.js
let role = null;      // 'host' | 'guest'
let view = null;      // latest view of the game
let net = { status: 'idle' };
let sheet = null;     // function that draws the open sheet, or null
let peeking = false;  // a required sheet was put aside to look at the table
let toastTimer;

const me = () => view.players[view.me];
const foe = () => view.players[1 - view.me];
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
  sheet = null;
  tab.set(as);
  session = (as === 'host' ? hostGame : joinGame)({ ...opts, on: onNet });
  render();
}

function onNet(e) {
  if (e.error) toast(e.error);
  if (e.status) {
    net = e;
    if (e.status === 'full') {
      leave();
      return toast('That game already has two players.');
    }
  }
  if (e.view) {
    if (!view || view.v !== e.view.v) { sheet = null; peeking = false; }
    if (needsMe(e.view) && document.hidden) document.title = '● Your move: Lantern Row';
    view = e.view;
  }
  render();
}

// What the game is waiting for me to do, if anything.
function needsMe(v) {
  if (v.phase === 'respond') return v.pending.waiting === v.me ? 'respond' : null;
  if (v.turn !== v.me) return null;
  return v.phase === 'over' ? null : v.phase;
}

function leave() {
  session?.close();
  session = view = sheet = role = null;
  net = { status: 'idle' };
  tab.set(null);
  render();
}

function send(action) {
  session.act({ ...action, v: view.v });
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) document.title = 'Lantern Row: a card game for two'; });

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
  h('p', {}, 'Open stalls, collect dues, and be first to complete three districts of the night market.'));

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
    hosted?.state && hosted.state.phase !== 'over' && btn(`Resume game with ${hosted.names[1]}`, () => start('host', { resume: hosted }), 'quiet'),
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
      host && h('div', { class: 'row' }, btn('Copy invite link', copy, 'primary'), navigator.share && btn('Share', share)),
      h('p', { class: 'wait', role: 'status' }, net.note ?? (host && net.status === 'waiting' ? 'Waiting for the other player to join…' : host ? 'Opening the game…' : `Joining ${session.code}…`)),
      host && h('p', { class: 'fine' }, 'Keep this page open. The game runs on this device.'),
      btn('Cancel', () => { if (host) forget('host'); leave(); }, 'quiet')),
    rules());
}

function rules() {
  return h('details', { class: 'rules' }, h('summary', {}, 'How to play'),
    h('ul', {}, [
      'Complete three districts to win. Two complete sets of the same district both count.',
      'You draw 2 cards at the start of your turn, or 5 if your hand is empty.',
      'Play up to 3 cards: open a stall, put a card in your bank, or play it for its effect.',
      'You choose how to pay: from your bank, your stalls or your decorations. There is no change, and cards in hand are never used.',
      'If you have nothing on the table, you pay nothing.',
      'Shutters Down can be played at any time a card is used against you, and does not use up a play.',
      'Travelling and wandering stalls can move between districts for free on your turn.',
      'If a decorated district is broken up, its decorations go to its owner\'s bank.',
      'End your turn with 7 cards or fewer. Extra cards are discarded.',
    ].map((t) => h('li', {}, t))),
    h('table', {}, h('tbody', {}, E.COLORS.map((k) => h('tr', {},
      h('td', {}, h('span', { class: 'chip', style: `background:var(--${k})` }, icon(k))), h('td', {}, DISTRICTS[k].name),
      h('td', {}, plural(E.sizeOf(k), 'stall')), h('td', {}, DISTRICTS[k].dues.join(' · ')))))));
}

function game() {
  const need = needsMe(view);
  return h('div', { class: 'game' },
    h('div', { class: 'table' },
      side(foe(), false),
      middle(),
      side(me(), true)),
    handBar(need),
    drawSheet(need));
}

function middle() {
  const top = view.discard.at(-1);
  return h('section', { class: 'middle', 'aria-label': 'Table' },
    h('div', { class: 'pile' }, h('div', { class: 'card small back' }, h('b', {}, String(view.deckCount))), h('small', {}, 'Deck')),
    h('div', { class: 'pile' }, top != null ? cardEl(top, { small: true }) : h('div', { class: 'card small empty' }), h('small', {}, 'Discard')),
    h('button', { type: 'button', class: 'log', onclick: () => open(logSheet), 'aria-label': 'Game log' },
      view.log.slice(-3).map((t) => h('span', {}, t))));
}

function side(p, mine) {
  const active = view.phase !== 'over' && view.players[view.turn] === p;
  const bank = [...p.bank].sort((a, b) => CARDS[b].value - CARDS[a].value);
  return h('section', { class: `side ${mine ? 'mine' : 'theirs'}${active ? ' active' : ''}` },
    h('header', {},
      h('h2', {}, mine ? 'You' : p.name),
      !mine && h('span', { class: 'stat' }, plural(p.handCount, 'card')),
      h('button', { type: 'button', class: 'stat bank', onclick: () => open(() => bankSheet(p, mine, bank)) }, icon('coin'), `Bank ${E.sum(p.bank)}`),
      h('span', { class: 'goal', role: 'img', 'aria-label': `${E.fullCount(p)} of 3 districts complete` },
        [0, 1, 2].map((i) => h('i', { class: i < E.fullCount(p) ? 'lit' : '' })))),
    h('div', { class: 'sets' }, p.sets.length ? p.sets.map((s) => setEl(s, mine)) : h('p', { class: 'none' }, mine ? 'Your stalls will appear here.' : 'No stalls yet.')));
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
  if (net.status !== 'online') text = net.note ?? (role === 'host' ? `${foe().name} is disconnected. Waiting for them to return…` : 'Reconnecting…');
  else if (view.phase === 'over') text = 'Game over';
  else if (need === 'respond') text = 'A card was played against you';
  else if (view.phase === 'respond') text = `Waiting for ${foe().name} to respond…`;
  else if (need === 'discard') text = 'Too many cards in hand';
  else if (need === 'play') text = left ? `Your turn: ${plural(left, 'play')} left` : 'No plays left. End your turn.';
  else text = `${foe().name}'s turn`;
  const order = { stall: 0, dues: 1, action: 2, coin: 3 };
  const hand = [...me().hand].sort((a, b) => order[CARDS[a].type] - order[CARDS[b].type] || a - b);
  return h('section', { class: 'handbar', 'aria-label': 'Your hand' },
    h('div', { class: `status${net.status !== 'online' ? ' offline' : ''}` },
      h('p', { role: 'status' }, text),
      peeking && need !== 'play' && btn('Continue', () => { peeking = false; render(); }, 'primary'),
      need === 'play' && btn('End turn', () => send({ t: 'end' }), left ? '' : 'primary'),
      btn('Menu', () => open(menuSheet), 'quiet')),
    h('div', { class: 'hand' }, hand.length
      ? hand.map((id) => cardEl(id, { onclick: () => open(() => handSheet(id)) }))
      : h('p', { class: 'none' }, 'Your hand is empty. You draw 5 next turn.')));
}

// ---------- sheets ----------

function open(draw) { sheet = draw; render(); document.querySelector('.sheet')?.focus(); }
function close() { sheet = null; render(); }

function drawSheet(need) {
  if (sheet) return frame(sheet(), close);
  if (peeking) return null;
  const aside = () => { peeking = true; render(); };
  if (view.phase === 'over') return frame(overSheet(), aside);
  if (need === 'respond') return frame(respondSheet(), aside, 'See table');
  if (need === 'discard') return frame(discardSheet(), aside, 'See table');
  return null;
}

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
      districtBtn(k, `Collect ${E.bestDues(me(), k) * 2 ** n} for ${DISTRICTS[k].name}${n ? ` with ${n === 1 ? 'Rush Hour' : '2 Rush Hours'}` : ''}`, () => act({ color: k, rush: rush.slice(0, n) }))));
  }
  const theirs = E.takeable(foe());
  switch (c.kind) {
    case 'delivery': return btn('Draw 2 cards', () => act(), 'primary');
    case 'debt': return btn('Ask for 5', () => act(), 'primary');
    case 'festival': return btn('Ask for 2', () => act(), 'primary');
    case 'pinch':
      if (!theirs.length) return note(`${foe().name} has no stall you can take.`);
      return btn('Choose a stall to take', () => open(() => pickSheet('Take which stall?', foe(), theirs, (x) => act({ theirs: x }))), 'primary');
    case 'swap': {
      const mine = E.tradeable(me());
      if (!theirs.length || !mine.length) return note('You both need a stall that can be traded.');
      return btn('Choose stalls to trade', () => open(() => pickSheet('Take which stall?', foe(), theirs, (x) =>
        open(() => pickSheet(`Give which stall for ${E.cardLabel(x)}?`, me(), mine, (y) => act({ theirs: x, mine: y }))))), 'primary');
    }
    case 'takeover': {
      const sets = foe().sets.filter(E.isFull);
      if (!sets.length) return note(`${foe().name} has no complete district.`);
      return sets.map((s) => districtBtn(s.color, `Take ${DISTRICTS[s.color].name}`, () => act({ set: s.id })));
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

function pickSheet(heading, owner, ids, done) {
  const color = (id) => owner.sets.find((s) => s.cards.includes(id)).color;
  return [h('h2', {}, heading), h('div', { class: 'grid' }, ids.map((id) => cardEl(id, { as: color(id), onclick: () => done(id) })))];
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
  h('p', { class: 'fine' }, 'You can leave and come back: the game is saved on the device that created it.'), btn('Leave game', leave)];

// A grid where several cards can be chosen. Selection lives in the DOM only.
function multiPick(ids, colorOf, onchange) {
  const chosen = new Set();
  const grid = h('div', { class: 'grid' });
  for (const id of ids) {
    const el = cardEl(id, { as: colorOf(id), selected: false, onclick: () => {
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
  const kids = [h('h2', {}, q.text)];
  const block = me().hand.some((id) => CARDS[id].kind === 'shutter') && btn('Play Shutters Down', () => send({ t: 'block' }), 'warn');
  if (q.blocked) {
    return [h('h2', {}, `${foe().name} played Shutters Down`), h('p', {}, 'Your card is cancelled unless you cancel theirs.'),
      block, btn('Let it go', () => send({ t: 'accept' }), 'primary')];
  }
  if (q.actor === view.me) return kids;
  if (q.kind !== 'pay') {
    const ids = q.kind === 'takeover' ? me().sets.find((s) => s.id === q.set).cards : [q.theirs];
    const color = (id) => view.players.flatMap((p) => p.sets).find((s) => s.cards.includes(id)).color;
    const show = (label, list) => [h('p', { class: 'fine' }, label), h('div', { class: 'grid' }, list.map((id) => cardEl(id, { as: color(id), small: true })))];
    return [...kids, show('You lose', ids), q.kind === 'swap' && show('You get', [q.mine]), block, btn('Accept', () => send({ t: 'accept' }), 'primary')];
  }
  const all = E.payable(me());
  if (!all.length) return [...kids, h('p', {}, 'You have nothing on the table, so you pay nothing.'), block, btn('OK', () => send({ t: 'accept', cards: [] }), 'primary')];
  if (E.sum(all) <= q.amount) {
    return [...kids, h('p', {}, `Everything you have on the table is worth ${E.sum(all)}, so it all goes.`), block, btn('Pay everything', () => send({ t: 'accept', cards: all }), 'primary')];
  }
  let picked = [];
  const pay = btn('', () => send({ t: 'accept', cards: picked }), 'primary', true);
  const update = (chosen) => {
    picked = [...chosen];
    const total = E.sum(picked);
    pay.disabled = total < q.amount;
    pay.textContent = total < q.amount ? `Chosen ${total} of ${q.amount}` : total > q.amount ? `Pay ${total} (${total - q.amount} too much)` : `Pay ${total}`;
  };
  update(new Set());
  const bank = all.filter((id) => me().bank.includes(id)).sort((a, b) => CARDS[a].value - CARDS[b].value);
  const rest = all.filter((id) => !me().bank.includes(id));
  return [...kids, h('p', {}, 'Choose what to pay with. You get no change.'),
    multiPick([...bank, ...rest], (id) => me().sets.find((s) => s.cards.includes(id))?.color, update), pay, block];
}

function discardSheet() {
  const n = me().hand.length - E.HAND_LIMIT;
  let picked = [];
  const go = btn('', () => send({ t: 'discard', cards: picked }), 'primary', true);
  const update = (chosen) => { picked = [...chosen]; go.disabled = picked.length !== n; go.textContent = `Discard ${picked.length} of ${n}`; };
  update(new Set());
  return [h('h2', {}, `Discard ${plural(n, 'card')}`), h('p', {}, 'You can keep 7.'), multiPick(me().hand, () => undefined, update), go];
}

function overSheet() {
  const won = view.winner === view.me;
  return [h('div', { class: 'win' }, h('img', { src: 'icon.svg', alt: '', width: 80, height: 80 }), h('h2', {}, won ? 'You win!' : `${foe().name} wins`),
    h('p', {}, won ? 'Three districts are lit up in your name.' : 'They completed three districts first.')),
  btn('Play again', () => send({ t: 'rematch' }), 'primary'), btn('Leave game', () => { forget(role); leave(); })];
}

// ---------- start ----------

const last = tab.get();
const resume = last && savedGame(last);
if (!window.Peer) app.replaceChildren(h('p', { class: 'home' }, 'The connection library failed to load. Reload the page.'));
else if (resume) start(last, { resume });
else render();
window.addEventListener('hashchange', () => { if (!session) render(); });
