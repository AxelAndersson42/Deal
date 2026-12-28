// Lantern Row: game rules. No DOM and no networking, so it also runs in Node for tests.
// The state only stores card ids; CARDS[id] describes what a card is.

export const HAND_LIMIT = 7;
export const PLAYS_PER_TURN = 3;
export const SETS_TO_WIN = 3;
export const MAX_PLAYERS = 5;

// dues[n-1] is what you charge with n stalls. `service` districts can't be decorated.
export const DISTRICTS = {
  tea:    { name: 'Tea Steps',    dues: [1, 3],       value: 1, stalls: ['Jasmine Kettle', 'The Last Cup'] },
  noodle: { name: 'Noodle Lane',  dues: [1, 2, 4],    value: 1, stalls: ['Slurp & Sons', 'Midnight Broth', 'Dumpling Cart'] },
  petal:  { name: 'Petal Court',  dues: [1, 3, 5],    value: 2, stalls: ['Fern & Thistle', 'Paper Peonies', 'The Bee Lady'] },
  tinker: { name: 'Tinker Alley', dues: [2, 3, 5],    value: 2, stalls: ['Clockwork Birds', 'Odd Springs', 'Kite Repairs'] },
  spice:  { name: 'Spice Corner', dues: [2, 4, 6],    value: 3, stalls: ['Red Pepper Pete', 'Saffron Scales', 'Clove Hitch'] },
  silk:   { name: 'Silk Arcade',  dues: [1, 3, 5, 7], value: 3, stalls: ['Loose Threads', 'Button Bay', 'Moth & Mulberry', 'Ribbon Weigher'] },
  gem:    { name: 'Gem Gallery',  dues: [2, 5, 7],    value: 4, stalls: ['Sea Glass Sid', 'The Jade Drawer', 'Uncut'] },
  moon:   { name: 'Moon Pier',    dues: [3, 7],       value: 4, stalls: ['Stargazer Deck', 'The Silver Barge'] },
  ferry:  { name: 'Ferry Docks',  dues: [1, 2, 4, 5], value: 2, service: true, stalls: ['Dawn Ferry', 'Reed Ferry', 'Fog Ferry', 'Late Ferry'] },
  wick:   { name: 'Well & Wick',  dues: [2, 3],       value: 2, service: true, stalls: ['The Old Well', 'Lamp Oil Shed'] },
};
export const COLORS = Object.keys(DISTRICTS);
export const sizeOf = (color) => DISTRICTS[color].dues.length;

export const ACTIONS = {
  takeover: { name: 'Takeover',        value: 5, count: 2,  text: 'Take a complete district from another player, decorations included.' },
  shutter:  { name: 'Shutters Down',   value: 4, count: 4,  text: 'Keep this in hand. Cancels a card played against you, even another Shutters Down. Free to use.' },
  pinch:    { name: 'Light Fingers',   value: 3, count: 3,  text: 'Take one stall that is not part of a complete district.' },
  swap:     { name: 'Trade Places',    value: 3, count: 3,  text: 'Swap one of your stalls for one of theirs. Theirs can\'t be from a complete district.' },
  debt:     { name: 'Old Tab',         value: 3, count: 3,  text: 'One player settles an old tab: they pay you 5.' },
  festival: { name: 'Festival Night',  value: 2, count: 3,  text: 'You are throwing a party. Everyone else chips in 2.' },
  delivery: { name: 'Fresh Delivery',  value: 1, count: 9,  text: 'Draw 2 more cards.' },
  lantern:  { name: 'String Lanterns', value: 3, count: 3,  text: 'Decorate a complete district: +3 dues. Not for Ferry Docks or Well & Wick.' },
  stage:    { name: 'Music Stage',     value: 4, count: 2,  text: 'Add to a district that already has lanterns: +4 dues.' },
  rush:     { name: 'Rush Hour',       value: 1, count: 2,  text: 'Play together with a dues card to double it. Uses one play of its own.' },
};
export const LANTERN_BONUS = 3;
export const STAGE_BONUS = 4;

export const CARDS = buildCards();

function buildCards() {
  const cards = [];
  const add = (card, n = 1) => { for (let i = 0; i < n; i++) cards.push(Object.freeze({ id: cards.length, ...card })); };
  for (const [color, d] of Object.entries(DISTRICTS)) {
    for (const name of d.stalls) add({ type: 'stall', colors: [color], name, value: d.value });
  }
  const wild = (a, b, value, n = 1) => add({ type: 'stall', wild: true, colors: [a, b], name: 'Travelling Stall', value }, n);
  wild('petal', 'spice', 2, 2);
  wild('tinker', 'silk', 3, 2);
  wild('moon', 'tea', 3);
  wild('noodle', 'spice', 2);
  wild('noodle', 'gem', 3);
  wild('gem', 'ferry', 3);
  wild('ferry', 'wick', 2);
  add({ type: 'stall', wild: true, any: true, colors: COLORS, name: 'Wandering Stall', value: 0 }, 2);
  for (const [value, n] of [[1, 6], [2, 5], [3, 4], [4, 2], [5, 2], [10, 1]]) add({ type: 'coin', name: 'Coins', value }, n);
  for (const [kind, a] of Object.entries(ACTIONS)) add({ type: 'action', kind, name: a.name, value: a.value }, a.count);
  for (const colors of [['tea', 'moon'], ['noodle', 'spice'], ['petal', 'gem'], ['tinker', 'silk'], ['ferry', 'wick']]) {
    add({ type: 'dues', colors, name: 'Collect Dues', value: 1 }, 2);
  }
  add({ type: 'dues', any: true, colors: COLORS, name: 'Collect Any Dues', value: 3 }, 3);
  return Object.freeze(cards);
}

// ---------- questions about a table (used by the UI as well) ----------

export const sum = (ids) => ids.reduce((t, id) => t + CARDS[id].value, 0);
const hasFixed = (set) => set.cards.some((id) => !CARDS[id].any);
export const isFull = (set) => set.cards.length >= sizeOf(set.color) && hasFixed(set);
export const fullCount = (p) => p.sets.filter(isFull).length;
export const extras = (set) => [set.lantern, set.stage].filter((id) => id != null);

export function duesOf(set) {
  if (!hasFixed(set)) return 0; // wandering stalls alone can't charge
  let total = DISTRICTS[set.color].dues[Math.min(set.cards.length, sizeOf(set.color)) - 1];
  if (set.lantern != null) total += LANTERN_BONUS;
  if (set.stage != null) total += STAGE_BONUS;
  return total;
}
export const bestDues = (p, color) => Math.max(0, ...p.sets.filter((s) => s.color === color).map(duesOf));

export const payable = (p) =>
  [...p.bank, ...p.sets.flatMap((s) => [...s.cards, ...extras(s)])].filter((id) => CARDS[id].value > 0);
export const takeable = (p) => p.sets.filter((s) => !isFull(s)).flatMap((s) => s.cards);
export const tradeable = (p) => p.sets.filter((s) => !extras(s).length).flatMap((s) => s.cards);
export const canDecorate = (set, kind) =>
  isFull(set) && !DISTRICTS[set.color].service &&
  (kind === 'lantern' ? set.lantern == null : set.lantern != null && set.stage == null);

// ---------- state ----------

const rnd = (n) => {
  if (!globalThis.crypto) return Math.floor(Math.random() * n);
  const limit = Math.floor(2 ** 32 / n) * n;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return buf[0] % n;
};
function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function newGame(names, first = rnd(names.length), v = 0) {
  const s = {
    v, turn: first, plays: 0, phase: 'play', pending: null, winner: null, votes: {}, nextSet: 1, log: [],
    deck: shuffle(CARDS.map((c) => c.id)), discard: [],
    players: names.map((name) => ({ name, out: false, hand: [], bank: [], sets: [] })),
  };
  s.players.forEach((_, i) => draw(s, i, 5));
  startTurn(s, first);
  return s;
}

// ---------- questions about the players ----------

export const others = (s, me) => s.players.map((_, i) => i).filter((i) => i !== me && !s.players[i].out);
const nextPlayer = (s, i) => {
  do i = (i + 1) % s.players.length; while (s.players[i].out);
  return i;
};
// Three complete districts let the others say that you won. Until all do, play goes on.
// Nobody is told about it or about the votes: the players have to notice for themselves.
export const canWin = (s, i) => !s.players[i].out && fullCount(s.players[i]) >= SETS_TO_WIN;
export const votesFor = (s, i) => s.votes[i] ?? [];
// The part of a played card that player `me` has to answer now.
export const askOf = (s, me) => s.pending?.asks.find((x) => !x.done && x.waiting === me);

// What player `me` is allowed to see.
export function viewFor(s, me) {
  const { deck, players, votes, ...open } = s;
  return structuredClone({
    ...open, me, deckCount: deck.length,
    votes: Object.fromEntries(Object.entries(votes).filter(([, by]) => by.includes(me)).map(([to]) => [to, [me]])),
    players: players.map((p, i) => ({ ...p, hand: i === me ? p.hand : null, handCount: p.hand.length })),
  });
}

const fail = (msg) => { throw new Error(msg); };
const say = (s, text) => { s.log.push(text); if (s.log.length > 60) s.log.shift(); };
export const cardLabel = (id) => {
  const c = CARDS[id];
  return c.type === 'coin' ? `${c.value} in coins` : c.name;
};
const listCards = (ids) => ids.map(cardLabel).join(', ');

function draw(s, i, n) {
  while (n-- > 0) {
    if (!s.deck.length) {
      if (!s.discard.length) return;
      s.deck = shuffle(s.discard);
      s.discard = [];
    }
    s.players[i].hand.push(s.deck.pop());
  }
}

function startTurn(s, i) {
  s.turn = i;
  s.plays = 0;
  s.phase = 'play';
  // Every card has been played and nobody can move: put the banks back into play.
  if (!s.deck.length && !s.discard.length && s.players.every((p) => !p.hand.length)) {
    s.deck = shuffle(s.players.flatMap((p) => p.bank.splice(0)));
    say(s, 'The cards have run out. All banks are shuffled into a new deck.');
  }
  const n = s.players[i].hand.length ? 2 : 5;
  draw(s, i, n);
  say(s, `${s.players[i].name} starts a turn.`);
}

function placeStall(s, p, id, color) {
  p.sets.push({ id: s.nextSet++, color, cards: [id], lantern: null, stage: null });
  tidy(s, p);
}

// Regroup unfinished sets of a colour and move decorations off broken sets into the bank.
function tidy(s, p) {
  for (const set of p.sets) {
    if (!isFull(set)) { p.bank.push(...extras(set)); set.lantern = set.stage = null; }
    if (set.stage != null && set.lantern == null) { p.bank.push(set.stage); set.stage = null; }
  }
  for (const color of COLORS) {
    const open = p.sets.filter((x) => x.color === color && !isFull(x));
    if (!open.length) continue;
    const pool = open.flatMap((x) => x.cards).sort((a, b) => !!CARDS[a].any - !!CARDS[b].any);
    for (const set of open) set.cards = pool.splice(0, sizeOf(color));
  }
  p.sets = p.sets.filter((x) => x.cards.length);
}

// Lift a card off a player's table. Returns its colour if it was a stall.
function lift(p, id) {
  const b = p.bank.indexOf(id);
  if (b >= 0) { p.bank.splice(b, 1); return null; }
  for (const set of p.sets) {
    const i = set.cards.indexOf(id);
    if (i >= 0) { set.cards.splice(i, 1); return set.color; }
    if (set.lantern === id) { set.lantern = null; return null; }
    if (set.stage === id) { set.stage = null; return null; }
  }
  return fail('That card is not on the table.');
}

function transfer(s, from, to, ids) {
  const moved = ids.map((id) => [id, lift(from, id)]);
  tidy(s, from);
  for (const [id, color] of moved) {
    if (color) placeStall(s, to, id, color);
    else to.bank.push(id);
  }
}

function checkWin(s) {
  s.players.forEach((p, i) => {
    if (!canWin(s, i)) { delete s.votes[i]; return; }
    if (s.phase !== 'over' && others(s, i).every((x) => votesFor(s, i).includes(x))) finish(s, i, `Everyone agrees: ${p.name} wins!`);
  });
}

function finish(s, winner, text) {
  s.winner = winner;
  s.phase = 'over';
  s.pending = null;
  say(s, text);
}

// Returns a new state, or throws an Error with a message for the player.
export function apply(state, me, a) {
  if (!a || typeof a !== 'object') fail('Unknown move.');
  const s = structuredClone(state);
  if (s.phase === 'over') fail('The game is over.');
  if (s.players[me].out) fail('You are no longer in this game.');
  // Several players can answer or vote at the same time, so those moves don't need the newest version.
  if (a.t === 'concede') concede(s, me, a);
  else if (s.phase === 'respond') respond(s, me, a);
  else {
    if (a.v !== state.v) fail('The table changed. Try that again.');
    if (s.turn !== me) fail("It's not your turn.");
    if (s.phase === 'discard') discardDown(s, me, a);
    else takeTurn(s, me, a);
  }
  checkWin(s);
  s.v++;
  return s;
}

function concede(s, me, a) {
  if (!Number.isInteger(a.to) || !others(s, me).includes(a.to) || !canWin(s, a.to)) fail('That player does not have three complete districts.');
  if (votesFor(s, a.to).includes(me)) fail('You already said that.');
  s.votes[a.to] = [...votesFor(s, a.to), me];
}

// Take a player who left out of the game. Their cards go to the discard pile.
export function dropPlayer(state, i) {
  const s = structuredClone(state);
  const p = s.players[i];
  if (!p || p.out || s.phase === 'over') return s;
  s.discard.push(...p.hand, ...p.bank, ...p.sets.flatMap((x) => [...x.cards, ...extras(x)]));
  Object.assign(p, { out: true, hand: [], bank: [], sets: [] });
  say(s, `${p.name} is out of the game.`);
  for (const k of Object.keys(s.votes)) s.votes[k] = s.votes[k].filter((x) => x !== i);
  const left = others(s, i);
  if (left.length === 1) finish(s, left[0], `${s.players[left[0]].name} is the last one left.`);
  else if (s.turn === i) {
    s.pending = null;
    startTurn(s, nextPlayer(s, i));
  } else if (s.pending) {
    for (const x of s.pending.asks) if (x.target === i) x.done = true;
    settle(s);
  }
  checkWin(s);
  s.v++;
  return s;
}

function takeTurn(s, me, a) {
  const p = s.players[me];

  if (a.t === 'end') {
    if (p.hand.length > HAND_LIMIT) s.phase = 'discard';
    else startTurn(s, nextPlayer(s, me));
    return;
  }

  const card = CARDS[a.card] ?? fail('Unknown card.');

  if (a.t === 'move') {
    const set = p.sets.find((x) => x.cards.includes(card.id)) ?? fail('That stall is not on your table.');
    if (!card.wild || !card.colors.includes(a.color) || a.color === set.color) fail("That stall can't move there.");
    if (extras(set).length) fail("A decorated district can't be split up.");
    lift(p, card.id);
    placeStall(s, p, card.id, a.color);
    say(s, `${p.name} moves a ${card.name} to ${DISTRICTS[a.color].name}.`);
    return;
  }

  // Everything else spends cards from the hand.
  const spend = (id) => {
    const i = p.hand.indexOf(id);
    if (i < 0) fail('That card is not in your hand.');
    if (s.plays >= PLAYS_PER_TURN) fail('You have used all 3 plays.');
    p.hand.splice(i, 1);
    s.plays++;
  };
  spend(card.id);

  if (a.t === 'bank') {
    if (card.type === 'stall') fail("Stalls can't go in the bank.");
    p.bank.push(card.id);
    say(s, `${p.name} banks ${card.type === 'coin' ? cardLabel(card.id) : `${card.name} as ${card.value}`}.`);
    return;
  }
  if (a.t === 'stall') {
    if (card.type !== 'stall' || !card.colors.includes(a.color)) fail("That card can't go there.");
    placeStall(s, p, card.id, a.color);
    say(s, `${p.name} opens ${card.name} in ${DISTRICTS[a.color].name}.`);
    return;
  }
  if (a.t !== 'act') fail('Unknown move.');

  const rivals = others(s, me);
  const ask = (kind, targets, data, text) => {
    s.discard.push(card.id);
    s.pending = {
      id: s.v, actor: me, kind, ...data, text,
      asks: targets.map((target) => ({ target, waiting: target, blocked: false, step: 0, done: false })),
    };
    s.phase = 'respond';
    say(s, text);
  };

  const chosen = () => (rivals.includes(a.target) ? a.target : fail('Choose a player.'));
  const ownerOf = (id) => rivals.find((i) => takeable(s.players[i]).includes(id)) ?? fail("You can't take that stall.");

  if (card.type === 'dues') {
    if (!card.colors.includes(a.color)) fail("That card doesn't cover that district.");
    let amount = bestDues(p, a.color);
    if (!amount) fail('You need a stall in that district first.');
    const rush = Array.isArray(a.rush) ? a.rush : [];
    for (const id of rush) {
      if (CARDS[id]?.kind !== 'rush') fail('Only Rush Hour can double dues.');
      spend(id);
      s.discard.push(id);
      amount *= 2;
    }
    const targets = card.any ? [chosen()] : rivals;
    const whom = targets.length > 1 ? 'everyone' : s.players[targets[0]].name;
    ask('pay', targets, { amount }, `${p.name} collects ${amount} in dues for ${DISTRICTS[a.color].name} from ${whom}${rush.length ? ' at Rush Hour' : ''}.`);
    return;
  }

  switch (card.kind) {
    case 'delivery':
      s.discard.push(card.id);
      draw(s, me, 2);
      say(s, `${p.name} gets a Fresh Delivery and draws 2.`);
      return;
    case 'debt': {
      const target = chosen();
      return ask('pay', [target], { amount: 5 }, `${p.name} calls in an Old Tab: ${s.players[target].name} owes 5.`);
    }
    case 'festival':
      return ask('pay', rivals, { amount: 2 }, `${p.name} throws a Festival Night and asks for 2.`);
    case 'pinch': {
      const target = ownerOf(a.theirs);
      return ask('pinch', [target], { theirs: a.theirs }, `${p.name} uses Light Fingers to take ${cardLabel(a.theirs)} from ${s.players[target].name}.`);
    }
    case 'swap': {
      const target = ownerOf(a.theirs);
      if (!tradeable(p).includes(a.mine)) fail("You can't trade that stall.");
      return ask('swap', [target], { theirs: a.theirs, mine: a.mine }, `${p.name} trades ${cardLabel(a.mine)} for ${cardLabel(a.theirs)} from ${s.players[target].name}.`);
    }
    case 'takeover': {
      const has = (i) => s.players[i].sets.find((x) => x.id === a.set && isFull(x));
      const target = rivals.find(has) ?? fail('Pick a complete district.');
      return ask('takeover', [target], { set: a.set }, `${p.name} plays Takeover on ${s.players[target].name}'s ${DISTRICTS[has(target).color].name}.`);
    }
    case 'lantern':
    case 'stage': {
      const set = p.sets.find((x) => x.id === a.set);
      if (!set || !canDecorate(set, card.kind)) fail("You can't decorate that district.");
      set[card.kind] = card.id;
      say(s, `${p.name} adds ${card.name} to ${DISTRICTS[set.color].name}.`);
      return;
    }
    case 'rush': return fail('Play Rush Hour together with a dues card.');
    default: return fail('Keep Shutters Down until a card is played against you.');
  }
}

function respond(s, me, a) {
  const q = s.pending;
  const x = askOf(s, me) ?? fail('Waiting for the other players.');
  if (a.q !== q.id || a.target !== x.target || a.step !== x.step) fail('The table changed. Try that again.');
  const p = s.players[me];
  const actor = s.players[q.actor];
  const target = s.players[x.target];

  if (a.t === 'block') {
    const i = p.hand.findIndex((id) => CARDS[id].kind === 'shutter');
    if (i < 0) fail('You have no Shutters Down.');
    s.discard.push(...p.hand.splice(i, 1));
    x.blocked = !x.blocked;
    x.waiting = me === q.actor ? x.target : q.actor;
    x.step++;
    say(s, `${p.name} pulls the Shutters Down!`);
    return;
  }
  if (a.t !== 'accept') fail('Respond to the card first.');

  if (x.blocked) {
    say(s, `${actor.name}'s card is cancelled for ${target.name}.`);
  } else if (q.kind === 'pay') {
    const ids = Array.isArray(a.cards) ? a.cards : [];
    const all = payable(p);
    if (new Set(ids).size !== ids.length || !ids.every((id) => all.includes(id))) fail("You can't pay with that.");
    if (sum(ids) < q.amount && ids.length < all.length) fail(`That's not enough. You owe ${q.amount}.`);
    transfer(s, target, actor, ids);
    say(s, ids.length ? `${p.name} pays ${listCards(ids)}.` : `${p.name} has nothing to pay with.`);
  } else if (q.kind === 'pinch') {
    transfer(s, target, actor, [q.theirs]);
  } else if (q.kind === 'swap') {
    const theirColor = lift(target, q.theirs);
    const myColor = lift(actor, q.mine);
    tidy(s, target);
    tidy(s, actor);
    placeStall(s, actor, q.theirs, theirColor);
    placeStall(s, target, q.mine, myColor);
  } else if (q.kind === 'takeover') {
    const i = target.sets.findIndex((set) => set.id === q.set);
    actor.sets.push(...target.sets.splice(i, 1));
  }
  x.done = true;
  settle(s);
}

function settle(s) {
  if (!s.pending.asks.every((x) => x.done)) return;
  s.pending = null;
  s.phase = 'play';
}

function discardDown(s, me, a) {
  const p = s.players[me];
  const n = p.hand.length - HAND_LIMIT;
  const ids = Array.isArray(a.cards) ? a.cards : [];
  if (a.t !== 'discard') fail(`Discard ${n} first.`);
  if (ids.length !== n || new Set(ids).size !== n || !ids.every((id) => p.hand.includes(id))) fail(`Choose exactly ${n} to discard.`);
  p.hand = p.hand.filter((id) => !ids.includes(id));
  s.discard.push(...ids);
  say(s, `${p.name} discards ${n}.`);
  startTurn(s, nextPlayer(s, me));
}
