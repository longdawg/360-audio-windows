'use strict';

const ui = {
  cinema: document.getElementById('cinema-mode'),
  studio: document.getElementById('studio-mode'),
  power: document.getElementById('power-button'),
  powerLabel: document.getElementById('power-label'),
  statusTitle: document.getElementById('status-title'),
  statusCopy: document.getElementById('status-copy'),
  footer: document.getElementById('footer-status'),
  dot: document.getElementById('status-dot'),
  orb: document.getElementById('orb'),
  error: document.getElementById('error-message')
};

const profiles = {
  cinema: { label: 'Cinema', front: 0.76, rear: 0.24, wet: 0.13, delay: 0.032, decay: 2.5 },
  studio: { label: 'Studio', front: 0.91, rear: 0.10, wet: 0.045, delay: 0.018, decay: 1.7 }
};

let selectedMode = 'cinema';
let active = false;
let stream = null;
let audioContext = null;
let graph = null;
let outputTracks = [];

function showError(message) {
  ui.error.textContent = message;
  ui.error.hidden = false;
}
function clearError() { ui.error.hidden = true; ui.error.textContent = ''; }

function selectMode(mode) {
  selectedMode = mode;
  for (const [key, button] of Object.entries({ cinema: ui.cinema, studio: ui.studio })) {
    const chosen = key === mode;
    button.classList.toggle('selected', chosen);
    button.setAttribute('aria-pressed', String(chosen));
  }
  if (active && graph) applyProfile();
}

function makeImpulse(ctx, seconds, decay) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
    }
  }
  return buffer;
}

function setPosition(panner, x, y, z) {
  const now = audioContext.currentTime;
  panner.positionX.setTargetAtTime(x, now, 0.12);
  panner.positionY.setTargetAtTime(y, now, 0.12);
  panner.positionZ.setTargetAtTime(z, now, 0.12);
}

function createPanner(ctx, x, z) {
  const panner = ctx.createPanner();
  panner.panningModel = 'HRTF';
  panner.distanceModel = 'inverse';
  panner.refDistance = 1;
  panner.maxDistance = 100;
  panner.rolloffFactor = 0;
  setPosition(panner, x, 0, z);
  return panner;
}

function buildGraph(inputStream) {
  const ctx = audioContext;
  const source = ctx.createMediaStreamSource(inputStream);
  const splitter = ctx.createChannelSplitter(2);
  const master = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9;
  limiter.knee.value = 8;
  limiter.ratio.value = 8;
  limiter.attack.value = 0.004;
  limiter.release.value = 0.22;
  master.gain.value = 0.86;

  const frontL = createPanner(ctx, -1.0, 1.35);
  const frontR = createPanner(ctx, 1.0, 1.35);
  const rearL = createPanner(ctx, -1.0, -0.95);
  const rearR = createPanner(ctx, 1.0, -0.95);
  const frontGainL = ctx.createGain();
  const frontGainR = ctx.createGain();
  const rearGainL = ctx.createGain();
  const rearGainR = ctx.createGain();

  splitter.connect(frontL, 0);
  splitter.connect(frontR, 1);
  splitter.connect(rearL, 0);
  splitter.connect(rearR, 1);
  frontL.connect(frontGainL); frontGainL.connect(master);
  frontR.connect(frontGainR); frontGainR.connect(master);
  rearL.connect(rearGainL); rearGainL.connect(master);
  rearR.connect(rearGainR); rearGainR.connect(master);

  const convolver = ctx.createConvolver();
  convolver.buffer = makeImpulse(ctx, 0.65, profiles[selectedMode].decay);
  const wetGain = ctx.createGain();
  source.connect(convolver);
  convolver.connect(wetGain);
  wetGain.connect(master);

  source.connect(splitter);
  master.connect(limiter);
  limiter.connect(ctx.destination);

  graph = { source, splitter, master, limiter, frontL, frontR, rearL, rearR,
            frontGainL, frontGainR, rearGainL, rearGainR, convolver, wetGain };
  applyProfile();
  return ctx;
}

function applyProfile() {
  if (!graph || !audioContext) return;
  const p = profiles[selectedMode];
  const t = audioContext.currentTime;
  graph.frontGainL.gain.setTargetAtTime(p.front * 0.50, t, 0.1);
  graph.frontGainR.gain.setTargetAtTime(p.front * 0.50, t, 0.1);
  graph.rearGainL.gain.setTargetAtTime(p.rear * 0.50, t, 0.1);
  graph.rearGainR.gain.setTargetAtTime(p.rear * 0.50, t, 0.1);
  graph.wetGain.gain.setTargetAtTime(p.wet, t, 0.1);
  graph.convolver.buffer = makeImpulse(audioContext, 0.65, p.decay);
  setPosition(graph.frontL, -1.0, 0, 1.35);
  setPosition(graph.frontR, 1.0, 0, 1.35);
  setPosition(graph.rearL, -1.0, 0, -0.95 - p.delay * 4);
  setPosition(graph.rearR, 1.0, 0, -0.95 - p.delay * 4);
}

async function startAudio() {
  clearError();
  ui.power.disabled = true;
  ui.statusTitle.textContent = 'Connecting to PC audio…';
  ui.statusCopy.textContent = 'Windows is preparing your audio stream.';
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      audio: true,
      video: { width: 16, height: 16, frameRate: 1 }
    });
    const videoTracks = stream.getVideoTracks();
    videoTracks.forEach(track => track.stop());
    const audioTracks = stream.getAudioTracks();
    if (!audioTracks.length || audioTracks[0].readyState !== 'live') {
      throw new Error('Windows did not provide a live system-audio stream. Check that your Windows output device is active, then try again.');
    }
    audioTracks[0].addEventListener('ended', stopAudio, { once: true });
    audioContext = new AudioContext({ latencyHint: 'interactive' });
    if (audioContext.state === 'suspended') await audioContext.resume();
    graph = null;
    buildGraph(stream);
    if (audioContext.state === 'suspended') await audioContext.resume();
    active = true;
    updateUI();
  } catch (error) {
    await stopAudio(false);
    showError(error && error.message ? error.message : 'Could not start system audio processing.');
    ui.statusTitle.textContent = 'Could not start';
    ui.statusCopy.textContent = 'Your normal audio should return automatically.';
  } finally {
    ui.power.disabled = false;
  }
}

async function stopAudio(update = true) {
  active = false;
  if (stream) {
    for (const track of stream.getTracks()) {
      try { track.stop(); } catch (_) {}
    }
    stream = null;
  }
  if (audioContext) {
    try { await audioContext.close(); } catch (_) {}
    audioContext = null;
  }
  graph = null;
  if (update) updateUI();
}

function updateUI() {
  ui.power.classList.toggle('is-on', active);
  ui.powerLabel.textContent = active ? 'TURN OFF 360° AUDIO' : 'TURN ON 360° AUDIO';
  ui.orb.classList.toggle('active', active);
  ui.dot.classList.toggle('on', active);
  ui.statusTitle.textContent = active ? 'You’re in the sound' : 'Ready when you are';
  ui.statusCopy.textContent = active
    ? `${profiles[selectedMode].label} mode is processing your PC audio.`
    : 'Your PC audio will be processed through your headphones.';
  ui.footer.textContent = active ? `ON · ${profiles[selectedMode].label.toUpperCase()} MODE` : 'OFF · Your normal sound is unchanged';
}

ui.cinema.addEventListener('click', () => selectMode('cinema'));
ui.studio.addEventListener('click', () => selectMode('studio'));
ui.power.addEventListener('click', async () => {
  if (active) await stopAudio();
  else await startAudio();
});
window.addEventListener('beforeunload', () => { void stopAudio(false); });
updateUI();
