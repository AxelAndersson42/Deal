// Device-to-device connection. The host's browser runs the game and is the only
// place moves are applied; guests send moves and receive their own view.
// PeerJS' public broker only introduces the browsers to each other.
import { newGame, viewFor, apply, dropPlayer, MAX_PLAYERS } from './engine.js';

const { Peer } = window; // from vendor/peerjs.min.js
const PREFIX = 'lantern-row-v2-';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PING_MS = 4000;
const LOST_MS = 14000;
const RETRY_MS = 2500;

const randomText = (n) =>
  [...crypto.getRandomValues(new Uint8Array(n))].map((b) => ALPHABET[b % ALPHABET.length]).join('');
export const cleanCode = (t) => String(t).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
export const cleanName = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 14);

const KEY = { host: 'lanternrow.host2', guest: 'lanternrow.guest2' };
export function savedGame(role) {
  try { return JSON.parse(localStorage.getItem(KEY[role])); } catch { return null; }
}
const save = (role, data) => { try { localStorage.setItem(KEY[role], JSON.stringify(data)); } catch { /* private mode */ } };
export const forget = (role) => { try { localStorage.removeItem(KEY[role]); } catch { /* private mode */ } };

// `on` is called with any of:
//   {status: 'connecting'|'online'|'lost'|'refused', note?}
//   {lobby: [names]}       who is in, before the game starts
//   {view, online: [bool]} the game as this player sees it, and who is connected
//   {error}                a message for the player
export function hostGame({ name, resume, on }) {
  // seats[0] is the host. A seat's place in the list is its player number once the game starts.
  const game = resume ?? { code: randomText(6), seats: [{ name, token: null }], state: null };
  const links = new Map(); // seat -> { conn, seen }
  let peer, closed = false, retry;

  const isOnline = (seat) => seat === game.seats[0] || !!links.get(seat)?.conn.open;
  const seatOf = (conn) => game.seats.find((seat) => links.get(seat)?.conn === conn);
  const send = (seat, msg) => { const c = links.get(seat)?.conn; if (c?.open) c.send(msg); };

  function sync() {
    save('host', game);
    const online = game.seats.map(isOnline);
    const lobby = game.seats.map((seat) => seat.name);
    game.seats.forEach((seat, i) => {
      const msg = game.state ? { view: viewFor(game.state, i), online } : { lobby };
      if (i) send(seat, msg); else on(msg);
    });
  }

  function begin(v) {
    game.state = newGame(game.seats.map((seat) => seat.name), undefined, v);
    sync();
  }

  function act(i, action) {
    if (!game.state) return;
    if (action?.t === 'rematch') {
      if (game.state.phase !== 'over' || action.v !== game.state.v) return;
      game.seats = game.seats.filter((_, k) => !game.state.players[k].out);
      begin(game.state.v + 1);
      return;
    }
    game.state = apply(game.state, i, action);
    sync();
  }

  function unlink(seat) {
    const link = links.get(seat);
    if (!link) return;
    links.delete(seat);
    link.conn.close();
    if (!game.state) game.seats = game.seats.filter((x) => x !== seat);
    sync();
  }

  function open() {
    clearTimeout(retry);
    if (closed) return;
    peer?.destroy();
    const mine = peer = new Peer(PREFIX + game.code);
    mine.on('open', () => on({ status: 'online' }));
    mine.on('connection', accept);
    // Losing the broker doesn't affect connected players, but new connections need it.
    mine.on('disconnected', () => setTimeout(() => {
      if (!closed && !mine.destroyed && mine.disconnected) mine.reconnect();
    }, RETRY_MS));
    mine.on('error', (e) => {
      if (e.type === 'browser-incompatible') return on({ status: 'lost', note: "This browser can't make direct connections." });
      const broker = ['unavailable-id', 'network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type);
      if (!broker || closed || mine !== peer || [...links.values()].some((l) => l.conn.open)) return;
      on({ status: 'connecting', note: 'Reaching the connection service…' });
      clearTimeout(retry);
      retry = setTimeout(open, RETRY_MS);
    });
  }

  function hello(c, { token, name: wanted }) {
    token = String(token ?? '');
    const refuse = (why) => { c.send({ refused: why }); setTimeout(() => c.close(), 500); };
    let seat = token && game.seats.find((x) => x.token === token);
    if (seat && game.state?.players[game.seats.indexOf(seat)].out) return refuse('You were removed from that game.');
    if (!seat) {
      if (!token) return refuse('Could not join.');
      if (game.state) return refuse('That game has already started.');
      if (game.seats.length >= MAX_PLAYERS) return refuse(`That game is full (${MAX_PLAYERS} players).`);
      const base = cleanName(wanted) || 'Guest';
      let unique = base;
      for (let n = 2; game.seats.some((x) => x.name === unique); n++) unique = `${base} ${n}`;
      seat = { name: unique, token };
      game.seats.push(seat);
    }
    const old = links.get(seat)?.conn;
    links.set(seat, { conn: c, seen: Date.now() });
    if (old && old !== c) old.close();
    on({ status: 'online' });
    sync();
  }

  function accept(c) {
    c.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.hello) return hello(c, msg.hello);
      const seat = seatOf(c);
      if (!seat) return;
      links.get(seat).seen = Date.now();
      if (msg.ping) send(seat, { pong: 1 });
      if (msg.bye) unlink(seat);
      if (msg.act) {
        const i = game.seats.indexOf(seat);
        try { act(i, msg.act); } catch (e) { send(seat, { error: e.message }); }
      }
    });
    c.on('close', () => { const seat = seatOf(c); if (seat) unlink(seat); });
    c.on('error', () => {});
  }

  const timer = setInterval(() => {
    for (const [seat, link] of [...links]) if (Date.now() - link.seen > LOST_MS) unlink(seat);
  }, PING_MS);

  on({ status: 'connecting' });
  if (!game.state) game.seats.length = 1; // guests in a reopened lobby join again by themselves
  sync();
  open();

  return {
    code: game.code,
    act(action) { try { act(0, action); } catch (e) { on({ error: e.message }); } },
    start() { if (!game.state && game.seats.length > 1) begin(); },
    remove(i) {
      if (!i || !game.state) return;
      game.state = dropPlayer(game.state, i);
      const seat = game.seats[i];
      send(seat, { refused: 'You were removed from the game.' });
      sync();
    },
    close() { closed = true; clearInterval(timer); clearTimeout(retry); peer?.destroy(); },
  };
}

export function joinGame({ code, name, resume, on }) {
  const me = resume ?? { code, name, token: randomText(20) };
  let peer, conn, lastSeen = 0, closed = false, retry, online = false;

  function open() {
    clearTimeout(retry);
    if (closed) return;
    peer?.destroy();
    online = false;
    const mine = peer = new Peer();
    const again = (note) => {
      if (closed || mine !== peer) return;
      online = false;
      on({ status: 'connecting', note });
      clearTimeout(retry);
      retry = setTimeout(open, RETRY_MS);
    };
    retry = setTimeout(() => again('Still trying to connect…'), LOST_MS);
    mine.on('open', () => {
      const c = conn = mine.connect(PREFIX + me.code, { reliable: true });
      c.on('open', () => c.send({ hello: { token: me.token, name: me.name } }));
      c.on('data', (msg) => {
        if (c !== conn || !msg) return;
        lastSeen = Date.now();
        if (msg.refused) { api.close(); forget('guest'); return on({ status: 'refused', note: String(msg.refused) }); }
        if (!online) { online = true; clearTimeout(retry); save('guest', me); on({ status: 'online' }); }
        if (msg.lobby) on({ lobby: msg.lobby });
        if (msg.view) on({ view: msg.view, online: msg.online });
        if (msg.error) on({ error: msg.error });
      });
      c.on('close', () => again('Lost the connection. Reconnecting…'));
      c.on('error', () => {});
    });
    mine.on('error', (e) => {
      if (e.type === 'browser-incompatible') { closed = true; return on({ status: 'lost', note: "This browser can't make direct connections." }); }
      if (online && e.type !== 'webrtc') return; // the broker is not needed while playing
      again(e.type === 'peer-unavailable'
        ? `Can't find game ${me.code}. Is it open on the other device? Still trying…`
        : 'Connection trouble. Trying again…');
    });
  }

  const timer = setInterval(() => {
    if (!online) return;
    if (Date.now() - lastSeen > LOST_MS) { on({ status: 'connecting', note: 'Lost the connection. Reconnecting…' }); open(); }
    else if (conn.open) conn.send({ ping: 1 });
  }, PING_MS);

  const api = {
    code: me.code,
    act(action) {
      if (online && conn.open) conn.send({ act: action });
      else on({ error: 'Not connected right now.' });
    },
    // Say goodbye so the others see it at once; without `bye` they notice after a while.
    close(bye) {
      closed = true;
      clearInterval(timer);
      clearTimeout(retry);
      const old = peer;
      if (bye && online && conn.open) { conn.send({ bye: 1 }); setTimeout(() => old.destroy(), 300); } else old?.destroy();
    },
  };
  on({ status: 'connecting' });
  open();
  return api;
}
