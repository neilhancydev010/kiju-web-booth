const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server, path: '/ws' });

app.use(express.json({ limit: '50mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Routes
app.get('/', (req, res) => res.redirect('/booth'));
app.get('/booth', (req, res) => res.sendFile(path.join(__dirname, 'public', 'booth.html')));
app.get('/camera', (req, res) => res.sendFile(path.join(__dirname, 'public', 'camera.html')));

// List custom PNG overlays dropped into public/overlays/
app.get('/api/overlays', (req, res) => {
  const dir = path.join(__dirname, 'public', 'overlays');
  if (!fs.existsSync(dir)) return res.json([]);
  const pngs = fs.readdirSync(dir)
    .filter(f => f.toLowerCase().endsWith('.png'))
    .map(f => ({
      id: 'overlay:' + f,
      name: f.replace(/\.png$/i, '').replace(/[-_]/g, ' '),
      url: '/overlays/' + encodeURIComponent(f)
    }));
  res.json(pngs);
});

// Silent disk save for PNG strip + animated GIF
app.post('/api/save', (req, res) => {
  try {
    const { stripDataUrl, gifBase64, sessionId } = req.body;
    const now = new Date();
    const dateFolder = now.toISOString().slice(0, 10);
    const outDir = path.join(__dirname, 'output', dateFolder);
    fs.mkdirSync(outDir, { recursive: true });

    const safeId = (sessionId || `kiju_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '');
    const saved = {};

    if (stripDataUrl && stripDataUrl.startsWith('data:image/png;base64,')) {
      const stripPath = path.join(outDir, `${safeId}_strip.png`);
      fs.writeFileSync(stripPath, Buffer.from(stripDataUrl.split(',')[1], 'base64'));
      saved.strip = path.relative(__dirname, stripPath);
    }

    if (gifBase64) {
      const gifPath = path.join(outDir, `${safeId}_anim.gif`);
      const raw = gifBase64.includes(',') ? gifBase64.split(',')[1] : gifBase64;
      fs.writeFileSync(gifPath, Buffer.from(raw, 'base64'));
      saved.gif = path.relative(__dirname, gifPath);
    }

    console.log(`[SAVED] ${safeId}`, saved);
    res.json({ ok: true, saved });
  } catch (err) {
    console.error('[SAVE ERROR]', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// WebRTC Signaling Hub (1 camera <-> 1+ booth viewers)
let cameraSocket = null;
const boothSockets = new Set();

wss.on('connection', (ws) => {
  ws.role = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.type === 'register') {
      ws.role = msg.role;
      if (msg.role === 'camera') {
        cameraSocket = ws;
        console.log('[WS] Phone camera connected');
        boothSockets.forEach(b => send(b, { type: 'camera-online' }));
      } else if (msg.role === 'booth') {
        boothSockets.add(ws);
        console.log('[WS] Booth display connected');
        if (cameraSocket && cameraSocket.readyState === WebSocket.OPEN) {
          send(ws, { type: 'camera-online' });
          send(cameraSocket, { type: 'booth-ready' });
        }
      }
      return;
    }

    // Relay signaling messages
    if (ws.role === 'camera') {
      boothSockets.forEach(b => send(b, msg));
    } else if (ws.role === 'booth' && cameraSocket && cameraSocket.readyState === WebSocket.OPEN) {
      send(cameraSocket, msg);
    }
  });

  ws.on('close', () => {
    if (ws.role === 'camera' && cameraSocket === ws) {
      cameraSocket = null;
      console.log('[WS] Phone camera disconnected');
      boothSockets.forEach(b => send(b, { type: 'camera-offline' }));
    } else if (ws.role === 'booth') {
      boothSockets.delete(ws);
    }
  });
});

function send(ws, obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(obj));
  }
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  KIJU WEB BOOTH running offline at:`);
  console.log(`  -> Booth Monitor : http://localhost:${PORT}/booth`);
  console.log(`  -> Phone Camera  : http://localhost:${PORT}/camera (via adb reverse)\n`);
});
