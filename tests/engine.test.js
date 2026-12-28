// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';

const { CARDS } = E;
const find = (fn, skip = 0) => CARDS.filter(fn)[skip].id;
const kind = (k, skip) => find((c) => c.kind === k, skip);
const stall = (color, skip) => find((c) => c.type === 'stall' && !c.wild && c.colors[0] === color, skip);
const coin = (v, skip) => find((c) => c.type === 'coin' && c.value === v, skip);
const wild = (a, b) => find((c) => c.wild && !c.any && c.colors.includes(a) && c.colors.includes(b));

let setId = 1000;
const set = (color, cards, more = {}) => ({ id: setId++, color, cards, lantern: null, stage: null, ...more });
const full = (color) => set(color, E.DISTRICTS[color].stalls.map((_, i) => stall(color, i)));

// Player 0 to move, with exactly the given cards; the rest go in the deck.
function table(a = {}, b = {}) {
  const s = E.newGame(['Ana', 'Bo'], 0);
  s.players = [a, b].map((p, i) => ({ name: ['Ana', 'Bo'][i], hand: [], bank: [], sets: [], ...p }));
  const used = new Set(allCards({ ...s, deck: [], discard: [] }));
  s.deck = CARDS.map((c) => c.id).filter((id) => !used.has(id));
  return s;
}
const allCards = (s) => [...s.deck, ...s.discard, ...s.players.flatMap((p) => [...p.hand, ...p.bank, ...p.sets.flatMap((x) => [...x.cards, ...E.extras(x)])])];
const go = (s, me, a) => E.apply(s, me, { v: s.v, ...a });

test('deck has 107 cards and the opening deal is 5 + 2', () => {
  assert.equal(CARDS.length, 107);
  const s = E.newGame(['Ana', 'Bo'], 1);
  assert.equal(s.players[0].hand.length, 5);
  assert.equal(s.players[1].hand.length, 7);
});

test('a view hides the rival hand and the deck', () => {
  const v = E.viewFor(E.newGame(['Ana', 'Bo'], 0), 0);
  assert.equal(v.players[1].hand, null);
  assert.equal(v.players[1].handCount, 5);
  assert.equal(v.deck, undefined);
});

test('only three plays per turn, and stalls cannot be banked', () => {
  let s = table({ hand: [coin(1), coin(1, 1), coin(1, 2), coin(1, 3), stall('tea')] });
  assert.throws(() => go(s, 0, { t: 'bank', card: stall('tea') }), /bank/);
  for (let i = 0; i < 3; i++) s = go(s, 0, { t: 'bank', card: coin(1, i) });
  assert.throws(() => go(s, 0, { t: 'bank', card: coin(1, 3) }), /3 plays/);
});

test('dues double with Rush Hour, and payment goes to the right places', () => {
  const dues = find((c) => c.type === 'dues' && c.colors.includes('moon') && !c.any);
  let s = table({ hand: [dues, kind('rush')], sets: [full('moon')] }, { bank: [coin(10)], sets: [set('spice', [stall('spice'), stall('spice', 1)])] });
  s = go(s, 0, { t: 'act', card: dues, color: 'moon', rush: [kind('rush')] });
  assert.equal(s.pending.amount, 14);
  assert.equal(s.plays, 2);
  assert.throws(() => go(s, 1, { t: 'accept', cards: [coin(10)] }), /not enough/);
  s = go(s, 1, { t: 'accept', cards: [coin(10), stall('spice'), stall('spice', 1)] });
  assert.deepEqual(s.players[0].bank, [coin(10)]);
  assert.equal(s.players[0].sets.find((x) => x.color === 'spice').cards.length, 2);
  assert.equal(s.players[1].sets.length, 0);
});

test('Shutters Down cancels, and a second one cancels the first', () => {
  const start = table({ hand: [kind('debt'), kind('shutter')] }, { hand: [kind('shutter', 1)], bank: [coin(5)] });
  let s = go(start, 0, { t: 'act', card: kind('debt') });
  s = go(s, 1, { t: 'block' });
  assert.equal(s.pending.waiting, 0);
  const cancelled = go(s, 0, { t: 'accept' });
  assert.deepEqual(cancelled.players[1].bank, [coin(5)]);
  s = go(s, 0, { t: 'block' });
  s = go(s, 1, { t: 'accept', cards: [coin(5)] });
  assert.deepEqual(s.players[0].bank, [coin(5)]);
  assert.equal(s.plays, 1);
});

test('Light Fingers and Trade Places cannot touch complete districts', () => {
  const s = table({ hand: [kind('pinch'), kind('swap')], sets: [set('gem', [stall('gem')])] }, { sets: [full('tea'), set('silk', [stall('silk')])] });
  assert.throws(() => go(s, 0, { t: 'act', card: kind('pinch'), theirs: stall('tea') }), /can't take/);
  let r = go(s, 0, { t: 'act', card: kind('swap'), mine: stall('gem'), theirs: stall('silk') });
  r = go(r, 1, { t: 'accept' });
  assert.deepEqual(r.players[0].sets.map((x) => x.color), ['silk']);
  assert.deepEqual(r.players[1].sets.map((x) => x.color).sort(), ['gem', 'tea']);
});

test('Takeover brings the decorations along and can win the game', () => {
  const mine = [full('tea'), full('wick')];
  const theirs = { ...full('gem'), lantern: kind('lantern'), stage: kind('stage') };
  let s = table({ hand: [kind('takeover')], sets: mine }, { sets: [theirs] });
  s = go(s, 0, { t: 'act', card: kind('takeover'), set: theirs.id });
  s = go(s, 1, { t: 'accept' });
  assert.equal(E.duesOf(s.players[0].sets[2]), 14);
  assert.equal(s.winner, 0);
  assert.throws(() => go(s, 0, { t: 'end' }), /over/);
});

test('decorations need a complete district, lanterns first, no service districts', () => {
  let s = table({ hand: [kind('stage'), kind('lantern')], sets: [full('noodle'), full('ferry')] });
  const [noodle, ferry] = s.players[0].sets;
  assert.throws(() => go(s, 0, { t: 'act', card: kind('stage'), set: noodle.id }));
  assert.throws(() => go(s, 0, { t: 'act', card: kind('lantern'), set: ferry.id }));
  s = go(s, 0, { t: 'act', card: kind('lantern'), set: noodle.id });
  s = go(s, 0, { t: 'act', card: kind('stage'), set: noodle.id });
  assert.equal(E.duesOf(s.players[0].sets[0]), 11);
});

test('paying a stall out of a decorated district sends the decoration to the bank', () => {
  let s = table({ hand: [kind('festival')] }, { sets: [{ ...full('spice'), lantern: kind('lantern') }] });
  s = go(s, 0, { t: 'act', card: kind('festival') });
  s = go(s, 1, { t: 'accept', cards: [stall('spice')] });
  assert.deepEqual(s.players[1].bank, [kind('lantern')]);
});

test('travelling stalls move for free; wandering stalls alone are not a district', () => {
  const w = wild('petal', 'spice');
  let s = table({ sets: [set('petal', [w])] });
  s = go(s, 0, { t: 'move', card: w, color: 'spice' });
  assert.equal(s.plays, 0);
  assert.equal(s.players[0].sets[0].color, 'spice');
  const any = CARDS.filter((c) => c.any && c.type === 'stall').map((c) => c.id);
  assert.equal(E.isFull(set('tea', any)), false);
  assert.equal(E.duesOf(set('tea', any)), 0);
});

test('over seven cards must be discarded, and an empty hand draws five', () => {
  const hand = CARDS.filter((c) => c.type === 'coin').slice(0, 9).map((c) => c.id);
  let s = go(table({ hand }), 0, { t: 'end' });
  assert.equal(s.phase, 'discard');
  s = go(s, 0, { t: 'discard', cards: hand.slice(0, 2) });
  assert.equal(s.players[0].hand.length, 7);
  assert.equal(s.turn, 1);
  assert.equal(s.players[1].hand.length, 5);
});

test('hostile or stale messages are refused', () => {
  const s = table({ hand: [coin(1)] });
  for (const a of [null, 'x', { t: 'bank', card: '__proto__' }, { t: 'bank', card: 999 }, { t: 'zzz', card: coin(1) }, { t: 'act', card: coin(1) }]) {
    assert.throws(() => E.apply(s, 0, a && typeof a === 'object' ? { v: s.v, ...a } : a));
  }
  assert.throws(() => E.apply(s, 0, { v: s.v - 1, t: 'end' }), /changed/);
  assert.throws(() => go(s, 1, { t: 'end' }), /not your turn/);
});

test('2000 random games: no lost cards, no crashes, and games finish', () => {
  const pick = (l) => l[Math.floor(Math.random() * l.length)];
  let finished = 0, turns = 0;
  for (let g = 0; g < 2000; g++) {
    let s = E.newGame(['Ana', 'Bo']);
    for (let step = 0; step < 3000 && s.phase !== 'over'; step++) {
      const me = s.phase === 'respond' ? s.pending.waiting : s.turn;
      const moves = options(s, me, pick);
      assert.ok(moves.length, 'player is never stuck');
      const before = s.turn;
      s = go(s, me, pick(moves));
      if (s.turn !== before) turns++;
      const ids = allCards(s);
      assert.equal(ids.length, 107);
      assert.equal(new Set(ids).size, 107);
      for (const p of s.players) for (const x of p.sets) {
        assert.ok(x.cards.length <= E.sizeOf(x.color));
        assert.ok(x.cards.every((id) => CARDS[id].colors.includes(x.color)));
        assert.ok(E.isFull(x) || !E.extras(x).length);
      }
    }
    if (s.phase === 'over') finished++;
  }
  console.log(`finished ${finished}/2000, average ${(turns / 2000).toFixed(1)} turns`);
  assert.equal(finished, 2000);
});

// Every move here must be legal: go() throws otherwise.
function options(s, me, pick) {
  const p = s.players[me], foe = s.players[1 - me], out = [];
  if (s.phase === 'respond') {
    if (p.hand.some((id) => CARDS[id].kind === 'shutter')) out.push({ t: 'block' });
    const cards = [];
    if (s.pending.kind === 'pay' && !s.pending.blocked) {
      for (const id of E.payable(p).sort(() => Math.random() - 0.5)) if (E.sum(cards) < s.pending.amount) cards.push(id);
    }
    return [...out, { t: 'accept', cards }];
  }
  if (s.phase === 'discard') return [{ t: 'discard', cards: p.hand.slice(E.HAND_LIMIT) }];
  if (s.plays >= 3 || !p.hand.length) return [{ t: 'end' }];
  if (Math.random() < 0.05) out.push({ t: 'end' });
  for (const id of p.hand) {
    const c = CARDS[id];
    if (c.type === 'stall') { out.push({ t: 'stall', card: id, color: pick(c.colors) }); continue; }
    out.push({ t: 'bank', card: id });
    const act = (x) => out.push({ t: 'act', card: id, ...x });
    if (c.type === 'dues') for (const color of c.colors) if (E.bestDues(p, color)) act({ color });
    if (['delivery', 'debt', 'festival'].includes(c.kind)) act({});
    const theirs = E.takeable(foe), mine = E.tradeable(p);
    if (c.kind === 'pinch' && theirs.length) act({ theirs: pick(theirs) });
    if (c.kind === 'swap' && theirs.length && mine.length) act({ theirs: pick(theirs), mine: pick(mine) });
    if (c.kind === 'takeover') for (const x of foe.sets.filter(E.isFull)) act({ set: x.id });
    if (['lantern', 'stage'].includes(c.kind)) for (const x of p.sets) if (E.canDecorate(x, c.kind)) act({ set: x.id });
  }
  for (const x of p.sets) if (!E.extras(x).length) for (const id of x.cards) {
    const c = CARDS[id];
    if (c.wild && Math.random() < 0.1) out.push({ t: 'move', card: id, color: pick(c.colors.filter((k) => k !== x.color)) });
  }
  return out;
}
