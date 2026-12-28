// Device-to-device connection. The host's browser runs the game and is the only
// place moves are applied; the guest sends moves and receives its own view.
// PeerJS' public broker only introduces the two browsers to each other.
import { newGame, viewFor, apply } from './engine.js';

const { Peer } = window; // from vendor/peerjs.min.js
const PREFIX = 'lantern-row-v1-';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PING_MS = 4000;
const LOST_MS = 14000;
const RETRY_MS = 2500;

const randomText = (n) =>
  [...crypto.getRandomValues(new Uint8Array(n))].map((b) => ALPHABET[b % ALPHABET.length]).join('');
export const cleanCode = (t) => String(t).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
export const cleanName = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 14);

const KEY = { host: 'lanternrow.host', guest: 'lanternrow.guest' };
export function savedGame(role) {
  try { return JSON.parse(localStorage.getItem(KEY[role])); } catch { return null; }
}
const save = (role, data) => { try { localStorage.setItem(KEY[role], JSON.stringify(data)); } catch { /* private mode */ } };
export const forget = (role) => { try { localStorage.removeItem(KEY[role]); } catch { /* private mode */ } };

// Calls back with {view}, {status: 'waiting'|'connecting'|'online'|'lost', note?} or {error}.
export function hostGame({ name, resume, on }) {
  const game = resume ?? { code: randomText(6), names: [name, null], token: null, state: null };
  let peer, conn, lastSeen = 0, closed = false, retry;

  const store = () => save('host', game);
  const send = (msg) => { if (conn?.open) conn.send(msg); };
  const sync = () => {
    store();
    if (!game.state) return;
    on({ view: viewFor(game.state, 0) });
    send({ view: viewFor(game.state, 1) });
  };
  const idle = () => (game.token ? 'lost' : 'waiting');

  function act(me, action) {
    if (action?.t === 'rematch') {
      if (game.state?.phase !== 'over' || action.v !== game.state.v) return;
      game.state = newGame(game.names, 1 - game.state.winner, game.state.v + 1);
    } else {
      game.state = apply(game.state, me, action);
    }
    sync();
  }

  function open() {
    clearTimeout(retry);
    if (closed) return;
    peer?.destroy();
    const mine = peer = new Peer(PREFIX + game.code);
    const again = () => { clearTimeout(retry); if (!closed && mine === peer) retry = setTimeout(open, RETRY_MS); };
    mine.on('open', () => { if (!conn?.open) on({ status: idle() }); });
    mine.on('connection', accept);
    // Losing the broker doesn't affect a running game, but a new connection needs it.
    mine.on('disconnected', () => { if (!mine.destroyed) setTimeout(() => { if (!closed && !mine.destroyed && mine.disconnected) mine.reconnect(); }, RETRY_MS); });
    mine.on('error', (e) => {
      if (e.type === 'browser-incompatible') return on({ status: 'lost', note: "This browser can't make direct connections." });
      if (['unavailable-id', 'network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type) && !conn?.open) {
        on({ status: 'connecting', note: 'Reaching the connection service…' });
        again();
      }
    });
  }

  function accept(c) {
    c.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.hello) {
        const token = String(msg.hello.token ?? '');
        if (!token || (game.token && game.token !== token)) {
          c.send({ full: true });
          setTimeout(() => c.close(), 500);
          return;
        }
        const old = conn;
        conn = c;
        if (old && old !== c) old.close();
        lastSeen = Date.now();
        game.token = token;
        game.names[1] ??= cleanName(msg.hello.name) || 'Guest';
        if (game.names[1] === game.names[0]) game.names[1] += ' 2';
        game.state ??= newGame(game.names);
        on({ status: 'online' });
        sync();
        return;
      }
      if (c !== conn) return;
      lastSeen = Date.now();
      if (msg.ping) send({ pong: 1 });
      if (msg.act) {
        try { act(1, msg.act); } catch (e) { send({ error: e.message, view: viewFor(game.state, 1) }); }
      }
    });
    c.on('close', () => { if (c === conn) { conn = null; on({ status: 'lost' }); } });
    c.on('error', () => {});
  }

  const timer = setInterval(() => {
    if (conn && Date.now() - lastSeen > LOST_MS) { const c = conn; conn = null; c.close(); on({ status: 'lost' }); }
  }, PING_MS);

  on({ status: 'connecting' });
  store();
  if (game.state) on({ view: viewFor(game.state, 0) });
  open();

  return {
    code: game.code,
    act(action) { try { act(0, action); } catch (e) { on({ error: e.message }); } },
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
        if (msg.full) { api.close(); forget('guest'); return on({ status: 'full' }); }
        if (!online) { online = true; clearTimeout(retry); save('guest', me); on({ status: 'online' }); }
        if (msg.view) on({ view: msg.view });
        if (msg.error) on({ error: msg.error });
      });
      c.on('close', () => again('Lost the other player. Reconnecting…'));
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
    if (Date.now() - lastSeen > LOST_MS) { on({ status: 'connecting', note: 'Lost the other player. Reconnecting…' }); open(); }
    else if (conn.open) conn.send({ ping: 1 });
  }, PING_MS);

  const api = {
    code: me.code,
    act(action) {
      if (online && conn.open) conn.send({ act: action });
      else on({ error: 'Not connected right now.' });
    },
    close() { closed = true; clearInterval(timer); clearTimeout(retry); peer?.destroy(); },
  };
  on({ status: 'connecting' });
  open();
  return api;
}
