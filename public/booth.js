// Kiju Web Booth — Core Engine (FSM: IDLE -> COUNTDOWN -> PROCESSING -> REVIEW)
const hiddenVideo = document.getElementById('hiddenVideo');
const previewCanvas = document.getElementById('previewCanvas');
const pCtx = previewCanvas.getContext('2d', { willReadFrequently: true });

const emptyState = document.getElementById('emptyState');
const camPill = document.getElementById('camPill');
const camStatus = document.getElementById('camStatus');
const sourceBtn = document.getElementById('sourceBtn');
const countdownOverlay = document.getElementById('countdownOverlay');
const flashOverlay = document.getElementById('flashOverlay');
const reviewOverlay = document.getElementById('reviewOverlay');
const stripPreview = document.getElementById('stripPreview');
const gifPreview = document.getElementById('gifPreview');
const saveStatus = document.getElementById('saveStatus');
const shotThumbs = document.getElementById('shotThumbs');
const progressLabel = document.getElementById('progressLabel');
const startBtn = document.getElementById('startBtn');

// State
let fsmState = 'IDLE'; // IDLE | COUNTDOWN | PROCESSING | REVIEW
let sourceMode = 'phone'; // phone | webcam
let mirror = true;
let shotCount = 4;
let filterIndex = 0;
let templateIndex = 0;
let capturedCanvases = [];
let cameraReady = false;

let ws = null;
let pc = null;
let localStream = null;

// Filters (unified CSS/Canvas ctx.filter syntax)
const FILTERS = [
  { name: 'Normal', css: 'none' },
  { name: 'Noir B&W', css: 'grayscale(100%) contrast(1.22)' },
  { name: 'Warm 90s', css: 'sepia(0.28) contrast(1.08) saturate(1.25) brightness(1.03)' },
  { name: 'Soft Pastel', css: 'contrast(0.92) brightness(1.08) saturate(1.15)' },
  { name: 'Golden Hour', css: 'sepia(0.35) saturate(1.45) brightness(1.04)' },
  { name: 'Cool Film', css: 'hue-rotate(-14deg) contrast(1.08) saturate(0.92)' },
  { name: 'High-Key Mono', css: 'grayscale(100%) brightness(1.15) contrast(1.1)' },
  { name: 'Retro Sepia', css: 'sepia(0.85) contrast(1.05)' }
];

// Built-in Strip Templates (+ custom PNGs loaded from /api/overlays)
const TEMPLATES = [
  { id: 'classic-white', name: 'Classic White Strip', bg: '#F8F9FA', ink: '#111827', layout: 'vertical' },
  { id: 'obsidian-dark', name: 'Obsidian Studio', bg: '#0E1118', ink: '#F3F4F6', layout: 'vertical' },
  { id: 'warm-film', name: 'Amber Film Strip', bg: '#1A1612', ink: '#F59E0B', layout: 'vertical' },
  { id: 'grid-cut', name: '2x2 Grid Cut', bg: '#FFFFFF', ink: '#0F172A', layout: 'grid' }
];

// Offline Web Audio API shutter + beep synthesizer
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playBeep(freq = 660, dur = 0.09) {
  try {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + dur);
  } catch {}
}

// Load custom PNG overlays from server
async function loadCustomOverlays() {
  try {
    const res = await fetch('/api/overlays');
    const list = await res.json();
    list.forEach(ov => {
      const img = new Image();
      img.src = ov.url;
      TEMPLATES.push({ id: ov.id, name: ov.name, bg: '#111520', ink: '#F3F5F8', layout: 'vertical', overlayImg: img });
    });
    updateSelectorsUI();
  } catch {}
}

// UI Updaters
function updateSelectorsUI() {
  document.getElementById('filterName').textContent = FILTERS[filterIndex].name;
  document.getElementById('filterIdx').textContent = `${filterIndex + 1} / ${FILTERS.length}`;
  document.getElementById('templateName').textContent = TEMPLATES[templateIndex].name;
  document.getElementById('templateIdx').textContent = `${templateIndex + 1} / ${TEMPLATES.length}`;

  document.querySelectorAll('.seg-btn').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.shots) === shotCount);
  });
  renderThumbSlots();
}

function renderThumbSlots() {
  progressLabel.textContent = `${capturedCanvases.length} / ${shotCount} Photos`;
  shotThumbs.innerHTML = '';
  for (let i = 0; i < shotCount; i++) {
    const div = document.createElement('div');
    div.className = 'thumb-slot';
    if (capturedCanvases[i]) {
      const img = document.createElement('img');
      img.src = capturedCanvases[i].toDataURL('image/jpeg', 0.7);
      div.appendChild(img);
    } else {
      div.textContent = i + 1;
    }
    shotThumbs.appendChild(div);
  }
}

function setShotCount(n) {
  if (fsmState !== 'IDLE') return;
  shotCount = n;
  updateSelectorsUI();
}

function setCameraUI(live, text) {
  cameraReady = live;
  camPill.classList.toggle('live', live);
  camStatus.textContent = text;
  emptyState.classList.toggle('hidden', live);
}

// Center-crop helper (object-fit: cover math — fixes portrait/landscape stretching)
function drawCroppedVideo(ctx, video, destW, destH, applyMirror, filterCss) {
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 720;
  const srcRatio = vw / vh;
  const dstRatio = destW / destH;

  let sx = 0, sy = 0, sw = vw, sh = vh;
  if (srcRatio > dstRatio) {
    sw = vh * dstRatio;
    sx = (vw - sw) / 2;
  } else {
    sh = vw / dstRatio;
    sy = (vh - sh) / 2;
  }

  ctx.save();
  ctx.filter = filterCss || 'none';
  if (applyMirror) {
    ctx.translate(destW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, destW, destH);
  ctx.restore();
}

// Live preview render loop
function renderLoop() {
  if (cameraReady && hiddenVideo.readyState >= 2) {
    drawCroppedVideo(pCtx, hiddenVideo, previewCanvas.width, previewCanvas.height, mirror, FILTERS[filterIndex].css);
  }
  requestAnimationFrame(renderLoop);
}

// Camera Source 1: Phone USB via WebRTC
function connectPhoneWS() {
  if (ws) ws.close();
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}/ws`);

  ws.onopen = () => {
    ws.send(JSON.stringify({ type: 'register', role: 'booth' }));
  };

  ws.onmessage = async (ev) => {
    if (sourceMode !== 'phone') return;
    const msg = JSON.parse(ev.data);

    if (msg.type === 'camera-online') {
      ws.send(JSON.stringify({ type: 'request-offer' }));
    } else if (msg.type === 'camera-offline') {
      setCameraUI(false, 'Phone Offline');
    } else if (msg.type === 'offer') {
      if (pc) pc.close();
      pc = new RTCPeerConnection({ iceServers: [] });
      pc.ontrack = (e) => {
        hiddenVideo.srcObject = e.streams[0];
        hiddenVideo.play().catch(() => {});
        setCameraUI(true, 'Phone USB Live');
      };
      pc.onicecandidate = (e) => {
        if (e.candidate && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ice', candidate: e.candidate }));
        }
      };
      await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      ws.send(JSON.stringify({ type: 'answer', sdp: answer }));
    } else if (msg.type === 'ice' && pc && msg.candidate) {
      try { await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)); } catch {}
    }
  };

  ws.onclose = () => {
    if (sourceMode === 'phone') {
      setCameraUI(false, 'Reconnecting...');
      setTimeout(connectPhoneWS, 2000);
    }
  };
}

// Camera Source 2: Local PC Webcam Fallback
async function startLocalWebcam() {
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    hiddenVideo.srcObject = localStream;
    await hiddenVideo.play();
    setCameraUI(true, 'PC Webcam Live');
  } catch (err) {
    setCameraUI(false, 'Webcam Error');
  }
}

async function toggleCameraSource() {
  if (fsmState !== 'IDLE') return;
  if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
  if (pc) { pc.close(); pc = null; }

  sourceMode = sourceMode === 'phone' ? 'webcam' : 'phone';
  sourceBtn.textContent = sourceMode === 'phone' ? 'Source: Phone USB (C)' : 'Source: PC Webcam (C)';
  setCameraUI(false, 'Switching...');

  if (sourceMode === 'webcam') {
    await startLocalWebcam();
  } else {
    connectPhoneWS();
  }
}

// Capture Session Flow
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function startSession() {
  if (fsmState === 'REVIEW') { resetSession(); return; }
  if (fsmState !== 'IDLE' || !cameraReady) return;

  fsmState = 'COUNTDOWN';
  startBtn.disabled = true;
  capturedCanvases = [];
  renderThumbSlots();

  for (let i = 0; i < shotCount; i++) {
    for (let c = 3; c >= 1; c--) {
      countdownOverlay.textContent = c;
      countdownOverlay.classList.add('active');
      playBeep(520, 0.08);
      await sleep(850);
    }
    countdownOverlay.classList.remove('active');

    // Shutter flash + high beep
    playBeep(980, 0.12);
    flashOverlay.classList.add('flash');
    setTimeout(() => flashOverlay.classList.remove('flash'), 60);

    // Capture crisp 4:3 frame with exact active filter
    const shot = document.createElement('canvas');
    shot.width = 960;
    shot.height = 720;
    const sCtx = shot.getContext('2d');
    drawCroppedVideo(sCtx, hiddenVideo, shot.width, shot.height, mirror, FILTERS[filterIndex].css);
    capturedCanvases.push(shot);
    renderThumbSlots();

    if (i < shotCount - 1) await sleep(650);
  }

  fsmState = 'PROCESSING';
  countdownOverlay.textContent = '...';
  countdownOverlay.classList.add('active');

  const stripDataUrl = buildStrip(capturedCanvases, TEMPLATES[templateIndex]);
  const gifBlob = await buildGifInWorker(capturedCanvases);
  const gifDataUrl = await blobToDataUrl(gifBlob);

  countdownOverlay.classList.remove('active');
  stripPreview.src = stripDataUrl;
  gifPreview.src = gifDataUrl;
  reviewOverlay.classList.add('active');
  fsmState = 'REVIEW';
  startBtn.disabled = false;
  startBtn.textContent = 'New Session (Space)';

  // Silent save to PC disk
  saveStatus.textContent = 'Saving to PC...';
  try {
    const res = await fetch('/api/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: `kiju_${Date.now()}`,
        stripDataUrl,
        gifBase64: gifDataUrl
      })
    });
    const data = await res.json();
    saveStatus.textContent = data.ok ? `Saved: ${data.saved.strip}` : 'Save failed';
  } catch {
    saveStatus.textContent = 'Offline save error';
  }
}

function buildStrip(shots, tpl) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const pad = 36;
  const gap = 24;
  const footerH = 110;

  if (tpl.layout === 'grid' && shots.length === 4) {
    const cellW = 540, cellH = 405;
    c.width = pad * 2 + cellW * 2 + gap;
    c.height = pad * 2 + cellH * 2 + gap + footerH;
    ctx.fillStyle = tpl.bg;
    ctx.fillRect(0, 0, c.width, c.height);

    shots.forEach((s, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      ctx.drawImage(s, pad + col * (cellW + gap), pad + row * (cellH + gap), cellW, cellH);
    });
  } else {
    const cellW = 640, cellH = 480;
    c.width = cellW + pad * 2;
    c.height = pad * 2 + shots.length * cellH + (shots.length - 1) * gap + footerH;
    ctx.fillStyle = tpl.bg;
    ctx.fillRect(0, 0, c.width, c.height);

    shots.forEach((s, i) => {
      ctx.drawImage(s, pad, pad + i * (cellH + gap), cellW, cellH);
    });
  }

  // Brand footer
  ctx.fillStyle = tpl.ink;
  ctx.textAlign = 'center';
  ctx.font = '800 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('KIJU BOOTH', c.width / 2, c.height - 56);
  ctx.font = '500 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.globalAlpha = 0.65;
  ctx.fillText(new Date().toLocaleDateString(), c.width / 2, c.height - 28);
  ctx.globalAlpha = 1;

  // Optional custom PNG overlay
  if (tpl.overlayImg && tpl.overlayImg.complete) {
    ctx.drawImage(tpl.overlayImg, 0, 0, c.width, c.height);
  }

  return c.toDataURL('image/png');
}

function buildGifInWorker(shots) {
  return new Promise((resolve, reject) => {
    const gifW = 480, gifH = 360;
    const tmp = document.createElement('canvas');
    tmp.width = gifW; tmp.height = gifH;
    const tCtx = tmp.getContext('2d', { willReadFrequently: true });

    const frameBuffers = shots.map(s => {
      tCtx.drawImage(s, 0, 0, gifW, gifH);
      return tCtx.getImageData(0, 0, gifW, gifH).data.buffer;
    });

    const worker = new Worker('/gif-worker.js');
    worker.onmessage = (e) => {
      worker.terminate();
      if (e.data.ok) {
        resolve(new Blob([e.data.buffer], { type: 'image/gif' }));
      } else {
        reject(new Error(e.data.error));
      }
    };
    worker.postMessage({ frames: frameBuffers, width: gifW, height: gifH, delayCs: 50 }, frameBuffers);
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}

function resetSession() {
  if (fsmState === 'COUNTDOWN' || fsmState === 'PROCESSING') return;
  fsmState = 'IDLE';
  capturedCanvases = [];
  reviewOverlay.classList.remove('active');
  startBtn.textContent = 'Start Photo Session (Space)';
  renderThumbSlots();
}

// Strict Keyboard-First Kiosk Controls
window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) {
    e.preventDefault();
  }

  if (e.code === 'Space') {
    startSession();
    return;
  }
  if (e.key === 'r' || e.key === 'R' || e.code === 'Escape') {
    resetSession();
    return;
  }
  if (fsmState !== 'IDLE') return;

  if (e.key === '3') setShotCount(3);
  else if (e.key === '4') setShotCount(4);
  else if (e.key === '5') setShotCount(5);
  else if (e.code === 'ArrowRight') { filterIndex = (filterIndex + 1) % FILTERS.length; updateSelectorsUI(); }
  else if (e.code === 'ArrowLeft') { filterIndex = (filterIndex - 1 + FILTERS.length) % FILTERS.length; updateSelectorsUI(); }
  else if (e.code === 'ArrowDown') { templateIndex = (templateIndex + 1) % TEMPLATES.length; updateSelectorsUI(); }
  else if (e.code === 'ArrowUp') { templateIndex = (templateIndex - 1 + TEMPLATES.length) % TEMPLATES.length; updateSelectorsUI(); }
  else if (e.key === 'm' || e.key === 'M') { mirror = !mirror; }
  else if (e.key === 'c' || e.key === 'C') { toggleCameraSource(); }
});

// Boot
updateSelectorsUI();
loadCustomOverlays();
connectPhoneWS();
requestAnimationFrame(renderLoop);
