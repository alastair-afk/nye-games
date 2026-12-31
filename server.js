'use strict';
// NYE games - web server. Two games, both kept in memory.
// Midnight Showdown (the survey game):
//   /tv    the big screen (laptop on the telly)
//   /play  a team's iPad or phone
//   /host  the referee's phone (needs the PIN)
// Family Mind Readers (how well do you know each other):
//   /know/tv    the big screen
//   /know/play  a family's iPad or phone
// Scribble Rush (drawing) is at /draw/..., Countdown Clash (one big button) at /dash/...,
// Closest Call (higher or lower numbers) at /guess/...

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const qrcode = require('qrcode-generator');
const { Game } = require('./game');
const bank = require('./questions.json');
const { KnowGame, parseFamilies } = require('./know');
const knowBank = require('./know-questions.json');
const { DrawGame } = require('./draw');
const drawBank = require('./draw-words.json');
const { DashGame } = require('./dash');
const { GuessGame } = require('./guess');
const guessBank = require('./guess-questions.json');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');
const SAVE_FILE = path.join(process.env.DATA_DIR || os.tmpdir(), 'midnight-showdown.json');
const SAVE_MAX_AGE = 6 * 60 * 60 * 1000;

let PIN = process.env.HOST_PIN;
if (!PIN) {
  PIN = String(crypto.randomInt(1000, 10000));
  console.log(`Referee PIN for this run: ${PIN}  (set HOST_PIN to choose your own)`);
}

const teamNames = (process.env.TEAM_NAMES || 'Team One|Team Two').split('|').slice(0, 2);
const names = [teamNames[0] || 'Team One', teamNames[1] || 'Team Two'];
const game = new Game(bank, { teamNames: names.slice() });
// FAMILIES says who is in each family, e.g. "Mum:mum,Dad:dad,Sam:child|Mum:mum,Dad:dad,Alex:child"
const know = new KnowGame(knowBank, { teamNames: names.slice(), families: parseFamilies(process.env.FAMILIES) });
const draw = new DrawGame(drawBank, { teamNames: names.slice() });
const dash = new DashGame({ teamNames: names.slice() });
const guess = new GuessGame(guessBank, { teamNames: names.slice() });
const GAMES = { showdown: game, know, draw, dash, guess };
const EXTRA = ['draw', 'dash', 'guess'];
const gameName = (v) => (Object.prototype.hasOwnProperty.call(GAMES, v) ? v : 'showdown');
// The game the big screen opened last. The families' devices follow it.
let active = null;

// ---------- keep the game if the server restarts mid-party ----------
try {
  const saved = JSON.parse(fs.readFileSync(SAVE_FILE, 'utf8'));
  if (saved && saved.s && saved.s.phase && Date.now() - saved.at < SAVE_MAX_AGE) {
    game.s = saved.s;
    if (game.s.deadline) game.arm(game.s.timerTotal);
    if (!game.s.settings || typeof game.s.settings.auto !== 'boolean') game.s.settings.auto = true;
    game.s.autoSig = '';
    game.plan();
    console.log('Picked the game back up from', new Date(saved.at).toLocaleTimeString());
  }
  if (saved && saved.know && saved.know.phase && Date.now() - saved.at < SAVE_MAX_AGE) {
    know.s = saved.know;
    know.s.autoSig = '';
    know.plan();
    if (saved.active === 'know' || saved.active === 'showdown') active = saved.active;
  }
  if (saved && saved.extra && Date.now() - saved.at < SAVE_MAX_AGE) {
    for (const k of EXTRA) if (saved.extra[k] && saved.extra[k].phase) GAMES[k].s = saved.extra[k];
    if (EXTRA.includes(saved.active)) active = saved.active;
  }
} catch (e) { /* no saved game */ }

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.writeFile(SAVE_FILE, JSON.stringify({ at: Date.now(), s: game.s, know: know.s, extra: { draw: draw.s, dash: dash.s, guess: guess.s }, active }), () => {});
  }, 250);
}

// ---------- live updates to every screen ----------
const clients = new Set();

function presence(name) {
  const p = { tv: 0, teams: [0, 0], host: 0 };
  for (const c of clients) {
    if (c.game !== name) continue;
    if (c.role === 'tv') p.tv++;
    else if (c.role === 'host') p.host++;
    else if (c.role === 'team' && (c.team === 0 || c.team === 1)) p.teams[c.team]++;
  }
  return p;
}

function send(c, pres) {
  const v = GAMES[c.game].view(c.role === 'host', c);
  v.presence = pres[c.game];
  v.active = active;
  c.res.write(`data: ${JSON.stringify(v)}\n\n`);
}

function broadcast() {
  const pres = {};
  for (const k of Object.keys(GAMES)) pres[k] = presence(k);
  for (const c of clients) { try { send(c, pres); } catch (e) { /* gone */ } }
}

setInterval(() => {
  try {
    let changed = false;
    for (const k of Object.keys(GAMES)) if (GAMES[k].tick()) changed = true;
    if (changed) { broadcast(); save(); }
  } catch (e) { console.error('tick', e); }
}, 200);

setInterval(() => {
  for (const c of clients) { try { c.res.write('event: ping\ndata: 1\n\n'); } catch (e) { /* gone */ } }
}, 10000);

// ---------- helpers ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const PAGES = { '/': 'index.html', '/tv': 'tv.html', '/play': 'play.html', '/host': 'host.html', '/know/tv': 'know-tv.html', '/know/play': 'know-play.html',
  '/draw/tv': 'draw-tv.html', '/draw/play': 'draw-play.html', '/dash/tv': 'dash-tv.html', '/dash/play': 'dash-play.html',
  '/guess/tv': 'guess-tv.html', '/guess/play': 'guess-play.html' };
const FILES = new Set(['style.css', 'common.js', 'sky.js', 'tv.js', 'play.js', 'host.js', 'know-tv.js', 'know-play.js',
  'tvkit.js', 'playkit.js', 'draw-tv.js', 'draw-play.js', 'dash-tv.js', 'dash-play.js', 'guess-tv.js', 'guess-play.js']);
const REFEREE_ONLY = new Set(['award', 'strike', 'control', 'score', 'finalFix', 'undo']);

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const n of list || []) if (n.family === 'IPv4' && !n.internal) return n.address;
  }
  return null;
}

// The address other devices should use to reach this server.
function origin(req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`);
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) {
    const ip = lanAddress();
    if (ip) return `http://${ip}:${PORT}`;
  }
  return `${proto}://${host}`;
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 8192) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { resolve(null); } });
    req.on('error', () => resolve(null));
  });
}

// Slow down anyone guessing the referee PIN.
const pinFails = new Map();
function pinOk(req, pin) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const now = Date.now();
  let f = pinFails.get(ip);
  if (f && now - f.t > 10 * 60 * 1000) { pinFails.delete(ip); f = null; }
  if (f && f.n >= 20) return false;
  const a = Buffer.from(String(pin || ''));
  const b = Buffer.from(PIN);
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!ok) pinFails.set(ip, { n: (f ? f.n : 0) + 1, t: f ? f.t : now });
  return ok;
}

// ---------- routes ----------
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;

    if (req.method === 'GET' && PAGES[p]) return sendFile(res, PAGES[p]);
    if (req.method === 'GET' && FILES.has(p.slice(1))) return sendFile(res, p.slice(1));
    if (req.method === 'GET' && p === '/healthz') return json(res, 200, { ok: true });

    if (req.method === 'GET' && p === '/api/info') {
      return json(res, 200, { origin: origin(req), teams: game.s.teams.map((t) => t.name), active });
    }

    if (req.method === 'GET' && p === '/qr.svg') {
      const to = url.searchParams.get('to') || '/';
      if (!to.startsWith('/') || to.startsWith('//') || to.length > 200) return json(res, 400, { error: 'bad link' });
      const qr = qrcode(0, 'M');
      qr.addData(origin(req) + to);
      qr.make();
      res.writeHead(200, { 'Content-Type': TYPES['.svg'], 'Cache-Control': 'no-store' });
      return res.end(qr.createSvgTag({ cellSize: 8, margin: 16, scalable: true }));
    }

    if (req.method === 'GET' && p === '/events') {
      const role = url.searchParams.get('role');
      const g = gameName(url.searchParams.get('game'));
      if (!['tv', 'team', 'host'].includes(role) || (role === 'host' && g !== 'showdown')) return json(res, 400, { error: 'bad role' });
      if (role === 'host' && !pinOk(req, url.searchParams.get('pin'))) return json(res, 403, { error: 'wrong PIN' });
      const t = url.searchParams.get('team');
      const c = { res, role, game: g, team: t === '0' ? 0 : t === '1' ? 1 : null };
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write('retry: 1500\n\n');
      clients.add(c);
      // a screen joining mid-drawing gets the whole picture so far
      if (g === 'draw') res.write(`event: ink\ndata: ${JSON.stringify({ id: draw.s.inkId, full: draw.ink })}\n\n`);
      req.on('close', () => { clients.delete(c); broadcast(); });
      return broadcast();
    }

    if (req.method === 'POST' && p === '/api/pin') {
      const body = await readBody(req);
      return json(res, 200, { ok: !!body && pinOk(req, body.pin) });
    }

    if (req.method === 'POST' && p === '/api/act') {
      const body = await readBody(req);
      if (!body || typeof body.a !== 'string') return json(res, 400, { error: 'bad request' });
      const g = gameName(body.game);
      if (g === 'showdown' && REFEREE_ONLY.has(body.a) && !pinOk(req, body.pin)) return json(res, 403, { error: 'referee only' });
      if (g === 'draw' && body.a === 'stroke') {
        // pen strokes go straight to the screens, without redrawing everything else
        const add = draw.addInk(body.team === 0 || body.team === 1 ? body.team : null, body.pts);
        if (add) {
          const msg = `event: ink\ndata: ${JSON.stringify({ id: draw.s.inkId, add })}\n\n`;
          for (const c of clients) if (c.game === 'draw') { try { c.res.write(msg); } catch (e) { /* gone */ } }
        }
        return json(res, 200, { ok: true });
      }
      GAMES[g].act(body.a, body);
      if (body.a === 'name') {
        // a family's name is the same in both games
        const from = GAMES[g].s.teams;
        for (const k of Object.keys(GAMES)) GAMES[k].s.teams.forEach((t, i) => { t.name = from[i].name; });
      }
      broadcast();
      save();
      return json(res, 200, { ok: true });
    }

    if (req.method === 'POST' && p === '/api/activate') {
      const body = await readBody(req);
      if (!body || !Object.prototype.hasOwnProperty.call(GAMES, body.game)) return json(res, 400, { error: 'bad request' });
      active = body.game;
      broadcast();
      save();
      return json(res, 200, { ok: true });
    }

    json(res, 404, { error: 'not found' });
  } catch (e) {
    console.error('request', e);
    try { json(res, 500, { error: 'server error' }); } catch (e2) { /* already sent */ }
  }
});

function sendFile(res, name) {
  fs.readFile(path.join(PUBLIC, name), (err, data) => {
    if (err) return json(res, 404, { error: 'not found' });
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(name)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

process.on('uncaughtException', (e) => console.error('uncaught', e));
process.on('unhandledRejection', (e) => console.error('unhandled', e));

server.listen(PORT, () => {
  const ip = lanAddress();
  console.log(`NYE games are running.`);
  console.log(`  Start here on this computer:  http://localhost:${PORT}/`);
  if (ip) console.log(`  Other devices on the same wifi: http://${ip}:${PORT}`);
});
