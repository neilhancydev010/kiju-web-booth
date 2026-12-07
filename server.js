const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server, path: '/ws' });

const PORT = 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const OUTPUT_DIR = path.join(__dirname, 'output');
const OVERLAYS_DIR = path.join(PUBLIC_DIR, 'overlays');

fs.mkdirSync(OUTPUT_DIR, { recursive: true });
fs.mkdirSync(OVERLAYS_DIR, { recursive: true });

app.use(express.json({ limit: '50mb' }));
app.use(express.static(PUBLIC_DIR));

app.get('/', (req, res) => res.redirect('/booth'));
app.get('/booth', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'booth.html')));
app.get('/camera', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'camera.html')));

app.get('/api/overlays', (req, res) => {
  try {
    const files = fs.readdirSync(OVERLAYS_DIR).filter(f => f.toLowerCase().endsWith('.png'));
    const list = files.map(f => ({
      id: 'overlay-' + f.replace(/\.png$/i, ''),
      name: f.replace(/\.png$/i, '').replace(/[-_]+/g, ' '),
      url: '/overlays/' + encodeURIComponent(f)
    }));
    res.json(list);
  } catch {
    res.json([]);
  }
});

app.post('/api/save', (req, res) => {
  try {
    const { sessionId, stripDataUrl, gifBase64 } = req.body || {};
    const safeId = (sessionId || `kiju_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '');
    const saved = {};

    if (stripDataUrl && stripDataUrl.includes(',')) {
      const stripName = `${safeId}_strip.png`;
      fs.writeFileSync(path.join(OUTPUT_DIR, stripName), Buffer.from(stripDataUrl.split(',')[1], 'base64'));
      saved.strip = stripName;
    }
    if (gifBase64 && gifBase64.includes(',')) {
      const gifName = `${safeId}.gif`;
      fs.writeFileSync(path.join(OUTPUT_DIR, gifName), Buffer.from(gifBase64.split(',')[1], 'base64'));
      saved.gif = gifName;
    }

    res.json({ ok: true, saved });
  } catch (err) {
    console.error('Save error:', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

let boothClient = null;
let cameraClient = null;

function sendSafe(ws, obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(obj));
  }
}

wss.on('connection', (ws) => {
  ws.role = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.type === 'register') {
      ws.role = msg.role;
      if (msg.role === 'booth') {
        boothClient = ws;
        if (cameraClient && cameraClient.readyState === WebSocket.OPEN) {
          sendSafe(boothClient, { type: 'camera-online' });
        }
      } else if (msg.role === 'camera') {
        cameraClient = ws;
        sendSafe(boothClient, { type: 'camera-online' });
      }
      return;
    }

    if (ws.role === 'booth') sendSafe(cameraClient, msg);
    else if (ws.role === 'camera') sendSafe(boothClient, msg);
  });

  ws.on('close', () => {
    if (ws === cameraClient) {
      cameraClient = null;
      sendSafe(boothClient, { type: 'camera-offline' });
    } else if (ws === boothClient) {
      boothClient = null;
    }
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('');
  console.log('  KIJU WEB BOOTH running offline at:');
  console.log(`  -> Booth Monitor : http://localhost:${PORT}/booth`);
  console.log(`  -> Phone Camera  : http://localhost:${PORT}/camera (via adb reverse)`);
  console.log('');
});
