// Plays random legal games. Used by simulate-N.test.js, which run in parallel.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';

const { CARDS } = E;
const go = (s, me, a) => {
  const x = E.askOf(s, me);
  return E.apply(s, me, { v: s.v, ...(x && { q: s.pending.id, target: x.target, step: x.step }), ...a });
};
const allCards = (s) => [...s.deck, ...s.discard, ...s.players.flatMap((p) => [...p.hand, ...p.bank, ...p.sets.flatMap((x) => [...x.cards, ...E.extras(x)])])];

export const simulate = (players, games) => test(`${games} random games with ${players} players: no lost cards, no crashes, and games finish`, () => {
  const pick = (l) => l[Math.floor(Math.random() * l.length)];
  let finished = 0, turns = 0;
  for (let g = 0; g < games; g++) {
    let s = E.newGame(['Ana', 'Bo', 'Cy', 'Di', 'Ed'].slice(0, players));
    for (let step = 0; step < 6000 && s.phase !== 'over'; step++) {
      if (Math.random() < 0.0005) { s = E.dropPlayer(s, Math.floor(Math.random() * s.players.length)); continue; }
      const champ = s.players.findIndex((_, i) => E.canWin(s, i));
      const voter = champ < 0 ? undefined : E.others(s, champ).find((i) => !E.votesFor(s, champ).includes(i));
      if (voter != null && Math.random() < (players - 1) / 4) { s = go(s, voter, { t: 'concede', to: champ }); continue; }
      const me = s.phase === 'respond' ? pick(s.pending.asks.filter((x) => !x.done)).waiting : s.turn;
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
  console.log(`${players} players: finished ${finished}/${games}, average ${(turns / games).toFixed(1)} turns`);
  assert.equal(finished, games);
});

// Every move here must be legal: go() throws otherwise.
function options(s, me, pick) {
  const p = s.players[me], foes = E.others(s, me), out = [], target = pick(foes);
  if (s.phase === 'respond') {
    if (p.hand.some((id) => CARDS[id].kind === 'shutter')) out.push({ t: 'block' });
    const cards = [];
    if (s.pending.kind === 'pay' && !E.askOf(s, me).blocked) {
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
    if (c.type === 'dues') for (const color of c.colors) if (E.bestDues(p, color)) act({ color, target });
    if (['delivery', 'debt', 'festival'].includes(c.kind)) act({ target });
    const theirs = foes.flatMap((i) => E.takeable(s.players[i])), mine = E.tradeable(p);
    if (c.kind === 'pinch' && theirs.length) act({ theirs: pick(theirs) });
    if (c.kind === 'swap' && theirs.length && mine.length) act({ theirs: pick(theirs), mine: pick(mine) });
    if (c.kind === 'takeover') for (const x of foes.flatMap((i) => s.players[i].sets.filter(E.isFull))) act({ set: x.id });
    if (['lantern', 'stage'].includes(c.kind)) for (const x of p.sets) if (E.canDecorate(x, c.kind)) act({ set: x.id });
  }
  for (const x of p.sets) if (!E.extras(x).length) for (const id of x.cards) {
    const c = CARDS[id];
    if (c.wild && Math.random() < 0.1) out.push({ t: 'move', card: id, color: pick(c.colors.filter((k) => k !== x.color)) });
  }
  return out;
}
