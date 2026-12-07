// Kiju PhotoBooth — Core Engine v2.1 (Cinematic Manual Per-Shot Retake/Continue + 18 Filters + 8 Strip Templates)
const hiddenVideo = document.getElementById('hiddenVideo');
const previewCanvas = document.getElementById('previewCanvas');
const pCtx = previewCanvas.getContext('2d', { willReadFrequently: true });

const appShell = document.getElementById('appShell');
const splashScreen = document.getElementById('splashScreen');
const stageEl = document.getElementById('stageEl');
const filterBox = document.getElementById('filterBox');
const templateBox = document.getElementById('templateBox');

const emptyState = document.getElementById('emptyState');
const camPill = document.getElementById('camPill');
const camStatus = document.getElementById('camStatus');
const sourceBtn = document.getElementById('sourceBtn');

const shotDecisionOverlay = document.getElementById('shotDecisionOverlay');
const decisionImg = document.getElementById('decisionImg');
const decisionTag = document.getElementById('decisionTag');
const keepShotLabel = document.getElementById('keepShotLabel');

const countdownOverlay = document.getElementById('countdownOverlay');
const countdownNum = document.getElementById('countdownNum');
const countdownSub = document.getElementById('countdownSub');
const flashOverlay = document.getElementById('flashOverlay');
const reviewOverlay = document.getElementById('reviewOverlay');
const stripPreview = document.getElementById('stripPreview');
const gifPreview = document.getElementById('gifPreview');
const saveStatus = document.getElementById('saveStatus');
const shotThumbs = document.getElementById('shotThumbs');
const progressLabel = document.getElementById('progressLabel');
const startBtn = document.getElementById('startBtn');

let fsmState = 'IDLE'; // IDLE | SPLASH | COUNTDOWN | SHOT_DECISION | PROCESSING | REVIEW
let sourceMode = 'phone';
let mirror = true;
let shotCount = 4;
let filterIndex = 0;
let templateIndex = 0;
let capturedCanvases = [];
let cameraReady = false;
let pendingDecisionResolver = null;

let ws = null;
let pc = null;
let localStream = null;

// 18 Live Webcam Toy-Style Filters
const FILTERS = [
  { name: 'Normal', css: 'none' },
  { name: 'Noir B&W', css: 'grayscale(100%) contrast(1.25)' },
  { name: 'Kodak Gold', css: 'sepia(0.26) saturate(1.42) contrast(1.08) brightness(1.04)' },
  { name: 'Warm 90s', css: 'sepia(0.32) contrast(1.06) saturate(1.25) brightness(1.02)' },
  { name: 'Soft Pastel', css: 'contrast(0.9) brightness(1.1) saturate(1.18)' },
  { name: 'Cyber Violet', css: 'hue-rotate(25deg) saturate(1.55) contrast(1.14)' },
  { name: 'Neon Cyan', css: 'hue-rotate(-32deg) saturate(1.45) contrast(1.12)' },
  { name: 'Disposable 35mm', css: 'contrast(1.18) saturate(1.15) sepia(0.18) brightness(0.98)' },
  { name: 'Golden Hour', css: 'sepia(0.38) saturate(1.55) brightness(1.05)' },
  { name: 'Cool Film', css: 'hue-rotate(-14deg) contrast(1.08) saturate(0.9)' },
  { name: 'High-Key Mono', css: 'grayscale(100%) brightness(1.18) contrast(1.12)' },
  { name: 'Retro Sepia', css: 'sepia(0.85) contrast(1.06)' },
  { name: 'Dreamy Glow', css: 'brightness(1.12) contrast(0.92) saturate(1.25)' },
  { name: 'Crimson Pop', css: 'hue-rotate(-18deg) saturate(1.65) contrast(1.15)' },
  { name: 'Vintage Fade', css: 'contrast(0.86) brightness(1.08) sepia(0.24) saturate(0.85)' },
  { name: 'Emerald Tint', css: 'hue-rotate(48deg) saturate(1.2) contrast(1.08)' },
  { name: 'Midnight Blue', css: 'hue-rotate(-45deg) brightness(0.92) contrast(1.22) saturate(1.15)' },
  { name: 'Pop Contrast', css: 'contrast(1.35) saturate(1.35)' }
];

// 8 Built-In Strip Templates (+ custom PNGs from /api/overlays)
const TEMPLATES = [
  { id: 'classic-white', name: 'Classic White Strip', bg: '#F5F3FF', ink: '#140E28', accent: '#6C3CE9', layout: 'vertical' },
  { id: 'obsidian-violet', name: 'Obsidian Violet', bg: '#0D0A1A', ink: '#F5F3FF', accent: '#9B6BFF', layout: 'vertical' },
  { id: 'film-roll', name: '35mm Film Roll', bg: '#111114', ink: '#F5F3FF', accent: '#F59E0B', layout: 'film' },
  { id: 'polaroid-cream', name: 'Polaroid Cream', bg: '#F7F2E8', ink: '#231F20', accent: '#9B6BFF', layout: 'vertical' },
  { id: 'lavender-editorial', name: 'Lavender Editorial', bg: '#EDE9FE', ink: '#1E1B4B', accent: '#6C3CE9', layout: 'vertical' },
  { id: 'electric-plum', name: 'Electric Plum', bg: '#1A0E36', ink: '#FFFFFF', accent: '#C4B5FD', layout: 'vertical' },
  { id: 'rose-blush', name: 'Soft Blush Frame', bg: '#FDF2F8', ink: '#3B0764', accent: '#DB2777', layout: 'vertical' },
  { id: 'grid-cut', name: '2x2 Grid Cut', bg: '#F5F3FF', ink: '#140E28', accent: '#6C3CE9', layout: 'grid' }
];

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

function flashKeyboardGlow(el) {
  if (!el) return;
  el.style.setProperty('--mx', '50%');
  el.style.setProperty('--my', '50%');
  el.classList.add('keyboard-glow');
  clearTimeout(el._glowTimer);
  el._glowTimer = setTimeout(() => el.classList.remove('keyboard-glow'), 420);
}

async function loadCustomOverlays() {
  try {
    const res = await fetch('/api/overlays');
    const list = await res.json();
    list.forEach(ov => {
      const img = new Image();
      img.src = ov.url;
      TEMPLATES.push({
        id: ov.id,
        name: ov.name,
        bg: '#0D0A1A',
        ink: '#F5F3FF',
        accent: '#9B6BFF',
        layout: 'vertical',
        overlayImg: img
      });
    });
    updateSelectorsUI();
  } catch {}
}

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

function cycleFilter(dir) {
  if (fsmState !== 'IDLE') return;
  filterIndex = (filterIndex + dir + FILTERS.length) % FILTERS.length;
  updateSelectorsUI();
  flashKeyboardGlow(filterBox);
}

function cycleTemplate(dir) {
  if (fsmState !== 'IDLE') return;
  templateIndex = (templateIndex + dir + TEMPLATES.length) % TEMPLATES.length;
  updateSelectorsUI();
  flashKeyboardGlow(templateBox);
}

function renderThumbSlots() {
  progressLabel.textContent = `${capturedCanvases.length} / ${shotCount} Photos`;
  shotThumbs.innerHTML = '';
  for (let i = 0; i < shotCount; i++) {
    const div = document.createElement('div');
    div.className = 'thumb-slot' + (capturedCanvases[i] ? ' filled' : '');
    if (capturedCanvases[i]) {
      const img = document.createElement('img');
      img.src = capturedCanvases[i].toDataURL('image/jpeg', 0.72);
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

function renderLoop() {
  if (cameraReady && hiddenVideo.readyState >= 2) {
    drawCroppedVideo(pCtx, hiddenVideo, previewCanvas.width, previewCanvas.height, mirror, FILTERS[filterIndex].css);
  }
  requestAnimationFrame(renderLoop);
}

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

async function startLocalWebcam() {
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    hiddenVideo.srcObject = localStream;
    await hiddenVideo.play();
    setCameraUI(true, 'PC Webcam Live');
  } catch {
    setCameraUI(false, 'Webcam Error');
  }
}

async function toggleCameraSource() {
  if (fsmState !== 'IDLE') return;
  if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
  if (pc) { pc.close(); pc = null; }

  sourceMode = sourceMode === 'phone' ? 'webcam' : 'phone';
  sourceBtn.querySelector('span').textContent = sourceMode === 'phone' ? 'Source: Phone USB (C)' : 'Source: PC Webcam (C)';
  setCameraUI(false, 'Switching...');

  if (sourceMode === 'webcam') await startLocalWebcam();
  else connectPhoneWS();
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function showCountdownTick(text, sub) {
  countdownSub.textContent = sub;
  countdownNum.textContent = text;
  countdownNum.style.animation = 'none';
  void countdownNum.offsetWidth;
  countdownNum.style.animation = 'countPop 0.85s cubic-bezier(0.22, 1, 0.36, 1)';
  countdownOverlay.classList.add('active');
}

function triggerStageFlythrough() {
  stageEl.classList.remove('shot-flythrough');
  void stageEl.offsetWidth;
  stageEl.classList.add('shot-flythrough');
  if (window.KijuFluid) window.KijuFluid.pulse(1.35, true);
}

// Cinematic Per-Shot Decision (Manual: waits indefinitely for 'keep' or 'retake')
function waitForShotDecision(dataUrl, shotNum, total) {
  return new Promise((resolve) => {
    fsmState = 'SHOT_DECISION';
    decisionImg.src = dataUrl;
    decisionTag.textContent = `SHOT ${shotNum} OF ${total}`;
    keepShotLabel.textContent = shotNum === total ? 'Keep & Finish Strip' : 'Keep & Continue';

    shotDecisionOverlay.classList.remove('exit-keep', 'exit-retake');
    void shotDecisionOverlay.offsetWidth;
    shotDecisionOverlay.classList.add('active');
    pendingDecisionResolver = resolve;
  });
}

async function resolveShotDecision(action) {
  if (fsmState !== 'SHOT_DECISION' || !pendingDecisionResolver) return;
  const resolve = pendingDecisionResolver;
  pendingDecisionResolver = null;

  if (action === 'keep') {
    playBeep(780, 0.08);
    shotDecisionOverlay.classList.add('exit-keep');
    if (window.KijuFluid) window.KijuFluid.pulse(1.3, true);
  } else if (action === 'retake') {
    playBeep(360, 0.1);
    shotDecisionOverlay.classList.add('exit-retake');
    if (window.KijuFluid) window.KijuFluid.pulse(0.9, false);
  }

  await sleep(360);
  shotDecisionOverlay.classList.remove('active', 'exit-keep', 'exit-retake');
  resolve(action);
}

async function runCountdown(seconds, label) {
  fsmState = 'COUNTDOWN';
  for (let sec = seconds; sec >= 1; sec--) {
    showCountdownTick(sec, label);
    playBeep(520, 0.08);
    await sleep(1000);
  }
  countdownOverlay.classList.remove('active');
}

// Capture Flow:
// Space -> Aesthetic Splash -> 3D Flythrough -> 5s Live Preview ->
// Shutter Click -> Cinematic Decision Screen (Waits for Keep or Retake) ->
// If Retake: 3s Countdown & Reshoot same slot | If Keep: 3s Countdown for Next Shot -> 3D Review
async function startSession() {
  if (fsmState === 'REVIEW') { resetSession(); return; }
  if (fsmState !== 'IDLE' || !cameraReady) return;

  fsmState = 'SPLASH';
  startBtn.disabled = true;
  capturedCanvases = [];
  renderThumbSlots();

  // 1. Aesthetic Splash Screen
  if (window.KijuFluid) window.KijuFluid.pulse(1.6, true);
  appShell.classList.add('fly-out');
  await sleep(220);
  splashScreen.classList.add('visible');
  playBeep(440, 0.12);
  await sleep(1500);

  // 2. 3D Page Flythrough into Live Viewfinder
  splashScreen.classList.add('fly-through');
  if (window.KijuFluid) window.KijuFluid.pulse(1.8, true);

  appShell.classList.remove('fly-out');
  appShell.classList.add('fly-in-start');
  void appShell.offsetWidth;
  appShell.classList.remove('fly-in-start');

  await sleep(620);
  splashScreen.classList.remove('visible', 'fly-through');

  // 3. Initial 5-Second Live Preview Countdown
  await runCountdown(5, 'LIVE PREVIEW — STRIKE A POSE');

  // 4. Per-Shot Capture Loop with Manual Cinematic Retake / Keep Decision
  let i = 0;
  while (i < shotCount) {
    // Shutter Flash + Capture
    playBeep(1020, 0.11);
    flashOverlay.classList.add('flash');
    setTimeout(() => flashOverlay.classList.remove('flash'), 75);

    const shot = document.createElement('canvas');
    shot.width = 960;
    shot.height = 720;
    const sCtx = shot.getContext('2d');
    drawCroppedVideo(sCtx, hiddenVideo, shot.width, shot.height, mirror, FILTERS[filterIndex].css);

    const previewUrl = shot.toDataURL('image/jpeg', 0.88);
    if (window.KijuFluid) window.KijuFluid.pulse(1.35, true);

    // Pause on Cinematic Decision Screen until user explicitly clicks/presses Keep or Retake
    const decision = await waitForShotDecision(previewUrl, i + 1, shotCount);

    if (decision === 'cancel') {
      fsmState = 'IDLE';
      capturedCanvases = [];
      startBtn.disabled = false;
      renderThumbSlots();
      return;
    }

    if (decision === 'retake') {
      triggerStageFlythrough();
      await runCountdown(3, `RETAKE — SHOT ${i + 1} OF ${shotCount}`);
      continue; // Reshoot exact same slot
    }

    // Decision === 'keep'
    capturedCanvases.push(shot);
    renderThumbSlots();
    i++;

    if (i < shotCount) {
      triggerStageFlythrough();
      await runCountdown(3, `GET READY — SHOT ${i + 1} OF ${shotCount}`);
    }
  }

  // 5. Processing & Review
  fsmState = 'PROCESSING';
  showCountdownTick('...', 'DEVELOPING STRIP & GIF');

  const stripDataUrl = buildStrip(capturedCanvases, TEMPLATES[templateIndex]);
  const gifBlob = await buildGifInWorker(capturedCanvases);
  const gifDataUrl = await blobToDataUrl(gifBlob);

  countdownOverlay.classList.remove('active');
  stripPreview.src = stripDataUrl;
  gifPreview.src = gifDataUrl;
  if (window.KijuFluid) window.KijuFluid.pulse(1.5, true);
  reviewOverlay.classList.add('active');
  fsmState = 'REVIEW';
  startBtn.disabled = false;
  startBtn.querySelector('span').textContent = 'New Session (Space)';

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

// Strip Compositor
function buildStrip(shots, tpl) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const pad = tpl.layout === 'film' ? 56 : 36;
  const gap = 24;
  const footerH = 128;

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

    if (tpl.layout === 'film') {
      ctx.fillStyle = '#F5F3FF';
      ctx.globalAlpha = 0.22;
      for (let y = 26; y < c.height - 26; y += 44) {
        ctx.fillRect(14, y, 22, 16);
        ctx.fillRect(c.width - 36, y, 22, 16);
      }
      ctx.globalAlpha = 1;
    }

    shots.forEach((s, i) => {
      ctx.drawImage(s, pad, pad + i * (cellH + gap), cellW, cellH);
    });
  }

  if (tpl.overlayImg && tpl.overlayImg.complete) {
    ctx.drawImage(tpl.overlayImg, 0, 0, c.width, c.height);
  }

  const footerCenterY = c.height - footerH / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = tpl.ink;
  ctx.font = '900 32px "Plus Jakarta Sans", "Segoe UI", sans-serif';
  ctx.fillText('K I J U', c.width / 2, footerCenterY - 8);

  ctx.fillStyle = tpl.accent || tpl.ink;
  ctx.font = '700 13px "JetBrains Mono", Consolas, monospace';
  ctx.fillText('P H O T O B O O T H', c.width / 2, footerCenterY + 18);

  ctx.fillStyle = tpl.ink;
  ctx.globalAlpha = 0.5;
  ctx.font = '500 11px "JetBrains Mono", Consolas, monospace';
  ctx.fillText(new Date().toLocaleDateString(), c.width / 2, footerCenterY + 40);
  ctx.globalAlpha = 1;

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
      if (e.data.ok) resolve(new Blob([e.data.buffer], { type: 'image/gif' }));
      else reject(new Error(e.data.error));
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
  if (fsmState === 'SHOT_DECISION') {
    resolveShotDecision('cancel');
    return;
  }
  if (fsmState === 'SPLASH' || fsmState === 'COUNTDOWN' || fsmState === 'PROCESSING') return;
  fsmState = 'IDLE';
  capturedCanvases = [];
  reviewOverlay.classList.remove('active');
  startBtn.querySelector('span').textContent = 'Start Photo Session (Space)';
  if (window.KijuFluid) window.KijuFluid.pulse(1.0, false);
  renderThumbSlots();
}

window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Backspace'].includes(e.code)) {
    e.preventDefault();
  }

  // Manual Cinematic Shot Decision controls
  if (fsmState === 'SHOT_DECISION') {
    if (e.code === 'Space' || e.code === 'Enter') {
      resolveShotDecision('keep');
    } else if (e.code === 'Backspace' || e.key === 'r' || e.key === 'R') {
      resolveShotDecision('retake');
    } else if (e.code === 'Escape') {
      resolveShotDecision('cancel');
    }
    return;
  }

  if (e.code === 'Space') { startSession(); return; }
  if (e.key === 'r' || e.key === 'R' || e.code === 'Escape') { resetSession(); return; }
  if (fsmState !== 'IDLE') return;

  if (e.key === '3') setShotCount(3);
  else if (e.key === '4') setShotCount(4);
  else if (e.key === '5') setShotCount(5);
  else if (e.code === 'ArrowRight') cycleFilter(1);
  else if (e.code === 'ArrowLeft') cycleFilter(-1);
  else if (e.code === 'ArrowDown') cycleTemplate(1);
  else if (e.code === 'ArrowUp') cycleTemplate(-1);
  else if (e.key === 'm' || e.key === 'M') { mirror = !mirror; }
  else if (e.key === 'c' || e.key === 'C') { toggleCameraSource(); }
});

updateSelectorsUI();
loadCustomOverlays();
connectPhoneWS();
requestAnimationFrame(renderLoop);
