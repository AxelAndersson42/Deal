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
function table(...players) {
  const names = ['Ana', 'Bo', 'Cy', 'Di', 'Ed'].slice(0, players.length);
  const s = E.newGame(names, 0);
  s.players = players.map((p, i) => ({ name: names[i], out: false, hand: [], bank: [], sets: [], ...p }));
  const used = new Set(allCards({ ...s, deck: [], discard: [] }));
  s.deck = CARDS.map((c) => c.id).filter((id) => !used.has(id));
  return s;
}
const allCards = (s) => [...s.deck, ...s.discard, ...s.players.flatMap((p) => [...p.hand, ...p.bank, ...p.sets.flatMap((x) => [...x.cards, ...E.extras(x)])])];
const go = (s, me, a) => {
  const x = E.askOf(s, me);
  return E.apply(s, me, { v: s.v, ...(x && { q: s.pending.id, target: x.target, step: x.step }), ...a });
};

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
  let s = table({ hand: [coin(1), coin(1, 1), coin(1, 2), coin(1, 3), stall('tea')] }, {});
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
  let s = go(start, 0, { t: 'act', card: kind('debt'), target: 1 });
  s = go(s, 1, { t: 'block' });
  assert.equal(s.pending.asks[0].waiting, 0);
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

test('Takeover brings the decorations along, and the win needs the other player to say so', () => {
  const mine = [full('tea'), full('wick')];
  const theirs = { ...full('gem'), lantern: kind('lantern'), stage: kind('stage') };
  let s = table({ hand: [kind('takeover')], sets: mine }, { sets: [theirs] });
  s = go(s, 0, { t: 'act', card: kind('takeover'), set: theirs.id });
  s = go(s, 1, { t: 'accept' });
  assert.equal(E.duesOf(s.players[0].sets[2]), 14);
  assert.equal(s.winner, null);
  assert.throws(() => go(s, 0, { t: 'concede', to: 0 }));
  assert.throws(() => go(s, 0, { t: 'concede', to: 1 }));
  s = go(s, 0, { t: 'end' }); // play goes on
  s = go(s, 1, { t: 'concede', to: 0 });
  assert.equal(s.winner, 0);
  assert.throws(() => go(s, 1, { t: 'end' }), /over/);
});

test('decorations need a complete district, lanterns first, no service districts', () => {
  let s = table({ hand: [kind('stage'), kind('lantern')], sets: [full('noodle'), full('ferry')] }, {});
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
  let s = table({ sets: [set('petal', [w])] }, {});
  s = go(s, 0, { t: 'move', card: w, color: 'spice' });
  assert.equal(s.plays, 0);
  assert.equal(s.players[0].sets[0].color, 'spice');
  const any = CARDS.filter((c) => c.any && c.type === 'stall').map((c) => c.id);
  assert.equal(E.isFull(set('tea', any)), false);
  assert.equal(E.duesOf(set('tea', any)), 0);
});

test('over seven cards must be discarded, and an empty hand draws five', () => {
  const hand = CARDS.filter((c) => c.type === 'coin').slice(0, 9).map((c) => c.id);
  let s = go(table({ hand }, {}), 0, { t: 'end' });
  assert.equal(s.phase, 'discard');
  s = go(s, 0, { t: 'discard', cards: hand.slice(0, 2) });
  assert.equal(s.players[0].hand.length, 7);
  assert.equal(s.turn, 1);
  assert.equal(s.players[1].hand.length, 5);
});

test('hostile or stale messages are refused', () => {
  const s = table({ hand: [coin(1)] }, {});
  for (const a of [null, 'x', { t: 'bank', card: '__proto__' }, { t: 'bank', card: 999 }, { t: 'zzz', card: coin(1) }, { t: 'act', card: coin(1) }]) {
    assert.throws(() => E.apply(s, 0, a && typeof a === 'object' ? { v: s.v, ...a } : a));
  }
  assert.throws(() => E.apply(s, 0, { v: s.v - 1, t: 'end' }), /changed/);
  assert.throws(() => go(s, 1, { t: 'end' }), /not your turn/);
});

test('everyone pays split dues in any order, and each can block alone', () => {
  const dues = find((c) => c.type === 'dues' && c.colors.includes('moon') && !c.any);
  let s = table({ hand: [dues], sets: [full('moon')] }, { bank: [coin(10)] }, { hand: [kind('shutter')], bank: [coin(5)] }, {});
  s = go(s, 0, { t: 'act', card: dues, color: 'moon' });
  assert.equal(s.pending.asks.length, 3);
  const early = { q: s.pending.id, target: 1, step: 0, t: 'accept', cards: [coin(10)] };
  s = go(s, 3, { t: 'accept', cards: [] });
  s = go(s, 2, { t: 'block' });
  s = E.apply(s, 1, early); // chosen before the others answered: still valid
  assert.throws(() => E.apply(s, 1, early), /Waiting/);
  assert.equal(s.phase, 'respond');
  s = go(s, 0, { t: 'accept' });
  assert.equal(s.phase, 'play');
  assert.deepEqual(s.players[0].bank, [coin(10)]);
  assert.deepEqual(s.players[2].bank, [coin(5)]);
});

test('any-dues and Old Tab hit one chosen player', () => {
  const any = find((c) => c.type === 'dues' && c.any);
  const s = table({ hand: [any, kind('debt')], sets: [full('tea')] }, {}, {});
  assert.throws(() => go(s, 0, { t: 'act', card: any, color: 'tea' }), /Choose/);
  assert.throws(() => go(s, 0, { t: 'act', card: kind('debt'), target: 0 }), /Choose/);
  assert.deepEqual(go(s, 0, { t: 'act', card: any, color: 'tea', target: 2 }).pending.asks.map((x) => x.target), [2]);
});

test('all others must agree on a win, and losing a district clears their votes', () => {
  let s = table({ sets: [full('tea'), full('wick'), full('moon')] }, { hand: [kind('takeover')] }, {});
  s = go(s, 1, { t: 'concede', to: 0 });
  assert.equal(s.winner, null);
  assert.throws(() => go(s, 1, { t: 'concede', to: 0 }), /already/);
  assert.equal(go(s, 2, { t: 'concede', to: 0 }).winner, 0);
  s = go(s, 0, { t: 'end' });
  s = go(s, 1, { t: 'act', card: kind('takeover'), set: s.players[0].sets[0].id });
  s = go(s, 0, { t: 'accept' });
  assert.deepEqual(s.votes, {});
  assert.throws(() => go(s, 2, { t: 'concede', to: 0 }));
});

test('dropping a player keeps the game moving', () => {
  let s = table({ hand: [kind('festival')] }, {}, {});
  s = go(s, 0, { t: 'act', card: kind('festival') });
  s = go(s, 1, { t: 'accept', cards: [] });
  s = E.dropPlayer(s, 2);
  assert.equal(s.phase, 'play');
  s = go(go(s, 0, { t: 'end' }), 1, { t: 'end' });
  if (s.phase === 'discard') s = go(s, 1, { t: 'discard', cards: s.players[1].hand.slice(7) });
  assert.equal(s.turn, 0);
  assert.equal(E.dropPlayer(s, 0).winner, 1);
});

test('when every card is used up, the banks become the new deck', () => {
  let s = table({}, { sets: [full('tea')] });
  s.players[0].bank = s.deck.filter((id) => CARDS[id].type !== 'stall');
  s.players[1].sets.push(set('moon', s.deck.filter((id) => CARDS[id].type === 'stall')));
  s.deck = [];
  s = go(s, 0, { t: 'end' });
  assert.equal(s.players[0].bank.length, 0);
  assert.equal(s.players[1].hand.length, 5);
  assert.equal(allCards(s).length, 107);
});

test('nobody is told about three districts or about votes', () => {
  let s = table({ hand: [stall('wick', 1)], sets: [full('tea'), full('moon'), set('wick', [stall('wick')])] }, {}, {});
  s = go(s, 0, { t: 'stall', card: stall('wick', 1), color: 'wick' });
  assert.ok(E.canWin(s, 0));
  const before = s.log.length;
  assert.doesNotMatch(s.log.join(), /complete|won/);
  s = go(s, 1, { t: 'concede', to: 0 });
  assert.equal(s.log.length, before);
  assert.deepEqual(E.viewFor(s, 0).votes, {});
  assert.deepEqual(E.viewFor(s, 1).votes, { 0: [1] });
  assert.deepEqual(E.viewFor(s, 2).votes, {});
});
