/*
 * ============================================================================
 * TIMEMORE DOT — COFFEEOS LOCAL BARISTA STUDIO (app.js)
 * Kiến trúc lưu trữ 3 lớp (SQLite WAL + Auto-JSON trên ổ cứng + IndexedDB dự phòng)
 * Kết hợp trực tiếp Web Bluetooth BLE (TIMEMORE Open Scale Protocol 0xFFF0)
 * ============================================================================
 */

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

const $ = (id) => document.getElementById(id);

const FLAVOR_WHEEL_TAGS = [
  'Hoa nhài', 'Hoa cam', 'Cam Bergamot', 'Chanh vàng', 'Quả mọng Berry',
  'Dâu tây', 'Đào chín', 'Mơ vàng', 'Táo đỏ', 'Trà đen / Ô long',
  'Mật ong', 'Đường nâu', 'Caramel', 'Sô-cô-la đen', 'Hạt dẻ / Hạnh nhân', 'Rượu vang'
];

// ============================================================================
// 1. TRIPLE-LAYER STORAGE ENGINE (SQLite Server API + IndexedDB Offline Mirror)
// ============================================================================
const IDB_NAME = 'TimemoreCoffeeOS_Vault';
const IDB_STORE = 'app_state';

function openIDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbSaveState(state) {
  try {
    const db = await openIDB();
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(state, 'snapshot');
  } catch (_) {}
}

async function idbLoadState() {
  try {
    const db = await openIDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get('snapshot');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch (_) {
    return null;
  }
}

let appState = { beans: [], gear: [], recipes: [], brews: [], settings: {} };
let vaultInfo = { dbPath: 'data/coffee_studio.sqlite3', latestJsonPath: 'data/latest_backup.json', dbSizeKB: 0, backups: [] };
let backendOnline = false;
let selectedBrewId = null;

async function apiCall(path, body = null) {
  const opts = body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : { method: 'GET' };
  const resp = await fetch(path, opts);
  const json = await resp.json();
  if (!resp.ok || !json.ok) throw new Error(json.error || `HTTP ${resp.status}`);
  return json;
}

async function initStorage() {
  try {
    const res = await apiCall('/api/state');
    appState = res.state;
    vaultInfo = res.vault;
    backendOnline = true;

    // Tự động di chuyển (migrate) dữ liệu cũ trong localStorage (nếu có từ phiên bản trước) lên ổ cứng SQLite!
    const legacyRaw = localStorage.getItem('timemore_brew_logs');
    if (legacyRaw && !localStorage.getItem('timemore_migrated_v2')) {
      const legacyLogs = JSON.parse(legacyRaw);
      if (Array.isArray(legacyLogs) && legacyLogs.length > 0 && appState.brews.length === 0) {
        for (const old of legacyLogs) {
          const migrated = {
            id: 'brew_' + Math.random().toString(36).slice(2, 10),
            createdAt: old.date || new Date().toISOString(),
            beanId: appState.beans[0]?.id || '',
            beanName: old.bean || 'Mẻ pha trước đây',
            method: old.mode || 'pourover',
            recipeName: old.recipe || 'V60',
            grinderName: '',
            grindSize: old.grind || '',
            brewerName: '',
            temp: old.temp || 92,
            dose: old.dose || 15,
            yieldWeight: old.yieldWeight || 240,
            timeSec: old.timeSec || 150,
            peakFlow: old.peakFlow || 0,
            tds: old.tds || null,
            ey: old.ey || null,
            rating: old.rating || 4,
            extractionFeel: 'balanced',
            flavors: [],
            sensory: { aroma: 8, acidity: 7, sweetness: 8, body: 7, aftertaste: 8, balance: 8 },
            notes: old.notes || '',
            pours: [],
            curve: old.curve || [],
            autoDeduct: false
          };
          const up = await apiCall('/api/upsert', { collection: 'brews', item: migrated });
          appState = up.state;
          vaultInfo = up.vault;
        }
      }
      localStorage.setItem('timemore_migrated_v2', '1');
    }

    await idbSaveState(appState);
  } catch (_) {
    // Fallback sang IndexedDB nếu người dùng mở file tĩnh không qua server.py
    backendOnline = false;
    const cached = await idbLoadState();
    if (cached) appState = cached;
  }
  updateVaultIndicators();
  renderAllViews();
}

async function saveItem(collection, item) {
  if (backendOnline) {
    const res = await apiCall('/api/upsert', { collection, item });
    appState = res.state;
    vaultInfo = res.vault;
  } else {
    const list = appState[collection];
    const idx = list.findIndex((x) => x.id === item.id);
    if (idx >= 0) list[idx] = item;
    else list.unshift(item);
  }
  await idbSaveState(appState);
  updateVaultIndicators();
  renderAllViews();
}

async function removeItem(collection, id) {
  if (backendOnline) {
    const res = await apiCall('/api/delete', { collection, id });
    appState = res.state;
    vaultInfo = res.vault;
  } else {
    appState[collection] = appState[collection].filter((x) => x.id !== id);
  }
  await idbSaveState(appState);
  updateVaultIndicators();
  renderAllViews();
}

function updateVaultIndicators() {
  if (backendOnline) {
    $('vaultSidebarTitle').textContent = `🛡️ Đã lưu ổ cứng (${vaultInfo.dbSizeKB} KB)`;
    $('vaultSidebarSub').textContent = `SQLite WAL + ${vaultInfo.backups.length} bản Backup JSON`;
    $('vaultModeBadge').textContent = 'SQLite WAL + Auto-JSON Active';
    $('vaultModeBadge').className = 'badge green';
  } else {
    $('vaultSidebarTitle').textContent = '⚠️ Chế độ IndexedDB trình duyệt';
    $('vaultSidebarSub').textContent = 'Chạy ./start.sh để lưu trực tiếp xuống ổ cứng';
    $('vaultModeBadge').textContent = 'IndexedDB Offline Mode';
    $('vaultModeBadge').className = 'badge gold';
  }
  $('vaultDbPath').textContent = vaultInfo.dbPath || 'data/coffee_studio.sqlite3';
  $('vaultDbSize').textContent = vaultInfo.dbSizeKB || 0;
  $('vaultJsonPath').textContent = vaultInfo.latestJsonPath || 'data/latest_backup.json';
}

// ============================================================================
// 2. SMART SCALE BLE ENGINE & LIVE TELEMETRY
// ============================================================================
const SERVICE_UUID = 0xfff0;
const NOTIFY_CHAR_UUID = 0xfff1;
const WRITE_CHAR_UUID = 0xfff2;
const DIS_SERVICE_UUID = 0x180a;

let bleDevice = null;
let writeChar = null;
let notifyChar = null;
let manualDisconnect = false;
let wakeLock = null;
let audioCtx = null;

let workflowMode = 'pourover'; // 'pourover' | 'espresso' | 'manual'
let rawWeight = 0.0;
let currentWeight = 0.0;
let currentFlow = 0.0;
let peakFlow = 0.0;
let scaleUnit = 'g';
let recentWeights = [];
let isStable = true;

let scaleTimerSec = 0;
let timerRunning = false;
let localTimerStartMs = 0;
let localTimerBaseSec = 0;

// Auto-Brew state machine
let autoState = 'off';
let cupDetectMs = 0;
let lowFlowStartMs = 0;
let swirlLocked = false;
let lastStepChimed = -1;

// Active Pour Stage Auto-Detector (DiFluid style)
let pourPulses = [];
let activePulse = null;

// Live Curve & Ghost Curve
let chartPoints = [];
let ghostPoints = JSON.parse(localStorage.getItem('timemore_ghost_curve') || 'null');
const MAX_POINTS = 1200;

let demoTimer = null;
let demoStartMs = 0;

function logBle(msg) {
  const ts = new Date().toLocaleTimeString('vi-VN', { hour12: false });
  $('bleRawLog').textContent = `[${ts}] ${msg}\n` + $('bleRawLog').textContent.slice(0, 3500);
}

function playChime(f1 = 880, durMs = 130, f2 = 0) {
  if (!$('soundToggle').checked) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f1, now);
    if (f2 > 0) osc.frequency.setValueAtTime(f2, now + durMs / 2000);
    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durMs / 1000);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + durMs / 1000);
  } catch (_) {}
}

async function acquireWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    $('wakeMini').textContent = 'Giữ sáng: Bật';
    $('wakeMini').style.color = 'var(--green)';
    wakeLock.addEventListener('release', () => {
      $('wakeMini').textContent = 'Giữ sáng: Tắt';
      $('wakeMini').style.color = 'var(--muted)';
    });
  } catch (_) {}
}

function buildTimemoreFrame(opcode, cmd, payload = []) {
  const len = payload.length;
  const body = [0xa5, 0x5a, opcode, cmd, (len >> 8) & 0xff, len & 0xff, ...payload];
  let crc = 0xffff;
  for (const b of body) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = (crc & 1) ? ((crc >> 1) ^ 0xa001) : (crc >> 1);
  }
  return new Uint8Array([...body, (crc >> 8) & 0xff, crc & 0xff]);
}

function toHex(u8) {
  return Array.from(u8).map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
}

async function sendBleFrame(frame, label) {
  logBle(`TX (${label}): ${toHex(frame)}`);
  if (!writeChar) return;
  try {
    if (writeChar.properties.writeWithoutResponse) await writeChar.writeValueWithoutResponse(frame);
    else await writeChar.writeValue(frame);
  } catch (err) {
    logBle(`Lỗi gửi ${label}: ${err.message}`);
  }
}

async function cmdTare() {
  await sendBleFrame(buildTimemoreFrame(0x03, 0x0d, []), 'TARE');
  lastStepChimed = -1;
  if (demoTimer) { rawWeight = 0; currentWeight = 0; refreshLiveStudio(); }
}

async function cmdTimerStart() {
  await sendBleFrame(buildTimemoreFrame(0x03, 0x02, [0x01]), 'TIMER_START');
  setTimerRunning(true);
  playChime(784, 120, 988);
}

async function cmdTimerPause() {
  await sendBleFrame(buildTimemoreFrame(0x03, 0x02, [0x02]), 'TIMER_PAUSE');
  setTimerRunning(false);
}

async function cmdTimerReset() {
  await sendBleFrame(buildTimemoreFrame(0x03, 0x02, [0x03]), 'TIMER_RESET');
  setTimerRunning(false);
  localTimerBaseSec = 0;
  scaleTimerSec = 0;
  peakFlow = 0;
  lastStepChimed = -1;
  pourPulses = [];
  activePulse = null;
  chartPoints = [];
  $('activeStageSummary').style.display = 'none';
  refreshLiveStudio();
  drawLiveChart();
}

function setTimerRunning(running) {
  if (running && !timerRunning) {
    localTimerStartMs = performance.now();
    timerRunning = true;
  } else if (!running && timerRunning) {
    localTimerBaseSec = getTimerSeconds();
    timerRunning = false;
  }
  $('lblTimerBtn').textContent = timerRunning ? 'TẠM DỪNG GIỜ' : 'BẮT ĐẦU GIỜ';
  $('timerStatusBadge').textContent = timerRunning ? 'Đang chiết xuất' : 'Dừng';
  $('timerStatusBadge').className = timerRunning ? 'badge green' : 'badge';
}

function getTimerSeconds() {
  if (!timerRunning) return localTimerBaseSec;
  return localTimerBaseSec + Math.floor((performance.now() - localTimerStartMs) / 1000);
}

function getExactSeconds() {
  if (!timerRunning) return localTimerBaseSec;
  return localTimerBaseSec + (performance.now() - localTimerStartMs) / 1000;
}

function formatMMSS(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// Active Pour Stage Auto-Detector
function trackPourPulses(sec, w, flow) {
  if (!timerRunning || swirlLocked) return;
  if (flow >= 1.4) {
    if (!activePulse) {
      activePulse = { startSec: Math.floor(sec), startW: w, endSec: Math.floor(sec), endW: w, sumFlow: flow, samples: 1 };
    } else {
      activePulse.endSec = Math.floor(sec);
      activePulse.endW = w;
      activePulse.sumFlow += flow;
      activePulse.samples += 1;
    }
  } else if (activePulse) {
    const added = activePulse.endW - activePulse.startW;
    if (added >= 8.0 && activePulse.samples >= 4) {
      pourPulses.push({
        index: pourPulses.length + 1,
        startSec: activePulse.startSec,
        endSec: Math.max(activePulse.startSec + 1, activePulse.endSec),
        addedGrams: Number(added.toFixed(1)),
        targetWeight: Number(activePulse.endW.toFixed(1)),
        avgFlow: Number((activePulse.sumFlow / activePulse.samples).toFixed(1))
      });
    }
    activePulse = null;
  }
}

// Smart Auto-Brew State Machine
async function toggleAutoBrew() {
  if (autoState !== 'off') {
    autoState = 'off';
    syncAutoArmUI();
    refreshLiveStudio();
    return;
  }
  $('activeStageSummary').style.display = 'none';
  if (workflowMode === 'espresso') {
    await cmdTimerReset();
    if (currentWeight > 12.0) {
      await cmdTare();
      autoState = 'armed_drop';
    } else {
      autoState = 'wait_cup';
    }
  } else {
    await cmdTare();
    await cmdTimerReset();
    autoState = 'armed_drop';
  }
  playChime(660, 100);
  syncAutoArmUI();
  refreshLiveStudio();
}

function syncAutoArmUI() {
  const on = autoState !== 'off';
  $('btnAutoArm').classList.toggle('active-green', on);
  const map = {
    off: 'AUTO-BREW: TẮT',
    wait_cup: 'CHỜ ĐẶT TÁCH...',
    stabilizing_cup: 'ĐANG TARE TÁCH...',
    armed_drop: 'CHỜ GIỌT ĐẦU...',
    extracting: 'AUTO ĐANG CHẠY',
    finished: 'AUTO HOÀN TẤT'
  };
  $('lblAutoArm').textContent = map[autoState] || 'AUTO-BREW';
}

function stepAutoStateMachine() {
  const now = performance.now();
  if (autoState === 'wait_cup') {
    if (currentWeight >= 15.0) {
      autoState = 'stabilizing_cup';
      cupDetectMs = now;
      syncAutoArmUI();
    }
  } else if (autoState === 'stabilizing_cup') {
    if (currentWeight < 10.0) {
      autoState = 'wait_cup';
      syncAutoArmUI();
    } else if (isStable && now - cupDetectMs >= 650) {
      cmdTare();
      autoState = 'armed_drop';
      playChime(880, 90);
      syncAutoArmUI();
    }
  } else if (autoState === 'armed_drop') {
    const trig = workflowMode === 'espresso' ? 0.4 : 0.6;
    if (currentWeight >= trig) {
      autoState = 'extracting';
      lowFlowStartMs = 0;
      cmdTimerStart();
      syncAutoArmUI();
    }
  } else if (autoState === 'extracting') {
    if (workflowMode === 'espresso' && currentWeight >= 10.0 && getExactSeconds() >= 8) {
      if (currentFlow <= 0.2) {
        if (lowFlowStartMs === 0) lowFlowStartMs = now;
        else if (now - lowFlowStartMs >= 2400) {
          cmdTimerPause();
          autoState = 'finished';
          const sec = getTimerSeconds();
          const avg = sec > 0 ? (currentWeight / sec).toFixed(2) : '0.00';
          $('activeStageSummary').style.display = 'inline-flex';
          $('activeStageSummary').textContent = `✓ Chốt Shot: ${currentWeight.toFixed(1)}g • ${sec}s • ${avg}g/s`;
          playChime(988, 180, 1318);
          syncAutoArmUI();
        }
      } else {
        lowFlowStartMs = 0;
      }
    }
  }
}

function handleBlePacket(event) {
  const dv = event.target.value;
  const bytes = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);

  if (bytes.length >= 8 && bytes[0] === 0xa5 && bytes[1] === 0x5a) {
    const cmd = bytes[3];
    const len = (bytes[4] << 8) | bytes[5];

    if (cmd === 0x01 && len >= 8 && bytes.length >= 6 + len) {
      const w = dv.getInt32(6, false) / 10.0;
      const f = Math.max(0, dv.getInt16(10, false) / 10.0);
      const t = dv.getUint16(12, false);
      ingestSample(w, f, t);
      return;
    }
    if (cmd === 0x02 && len >= 1) {
      const st = dv.getUint8(6);
      if (st === 1) setTimerRunning(true);
      else if (st === 2) setTimerRunning(false);
      else if (st === 3) { setTimerRunning(false); localTimerBaseSec = 0; scaleTimerSec = 0; }
      refreshLiveStudio();
      return;
    }
    if (cmd === 0x05 && len >= 2) {
      const bars = dv.getUint8(6);
      const pct = dv.getUint8(7);
      $('batMini').textContent = `Pin: ${pct}% (${bars}/4)`;
      return;
    }
    if (cmd === 0x06 && len >= 1) {
      scaleUnit = dv.getUint8(6) === 1 ? 'oz' : 'g';
      $('unitText').textContent = scaleUnit;
      $('valUnit').textContent = scaleUnit;
      return;
    }
    if (cmd === 0x10 && len >= 1) {
      const fw = new TextDecoder().decode(bytes.slice(6, 6 + len));
      $('hwDeviceLabel').textContent = `${bleDevice?.name || 'Timemore Dot'} • FW: ${fw}`;
      return;
    }
  }
  logBle(`RX (${bytes.length}B): ${toHex(bytes)}`);
}

function ingestSample(wSample, fSample, tSample = null) {
  rawWeight = wSample;
  recentWeights.push(wSample);
  if (recentWeights.length > 6) recentWeights.shift();
  if (recentWeights.length >= 4) {
    isStable = Math.max(...recentWeights) - Math.min(...recentWeights) <= 0.2;
  }

  if ($('smoothToggle').checked) {
    const alpha = Math.abs(wSample - currentWeight) > 1.2 ? 0.85 : 0.48;
    currentWeight = currentWeight + alpha * (wSample - currentWeight);
    if (Math.abs(currentWeight) < 0.06) currentWeight = 0.0;
  } else {
    currentWeight = wSample;
  }

  currentFlow = swirlLocked ? 0 : fSample;
  if (currentFlow > peakFlow) peakFlow = currentFlow;

  if (tSample !== null && tSample !== scaleTimerSec) {
    scaleTimerSec = tSample;
    localTimerBaseSec = tSample;
    if (timerRunning) localTimerStartMs = performance.now();
  }

  stepAutoStateMachine();
  const exactSec = getExactSeconds();
  trackPourPulses(exactSec, currentWeight, currentFlow);

  if (!swirlLocked && (timerRunning || chartPoints.length > 0 || Math.abs(currentWeight) >= 0.3)) {
    const tVal = timerRunning ? exactSec : (chartPoints.length ? chartPoints[chartPoints.length - 1].t + 0.1 : 0);
    chartPoints.push({
      t: Number(tVal.toFixed(2)),
      w: Number(Math.max(0, currentWeight).toFixed(1)),
      f: Number(currentFlow.toFixed(1))
    });
    if (chartPoints.length > MAX_POINTS) chartPoints.shift();
    drawLiveChart();
  }

  refreshLiveStudio();
}

async function connectScaleGatt() {
  if (!bleDevice) return;
  $('bleStatusText').textContent = 'Đang kết nối...';
  const server = await bleDevice.gatt.connect();
  const svc = await server.getPrimaryService(SERVICE_UUID);
  notifyChar = await svc.getCharacteristic(NOTIFY_CHAR_UUID);
  writeChar = await svc.getCharacteristic(WRITE_CHAR_UUID);

  await notifyChar.startNotifications();
  notifyChar.addEventListener('characteristicvaluechanged', handleBlePacket);

  $('bleDot').classList.add('connected');
  $('bleStatusText').textContent = bleDevice.name || 'Timemore Dot';
  $('hwDeviceLabel').textContent = `${bleDevice.name || 'Timemore Dot'} (Đã kết nối)`;
  $('connectBtn').textContent = 'Ngắt BLE';
  $('connectBtn').className = 'btn-danger';

  acquireWakeLock();
  logBle(`Đã kết nối tới ${bleDevice.name || 'Timemore Dot'}`);
  setTimeout(() => {
    sendBleFrame(buildTimemoreFrame(0x02, 0x05, []), 'READ_BATTERY');
    setTimeout(() => sendBleFrame(buildTimemoreFrame(0x02, 0x10, []), 'READ_FW'), 180);
  }, 320);
}

async function toggleBleConnection() {
  if (bleDevice && bleDevice.gatt.connected) {
    manualDisconnect = true;
    bleDevice.gatt.disconnect();
    return;
  }
  stopDemo();
  manualDisconnect = false;
  if (!navigator.bluetooth) {
    alert('Hãy mở trang qua http://localhost:... bằng Google Chrome hoặc Microsoft Edge để dùng Web Bluetooth!');
    return;
  }
  try {
    const opts = $('chkAcceptAllBle').checked
      ? { acceptAllDevices: true, optionalServices: [SERVICE_UUID, DIS_SERVICE_UUID, 0x180f] }
      : {
          filters: [
            { services: [SERVICE_UUID] },
            { namePrefix: 'TIMEMORE' },
            { namePrefix: 'Timemore' },
            { namePrefix: 'TES' }
          ],
          optionalServices: [SERVICE_UUID, DIS_SERVICE_UUID, 0x180f]
        };
    bleDevice = await navigator.bluetooth.requestDevice(opts);
    bleDevice.addEventListener('gattserverdisconnected', () => {
      $('bleDot').classList.remove('connected');
      $('bleStatusText').textContent = 'Đã ngắt kết nối';
      $('connectBtn').textContent = 'Kết nối BLE';
      $('connectBtn').className = 'btn-gold';
      writeChar = null;
      notifyChar = null;
      if (!manualDisconnect && $('chkAutoReconnect').checked && bleDevice) {
        setTimeout(() => {
          if (!manualDisconnect && bleDevice && !bleDevice.gatt.connected) {
            connectScaleGatt().catch(() => {});
          }
        }, 2000);
      }
    });
    await connectScaleGatt();
  } catch (err) {
    logBle(`Huỷ/lỗi kết nối: ${err.message}`);
    $('bleStatusText').textContent = 'Chưa kết nối cân';
  }
}

// ============================================================================
// 3. LIVE STUDIO RENDERING & CHARTS
// ============================================================================
function getSelectedRecipe() {
  const id = $('prepRecipeSelect').value;
  if (!id) return null; // Chế độ Không dùng công thức (Optional)
  return appState.recipes.find((r) => r.id === id) || null;
}

function refreshLiveStudio() {
  const dose = Math.max(0.5, parseFloat($('prepDoseInput').value) || 15);
  const customRatio = parseFloat($('prepTargetRatio').value);
  const dispW = Math.abs(currentWeight) < 0.05 ? 0.0 : currentWeight;
  const sec = getTimerSeconds();

  $('valWeight').textContent = dispW.toFixed(1);
  $('valFlow').textContent = currentFlow.toFixed(1);
  $('valPeakFlow').textContent = peakFlow.toFixed(1);
  $('valTimer').textContent = formatMMSS(sec);
  $('valRatio').textContent = `1 : ${dispW > 0 ? (dispW / dose).toFixed(2).replace(/\.00$/, '.0').replace(/(\.\d)0$/, '$1') : '0.0'}`;
  $('valAvgFlow').textContent = `TB: ${sec > 0 && dispW > 0 ? (dispW / sec).toFixed(1) : '0.0'} g/s`;

  // Chỉ hiển thị đếm "Đợt rót" khi ở chế độ Pour-Over
  $('pourPulsesTag').style.display = workflowMode === 'pourover' ? 'inline' : 'none';
  $('pourPulsesTag').textContent = `Đợt rót nhận diện: ${pourPulses.length + (activePulse ? 1 : 0)}`;

  $('stableBadge').textContent = isStable ? '● Ổn định' : '◌ Đang dao động';
  $('stableBadge').className = isStable ? 'badge green' : 'badge gold';

  // Flow Pace Gauge
  const maxScale = workflowMode === 'espresso' ? 5.0 : 12.0;
  const sweetMin = workflowMode === 'espresso' ? 1.0 : 4.0;
  const sweetMax = workflowMode === 'espresso' ? 2.6 : 7.5;
  $('paceFillBar').style.width = `${Math.min(100, (currentFlow / maxScale) * 100).toFixed(1)}%`;
  if (currentFlow < 0.2) {
    $('paceFillBar').style.background = 'var(--blue)';
    $('paceFeedback').textContent = workflowMode === 'espresso' ? 'Chờ dòng chảy' : 'Đang nghỉ / Chờ rót';
  } else if (currentFlow < sweetMin) {
    $('paceFillBar').style.background = 'var(--blue)';
    $('paceFeedback').textContent = 'Dòng chảy chậm';
  } else if (currentFlow <= sweetMax) {
    $('paceFillBar').style.background = 'var(--green)';
    $('paceFeedback').textContent = '✓ Tốc độ chuẩn!';
  } else {
    $('paceFillBar').style.background = 'var(--red)';
    $('paceFeedback').textContent = workflowMode === 'espresso' ? '⚠ Chảy hơi nhanh!' : '⚠ Rót hơi nhanh!';
  }

  const rec = getSelectedRecipe();
  const box = $('stepsContainer');

  // 1. Chế độ Thủ công
  if (workflowMode === 'manual') {
    box.innerHTML = '';
    const hasGoal = !isNaN(customRatio) && customRatio > 0;
    $('valTargetWater').textContent = hasGoal ? `Đích 1:${customRatio} → ${(dose * customRatio).toFixed(1)} g` : 'Pha tự do';
    $('coachText').textContent = swirlLocked
      ? '🔒 Đang KHOÁ LẮC PHỄU — Nhấn [P] sau khi đặt xuống để tiếp tục vẽ đồ thị'
      : 'Chế độ Thủ công — [Space] Tare • [S] Bấm giờ • [R] Reset';
    return;
  }

  // 2. Khi KHÔNG chọn Công thức bước (Mặc định của Espresso & Tuỳ chọn Rót tự do của Pour-Over)
  if (!rec) {
    const hasTarget = !isNaN(customRatio) && customRatio > 0;
    const goalG = hasTarget ? Number((dose * customRatio).toFixed(1)) : 0;
    $('valTargetWater').textContent = hasTarget ? `Đích (1:${customRatio}): ${goalG} g` : 'Tự do (Không giới hạn)';

    if (hasTarget) {
      const pct = Math.min(100, Math.max(0, (dispW / goalG) * 100));
      const done = dispW >= goalG - 0.2;
      if (done && lastStepChimed < 1) {
        lastStepChimed = 1;
        playChime(1046, 200, 1318);
      }
      const actionWord = workflowMode === 'espresso' ? 'Chiết xuất Espresso' : 'Rót tự do theo tỉ lệ';
      box.innerHTML = `
        <div class="step-box ${done ? 'done' : 'active'}">
          <div class="fill" style="width:${pct.toFixed(1)}%"></div>
          <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
            <strong>${actionWord} (Tỉ lệ 1 : ${customRatio})</strong>
            <span>Đích: <strong>${goalG}g</strong> ${done ? '✓ Đã đạt!' : `(Còn ${(goalG - dispW).toFixed(1)}g)`}</span>
          </div>
        </div>`;
    } else {
      box.innerHTML = '';
    }

    if (swirlLocked) {
      $('coachText').textContent = '🔒 Đang KHOÁ LẮC PHỄU — Nhấn [P] khi đặt lại phễu xuống cân';
    } else if (autoState === 'wait_cup') {
      $('coachText').textContent = '1️⃣ Đặt tách Espresso (> 15g) lên cân — Hệ thống sẽ tự động Tare về 0!';
    } else if (autoState === 'stabilizing_cup') {
      $('coachText').textContent = '⏳ Đang chờ tách đứng yên ổn định để tự động Tare...';
    } else if (autoState === 'armed_drop') {
      $('coachText').textContent = workflowMode === 'espresso'
        ? '2️⃣ Đã Tare tách! Bật máy pha — Đồng hồ tự đếm ngay giọt Espresso đầu tiên!'
        : '2️⃣ Đã Tare! Bắt đầu rót nước — Đồng hồ sẽ tự động chạy ngay khi rót!';
    } else if (hasTarget && dispW >= goalG - 0.2) {
      $('coachText').textContent = workflowMode === 'espresso'
        ? `✅ Đạt đích ${goalG}g (1:${customRatio})! Cân sẽ tự chốt thời gian khi dòng chảy dừng.`
        : `🎉 Đã rót đủ ${goalG}g (1:${customRatio})! Chờ nước rút hết rồi bấm "LƯU NHẬT KÝ".`;
    } else if (workflowMode === 'espresso') {
      $('coachText').textContent = hasTarget
        ? `Chiết xuất Espresso (${dose}g → ${goalG}g, tỉ lệ 1:${customRatio}) • Còn ${(goalG - dispW).toFixed(1)}g`
        : 'Chiết xuất Espresso tự do — Nhấn [A] để bật Auto-Tare tách & Tự đếm/dừng giờ';
    } else {
      $('coachText').textContent = hasTarget
        ? `Rót tự do theo đích 1:${customRatio} (${goalG}g) — Bạn có thể đổi tỉ lệ ở ô "Tỉ lệ 1:X" hoặc xoá trống`
        : 'Rót tự do không áp công thức — Nhấn [A] để tự đếm giờ khi bắt đầu rót';
    }
    return;
  }

  // 3. Khi người dùng CHỦ ĐỘNG chọn 1 Công thức dẫn bước (VD: Tetsu 4:6, Hoffmann, V60 3 đợt...)
  const ratioToUse = (!isNaN(customRatio) && customRatio > 0) ? customRatio : (rec.ratio || 16);
  const totalWater = Math.round(dose * ratioToUse);
  $('valTargetWater').textContent = `Mục tiêu: ${totalWater} g`;

  const steps = rec.steps || [];
  let activeIdx = steps.findIndex((s) => dispW < dose * s.ratioEnd - 0.5);
  if (activeIdx === -1) activeIdx = steps.length;

  if (activeIdx > lastStepChimed && activeIdx > 0) {
    lastStepChimed = activeIdx;
    playChime(880 + activeIdx * 75, 150);
  }

  box.innerHTML = steps.map((st, idx) => {
    const prevG = idx === 0 ? 0 : Math.round(dose * steps[idx - 1].ratioEnd);
    const goalG = Math.round(dose * st.ratioEnd);
    let cls = '';
    let pct = 0;
    if (idx < activeIdx) { cls = 'done'; pct = 100; }
    else if (idx === activeIdx) {
      cls = 'active';
      pct = Math.min(100, Math.max(0, ((dispW - prevG) / Math.max(1, goalG - prevG)) * 100));
    }
    return `
      <div class="step-box ${cls}">
        <div class="fill" style="width:${pct.toFixed(1)}%"></div>
        <div><strong>${st.label}</strong></div>
        <div>Mốc: <strong>${goalG}g</strong> (~${formatMMSS(st.timeSec || 0)})</div>
        ${st.cue ? `<div class="cue">${st.cue}</div>` : ''}
      </div>`;
  }).join('');

  if (swirlLocked) {
    $('coachText').textContent = '🔒 Đang KHOÁ LẮC PHỄU (Không ghi nhiễu đồ thị) — Nhấn [P] khi đặt lại phễu';
  } else if (autoState === 'armed_drop') {
    $('coachText').textContent = `Đã chọn "${rec.name}" & Tare về 0 — Bắt đầu rót bước 1 để đồng hồ tự chạy!`;
  } else if (activeIdx >= steps.length && steps.length > 0) {
    $('coachText').textContent = `🎉 Hoàn tất ${totalWater}g theo "${rec.name}"! Chờ chiết xuất xong và bấm "LƯU NHẬT KÝ".`;
  } else if (steps[activeIdx]) {
    const cur = steps[activeIdx];
    const goal = Math.round(dose * cur.ratioEnd);
    $('coachText').textContent = `${cur.label} → Tới ${goal}g (Còn ${(goal - dispW).toFixed(1)}g) • ${cur.cue || ''}`;
  }
}

function drawCurveOnCanvas(canvasEl, livePts, ghostPts = null) {
  const ctx = canvasEl.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvasEl.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  if (canvasEl.width !== Math.floor(rect.width * dpr) || canvasEl.height !== Math.floor(rect.height * dpr)) {
    canvasEl.width = Math.floor(rect.width * dpr);
    canvasEl.height = Math.floor(rect.height * dpr);
  }
  ctx.save();
  ctx.scale(dpr, dpr);
  const W = rect.width;
  const H = rect.height;
  ctx.clearRect(0, 0, W, H);

  ctx.strokeStyle = '#192130';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 3; i++) {
    const y = (H / 4) * i;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }

  const hasLive = Array.isArray(livePts) && livePts.length >= 2;
  const hasGhost = Array.isArray(ghostPts) && ghostPts.length >= 2;
  if (!hasLive && !hasGhost) {
    ctx.fillStyle = '#5f6c82';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('Đồ thị khối lượng & tốc độ dòng chảy thời gian thực sẽ vẽ tại đây...', 18, H / 2);
    ctx.restore();
    return;
  }

  const all = [...(hasLive ? livePts : []), ...(hasGhost ? ghostPts : [])];
  const maxT = Math.max(15, ...all.map((p) => p.t));
  let maxY = 45;
  for (const p of all) {
    if (p.w > maxY) maxY = p.w;
    if (p.f * 10 > maxY) maxY = p.f * 10;
  }
  maxY *= 1.12;

  const pad = 14;
  const xOf = (t) => pad + (t / maxT) * (W - pad * 2);
  const yOf = (v) => pad + (H - pad * 2) - (Math.min(maxY, Math.max(0, v)) / maxY) * (H - pad * 2);

  if (hasGhost) {
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(184, 128, 255, 0.68)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ghostPts.forEach((p, i) => (i === 0 ? ctx.moveTo(xOf(p.t), yOf(p.w)) : ctx.lineTo(xOf(p.t), yOf(p.w))));
    ctx.stroke();
    ctx.restore();
  }

  if (hasLive) {
    // Flow shaded area
    ctx.fillStyle = 'rgba(78, 165, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(xOf(livePts[0].t), yOf(0));
    livePts.forEach((p) => ctx.lineTo(xOf(p.t), yOf(p.f * 10)));
    ctx.lineTo(xOf(livePts[livePts.length - 1].t), yOf(0));
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#4ea5ff';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    livePts.forEach((p, i) => (i === 0 ? ctx.moveTo(xOf(p.t), yOf(p.f * 10)) : ctx.lineTo(xOf(p.t), yOf(p.f * 10))));
    ctx.stroke();

    ctx.strokeStyle = '#eab044';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    livePts.forEach((p, i) => (i === 0 ? ctx.moveTo(xOf(p.t), yOf(p.w)) : ctx.lineTo(xOf(p.t), yOf(p.w))));
    ctx.stroke();
  }
  ctx.restore();
}

function drawLiveChart() {
  drawCurveOnCanvas($('liveCanvas'), chartPoints, ghostPoints);
}

// ============================================================================
// 4. 6-AXIS SENSORY RADAR CHART & SCA BREWING CONTROL CHART
// ============================================================================
function drawSensoryRadar(canvasEl, sensoryObj) {
  const ctx = canvasEl.getContext('2d');
  const W = canvasEl.width;
  const H = canvasEl.height;
  ctx.clearRect(0, 0, W, H);

  const axes = [
    { key: 'aroma', label: 'Hương' },
    { key: 'acidity', label: 'Chua sáng' },
    { key: 'sweetness', label: 'Ngọt' },
    { key: 'body', label: 'Body' },
    { key: 'aftertaste', label: 'Hậu vị' },
    { key: 'balance', label: 'Cân bằng' }
  ];
  const cx = W / 2;
  const cy = H / 2;
  const R = Math.min(W, H) * 0.34;

  // Web rings
  for (let lv = 2; lv <= 10; lv += 2) {
    const r = (lv / 10) * R;
    ctx.strokeStyle = lv === 10 ? '#2e3950' : '#1d2433';
    ctx.lineWidth = 1;
    ctx.beginPath();
    axes.forEach((_, i) => {
      const ang = -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
      const x = cx + Math.cos(ang) * r;
      const y = cy + Math.sin(ang) * r;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
  }

  // Spokes & Labels
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillStyle = '#9aa6ba';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  axes.forEach((ax, i) => {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
    ctx.strokeStyle = '#222b3c';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * R, cy + Math.sin(ang) * R);
    ctx.stroke();

    const lx = cx + Math.cos(ang) * (R + 22);
    const ly = cy + Math.sin(ang) * (R + 18);
    ctx.fillText(ax.label, lx, ly);
  });

  // Data polygon
  ctx.fillStyle = 'rgba(234, 176, 68, 0.25)';
  ctx.strokeStyle = '#eab044';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  axes.forEach((ax, i) => {
    const val = Math.max(1, Math.min(10, Number(sensoryObj?.[ax.key] || 7)));
    const r = (val / 10) * R;
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
    const x = cx + Math.cos(ang) * r;
    const y = cy + Math.sin(ang) * r;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawScaControlChart() {
  const c = $('scaCanvas');
  if (!c) return;
  const ctx = c.getContext('2d');
  const W = c.width;
  const H = c.height;
  ctx.clearRect(0, 0, W, H);

  const padL = 44, padR = 18, padT = 18, padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  // EY axis: 14% .. 26%, TDS axis (Filter normalized): 0.9% .. 1.8%
  const minEY = 14, maxEY = 26;
  const minTDS = 0.9, maxTDS = 1.8;
  const xOf = (ey) => padL + ((Math.min(maxEY, Math.max(minEY, ey)) - minEY) / (maxEY - minEY)) * plotW;
  const yOf = (tds) => padT + plotH - ((Math.min(maxTDS, Math.max(minTDS, tds)) - minTDS) / (maxTDS - minTDS)) * plotH;

  // Axes & Grid
  ctx.strokeStyle = '#1e2636';
  ctx.lineWidth = 1;
  for (let ey = 16; ey <= 24; ey += 2) {
    const x = xOf(ey);
    ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + plotH); ctx.stroke();
  }
  for (let tds = 1.0; tds <= 1.7; tds += 0.2) {
    const y = yOf(tds);
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
  }

  // SCA Ideal Golden Cup Zone (EY 18-22%, TDS 1.15-1.45%)
  const gx0 = xOf(18), gx1 = xOf(22);
  const gy0 = yOf(1.45), gy1 = yOf(1.15);
  ctx.fillStyle = 'rgba(52, 214, 131, 0.14)';
  ctx.strokeStyle = 'rgba(52, 214, 131, 0.55)';
  ctx.fillRect(gx0, gy0, gx1 - gx0, gy1 - gy0);
  ctx.strokeRect(gx0, gy0, gx1 - gx0, gy1 - gy0);

  ctx.fillStyle = '#34d683';
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillText('SCA GOLDEN ZONE', gx0 + 6, gy0 + 13);

  // Labels
  ctx.fillStyle = '#7e8ba3';
  ctx.font = '10px system-ui, sans-serif';
  ctx.fillText('Non / Chua (Under)', padL + 6, padT + plotH - 8);
  ctx.fillText('Đắng / Quá (Over)', padL + plotW - 92, padT + 14);
  ctx.fillText('Chiết xuất EY (%) →', padL + plotW / 2 - 45, H - 8);

  // Plot Brew Points with EY & TDS
  const pts = appState.brews.filter((b) => b.ey && b.tds && b.method !== 'espresso');
  pts.forEach((b) => {
    const x = xOf(b.ey);
    const y = yOf(b.tds);
    const isSel = b.id === selectedBrewId;
    ctx.beginPath();
    ctx.arc(x, y, isSel ? 6.5 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = isSel ? '#eab044' : '#4ea5ff';
    ctx.fill();
    if (isSel) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  });
}

// ============================================================================
// 5. RENDER ALL VIEWS (PREP SELECTS, JOURNAL, BEAN CELLAR, GEAR, VAULT)
// ============================================================================
function beanAgeBadgeText(roastDateStr) {
  if (!roastDateStr) return '';
  const diff = Math.floor((Date.now() - new Date(roastDateStr).getTime()) / 86400000);
  if (isNaN(diff) || diff < 0) return '';
  if (diff <= 5) return `+${diff} ngày (Cần degas thêm)`;
  if (diff <= 35) return `+${diff} ngày (Đỉnh hương vị)`;
  return `+${diff} ngày`;
}

function renderAllViews() {
  $('navBrewsCount').textContent = appState.brews.length;
  $('navBeansCount').textContent = appState.beans.filter((b) => !b.archived).length;

  populatePrepDropdowns();
  renderJournalView();
  renderBeansView();
  renderGearAndRecipesView();
  renderVaultBackups();
  syncVisualizerSettingsUI();
  refreshLiveStudio();
}

// ============================================================================
// VISUALIZER.COFFEE INTEGRATION (Parsers::DecentJson v2 exact schema)
// ============================================================================
function getVisualizerConfig() {
  return appState.settings?.visualizer || {};
}

function hasVisualizerCreds() {
  const cfg = getVisualizerConfig();
  return Boolean(cfg.token || (cfg.email && cfg.password));
}

function syncVisualizerSettingsUI() {
  const cfg = getVisualizerConfig();
  if ($('visEmailInput')) $('visEmailInput').value = cfg.email || '';
  if ($('visPassInput')) $('visPassInput').value = cfg.password || '';
  if ($('visTokenInput')) $('visTokenInput').value = cfg.token || '';
  if ($('visAutoUploadChk')) $('visAutoUploadChk').checked = Boolean(cfg.autoUpload);
  if ($('visAccountBadge')) {
    const ok = hasVisualizerCreds();
    $('visAccountBadge').textContent = ok ? `Đã cấu hình (${cfg.email || 'API Token'})` : 'Chưa lưu tài khoản';
    $('visAccountBadge').className = ok ? 'badge green' : 'badge blue';
  }
}

function buildVisualizerPayload(brew) {
  const bean = appState.beans.find((b) => b.id === brew.beanId) || null;
  let unixTs = Math.floor(Date.now() / 1000);
  if (brew.createdAt) {
    const parsedMs = Date.parse(brew.createdAt.replace(' ', 'T'));
    if (!isNaN(parsedMs)) unixTs = Math.floor(parsedMs / 1000);
  }

  // Lấy dữ liệu đồ thị thực tế (hoặc nội suy mượt nếu là mẻ nhập tay chưa có đồ thị cân)
  let pts = Array.isArray(brew.curve) && brew.curve.length >= 2 ? brew.curve : [];
  if (pts.length < 2) {
    const dur = Math.max(10, Number(brew.timeSec) || 60);
    const totalW = Math.max(1, Number(brew.yieldWeight) || 36);
    const avgF = Number((totalW / dur).toFixed(2));
    pts = [];
    for (let s = 0; s <= dur; s += 1) {
      pts.push({ t: s, w: Number(((totalW * s) / dur).toFixed(1)), f: s === 0 || s === dur ? 0 : avgF });
    }
  }

  // Bảo đảm mảng thời gian elapsed tăng đơn điệu chuẩn yêu cầu của Visualizer
  const elapsed = [];
  const weights = [];
  const flows = [];
  const temps = [];
  const baseTemp = Number(brew.temp) || 92.0;
  let lastT = -0.01;
  for (const p of pts) {
    let t = Number(p.t) || 0;
    if (t <= lastT) t = Number((lastT + 0.05).toFixed(2));
    lastT = t;
    elapsed.push(t);
    weights.push(Number(Math.max(0, Number(p.w) || 0).toFixed(2)));
    flows.push(Number(Math.max(0, Number(p.f) || 0).toFixed(2)));
    temps.push(baseTemp);
  }

  // Gộp hương vị & điểm cảm quan 6 trục vào Markdown Notes hiển thị cực đẹp trên Visualizer
  const noteParts = [];
  if (brew.notes) noteParts.push(brew.notes);
  if (brew.waterName) noteParts.push(`**Nguồn nước:** ${brew.waterName}`);
  if (brew.flavors?.length) noteParts.push(`**Hương vị:** ${brew.flavors.join(', ')}`);
  if (brew.sensory) {
    const s = brew.sensory;
    noteParts.push(
      `**Radar 6 trục:** Hương ${s.aroma}/10 • Chua ${s.acidity}/10 • Ngọt ${s.sweetness}/10 • Body ${s.body}/10 • Hậu vị ${s.aftertaste}/10 • Cân bằng ${s.balance}/10`
    );
  }
  if (brew.pours?.length) {
    noteParts.push(
      `**Các đợt rót:** ` + brew.pours.map((pr) => `Đợt ${pr.index}: +${pr.addedGrams}g (${pr.avgFlow}g/s)`).join(' | ')
    );
  }

  const beanMetaNotes = [bean?.origin, bean?.variety, bean?.process, bean?.notes].filter(Boolean).join(' • ');
  const enjoyment100 = Math.min(100, Math.max(10, Math.round((Number(brew.rating) || 4) * 20)));
  const profileTitle = `${brew.recipeName || brew.method?.toUpperCase() || 'Brew'} (${brew.brewerName || 'Timemore Dot'})`;

  return {
    version: 2,
    timestamp: unixTs,
    clock: unixTs,
    elapsed,
    totals: {
      weight: weights,
      water_dispensed: weights
    },
    flow: {
      flow: flows,
      by_weight: flows
    },
    pressure: {
      pressure: elapsed.map(() => 0.0)
    },
    temperature: {
      basket: temps
    },
    profile: {
      title: profileTitle,
      notes: noteParts.join('\n\n')
    },
    app: {
      app_name: 'Timemore CoffeeOS Studio',
      app_version: '2.0',
      data: {
        settings: {
          profile_title: profileTitle,
          beverage_type: brew.method === 'espresso' ? 'espresso' : 'pourover',
          bean_brand: bean?.roaster || 'Specialty Roaster',
          bean_type: brew.beanName || bean?.name || 'Specialty Coffee',
          roast_level: bean?.roastLevel || '',
          roast_date: bean?.roastDate || '',
          bean_notes: beanMetaNotes,
          grinder_model: brew.grinderName || '',
          grinder_setting: brew.grindSize || '',
          grinder_dose_weight: String(brew.dose || 15),
          bean_weight: String(brew.dose || 15),
          drink_weight: String(brew.yieldWeight || 0),
          drink_tds: brew.tds ? String(brew.tds) : '',
          drink_ey: brew.ey ? String(brew.ey) : '',
          espresso_enjoyment: String(enjoyment100),
          espresso_notes: noteParts.join('\n\n')
        }
      }
    }
  };
}

window.downloadVisualizerJson = function(brewId) {
  const brew = appState.brews.find((b) => b.id === brewId);
  if (!brew) return;
  const payload = buildVisualizerPayload(brew);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `visualizer_${brew.id}.json`;
  a.click();
};

window.uploadBrewToVisualizer = async function(brewId, silent = false) {
  const brew = appState.brews.find((b) => b.id === brewId);
  if (!brew) return;
  if (!backendOnline) {
    alert('Hãy chạy phần mềm qua ./start.sh hoặc start_windows.bat để đẩy trực tiếp lên Visualizer.coffee (hoặc bấm nút tải file .JSON để kéo-thả lên web visualizer.coffee)!');
    return;
  }
  const cfg = getVisualizerConfig();
  if (!hasVisualizerCreds()) {
    if (!silent) {
      alert('Bạn chưa nhập tài khoản Visualizer.coffee! Hệ thống sẽ chuyển bạn tới mục "Lưu Trữ & Phần Cứng" để điền Email + Mật khẩu Visualizer (chỉ cần nhập 1 lần).');
      switchView('viewVault');
      $('visEmailInput')?.focus();
    }
    return;
  }

  try {
    const shotPayload = buildVisualizerPayload(brew);
    const res = await apiCall('/api/visualizer/upload', {
      email: cfg.email || '',
      password: cfg.password || '',
      token: cfg.token || '',
      brewId: brew.id,
      shotPayload
    });
    if (res.state) {
      appState = res.state;
      vaultInfo = res.vault;
      await idbSaveState(appState);
      updateVaultIndicators();
      renderAllViews();
    }
    if (!silent) {
      if (confirm(`🎉 Đã đẩy đồ thị lên Visualizer.coffee thành công!\n\nLink: ${res.url}\n\nBạn có muốn mở xem đồ thị trên Visualizer ngay không?`)) {
        window.open(res.url, '_blank', 'noopener');
      }
    }
  } catch (err) {
    alert('Không thể đẩy lên Visualizer.coffee:\n' + err.message);
  }
};

async function importGhostFromVisualizer() {
  const urlOrId = prompt('Dán đường link Shot công khai trên Visualizer.coffee (VD: https://visualizer.coffee/shots/xxxxxxxx-xxxx-...):');
  if (!urlOrId?.trim()) return;
  if (!backendOnline) {
    alert('Cần chạy qua ./start.sh hoặc start_windows.bat để tải trực tiếp từ Visualizer!');
    return;
  }
  try {
    const res = await apiCall('/api/visualizer/fetch_ghost', { urlOrId: urlOrId.trim() });
    ghostPoints = res.curve;
    localStorage.setItem('timemore_ghost_curve', JSON.stringify(ghostPoints));
    syncGhostControls();
    drawLiveChart();
    alert(`Đã tải Đường cong mẫu "${res.title}" (${res.curve.length} điểm dữ liệu) từ Visualizer.coffee!`);
  } catch (err) {
    alert('Lỗi tải Ghost Curve: ' + err.message);
  }
}

function populatePrepDropdowns() {
  const prevBean = $('prepBeanSelect').value;
  const activeBeans = appState.beans.filter((b) => !b.archived);
  $('prepBeanSelect').innerHTML = activeBeans.map((b) =>
    `<option value="${b.id}">${b.name} (${b.remainingWeight}g)</option>`
  ).join('') || '<option value="">-- Chưa có hạt --</option>';
  if (prevBean && activeBeans.some((b) => b.id === prevBean)) $('prepBeanSelect').value = prevBean;

  // 1. Máy xay (Grinders)
  const grinders = appState.gear.filter((g) => g.category === 'grinder');
  const prevGrinder = $('prepGrinderSelect').value;
  $('prepGrinderSelect').innerHTML =
    grinders.map((g) => `<option value="${g.name}">${g.name}</option>`).join('') ||
    '<option value="">-- Chưa thêm máy xay --</option>';
  if (prevGrinder && grinders.some((g) => g.name === prevGrinder)) $('prepGrinderSelect').value = prevGrinder;

  // 2. Dụng cụ pha / Máy pha (Brewers - Tách riêng hoàn toàn khỏi Nước!)
  const brewers = appState.gear.filter((g) => g.category === 'brewer');
  const prevBrewer = $('prepBrewerSelect').value;
  $('prepBrewerSelect').innerHTML =
    brewers.map((g) => `<option value="${g.name}">${g.name}</option>`).join('') ||
    '<option value="">-- Tuỳ chọn --</option>';
  if (prevBrewer && brewers.some((g) => g.name === prevBrewer)) $('prepBrewerSelect').value = prevBrewer;

  // 3. Nguồn nước pha (Water Profiles - Tách riêng!)
  const waters = appState.gear.filter((g) => g.category === 'water');
  const prevWater = $('prepWaterSelect').value;
  $('prepWaterSelect').innerHTML =
    '<option value="">-- Không chọn / Nước thường --</option>' +
    waters.map((g) => `<option value="${g.name}">${g.name}</option>`).join('');
  if (prevWater && waters.some((g) => g.name === prevWater)) $('prepWaterSelect').value = prevWater;
  else if (!prevWater && waters[0]) $('prepWaterSelect').value = waters[0].name;

  // 4. Công thức dẫn bước (LUÔN LÀ TUỲ CHỌN - Mặc định đầu tiên là "Không dùng công thức")
  const matchingRecipes = appState.recipes.filter((r) => workflowMode === 'manual' || r.method === workflowMode);
  const prevRec = $('prepRecipeSelect').value;
  $('prepRecipeSelect').innerHTML =
    '<option value="">✨ Không dùng công thức (Tự chỉnh tỉ lệ / Tự do)</option>' +
    matchingRecipes.map((r) => `<option value="${r.id}">${r.name}</option>`).join('');

  if (prevRec && matchingRecipes.some((r) => r.id === prevRec)) {
    $('prepRecipeSelect').value = prevRec;
  } else {
    $('prepRecipeSelect').value = '';
  }

  // Ẩn bớt ô chọn công thức bước khi ở chế độ Manual để giao diện tối giản
  if ($('prepRecipeField')) {
    $('prepRecipeField').style.display = workflowMode === 'manual' ? 'none' : 'flex';
  }

  updateSelectedBeanHints(false);
}

function updateSelectedBeanHints(autoFillBestDialIn = true) {
  const bean = appState.beans.find((b) => b.id === $('prepBeanSelect').value);
  if (!bean) {
    $('beanAgeHint').textContent = '';
    $('beanStockHint').textContent = 'Tồn kho: -- g';
    return;
  }
  $('beanAgeHint').textContent = beanAgeBadgeText(bean.roastDate);
  $('beanStockHint').textContent = `Tồn túi hạt: ${bean.remainingWeight}g / ${bean.initialWeight}g`;

  // Tự động điền Cỡ xay, Nhiệt độ VÀ Tỉ lệ ngon nhất từng pha của đúng loại hạt này (theo phương pháp đang chọn)!
  if (autoFillBestDialIn) {
    const pastForBean = appState.brews
      .filter((br) => br.beanId === bean.id && (workflowMode === 'manual' || br.method === workflowMode))
      .sort((a, b) => (b.rating || 0) - (a.rating || 0));
    if (pastForBean[0]) {
      const best = pastForBean[0];
      if (best.grindSize) $('prepGrindSetting').value = best.grindSize;
      if (best.temp) $('prepTempInput').value = best.temp;
      if (best.dose > 0 && best.yieldWeight > 0 && !$('prepRecipeSelect').value) {
        $('prepDoseInput').value = best.dose;
        $('prepTargetRatio').value = Number((best.yieldWeight / best.dose).toFixed(1));
      }
    }
  }
}

function getDialInAdvice(brew) {
  if (brew.extractionFeel === 'under' || (brew.ey && brew.ey < 18)) {
    return '💡 Gợi ý Dial-in lần tới: Vị hơi chua/nhạt (Under-extracted) → Hãy chỉnh máy xay MỊN HƠN 1–2 clicks, hoặc tăng nhiệt nước thêm +2°C.';
  }
  if (brew.extractionFeel === 'over' || (brew.ey && brew.ey > 22)) {
    return '💡 Gợi ý Dial-in lần tới: Vị hơi đắng/khô hậu (Over-extracted) → Hãy chỉnh máy xay THÔ HƠN 1–2 clicks, hoặc hạ nhiệt nước -2°C.';
  }
  return '✨ Cỡ xay & nhiệt độ hiện tại đang rất cân bằng cho hạt này — Có thể ghim làm Ghost Curve chuẩn!';
}

function renderJournalView() {
  const brews = appState.brews;
  $('kpiTotalBrews').textContent = brews.length;
  const sumDose = brews.reduce((s, b) => s + (Number(b.dose) || 0), 0);
  $('kpiTotalGrams').textContent = `${sumDose.toFixed(0)} g`;

  if (brews.length) {
    const avgR = brews.reduce((s, b) => s + (Number(b.rating) || 4), 0) / brews.length;
    $('kpiAvgRating').textContent = `${avgR.toFixed(2)} ★`;
  } else {
    $('kpiAvgRating').textContent = '-- ★';
  }

  const eyBrews = brews.filter((b) => b.ey > 0);
  $('kpiAvgEY').textContent = eyBrews.length
    ? `${(eyBrews.reduce((s, b) => s + Number(b.ey), 0) / eyBrews.length).toFixed(1)} %`
    : '-- %';

  // Filter dropdown
  const curFilterBean = $('filterBean').value;
  $('filterBean').innerHTML = '<option value="">Tất cả hạt cà phê</option>' +
    appState.beans.map((b) => `<option value="${b.id}">${b.name}</option>`).join('');
  $('filterBean').value = curFilterBean;

  const q = ($('filterSearch').value || '').toLowerCase().trim();
  const fBean = $('filterBean').value;
  const fMethod = $('filterMethod').value;

  const filtered = brews.filter((b) => {
    if (fBean && b.beanId !== fBean) return false;
    if (fMethod && b.method !== fMethod) return false;
    if (q) {
      const hay = `${b.beanName} ${b.notes} ${(b.flavors || []).join(' ')} ${b.grindSize} ${b.recipeName}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const listEl = $('journalList');
  if (!filtered.length) {
    listEl.innerHTML = '<div style="padding:20px;text-align:center;color:var(--muted);font-size:0.86rem;">Chưa có mẻ pha nào khớp bộ lọc. Hãy pha thử 1 mẻ ở Quầy Pha hoặc bấm "+ Ghi nhật ký thủ công"!</div>';
    drawScaControlChart();
    return;
  }

  if (!selectedBrewId || !filtered.some((b) => b.id === selectedBrewId)) {
    selectedBrewId = filtered[0].id;
  }

  listEl.innerHTML = filtered.map((b) => `
    <div class="brew-row ${b.id === selectedBrewId ? 'selected' : ''}" onclick="selectBrewDetail('${b.id}')">
      <div class="brew-row-top">
        <div>
          <strong style="font-size:0.95rem;">${b.beanName || 'Cà phê Specialty'}</strong>
          <div style="font-size:0.75rem;color:var(--muted);">${b.createdAt} • ${b.recipeName || b.method.toUpperCase()}</div>
        </div>
        <span class="badge gold">${Number(b.rating || 4).toFixed(1)} ★</span>
      </div>
      <div class="brew-row-metrics">
        <span class="badge">${b.dose}g → ${b.yieldWeight}g</span>
        <span class="badge">⏱ ${formatMMSS(b.timeSec)}</span>
        ${b.grindSize ? `<span class="badge">⚙️ ${b.grindSize}</span>` : ''}
        <span class="badge">🌡 ${b.temp || 92}°C</span>
        ${b.waterName ? `<span class="badge">💧 ${b.waterName}</span>` : ''}
        ${b.ey ? `<span class="badge green">EY ${b.ey}%</span>` : ''}
        ${b.visualizerUrl ? `<span class="badge blue">☁️ Visualizer</span>` : ''}
      </div>
      ${(b.flavors && b.flavors.length) ? `<div class="flavor-chips">${b.flavors.map((f) => `<span class="flavor-chip">${f}</span>`).join('')}</div>` : ''}
      ${b.notes ? `<div style="font-size:0.8rem;color:var(--muted);">"${b.notes}"</div>` : ''}
    </div>
  `).join('');

  renderSelectedBrewInspector();
  drawScaControlChart();
}

window.selectBrewDetail = function(id) {
  selectedBrewId = id;
  renderJournalView();
};

function renderSelectedBrewInspector() {
  const brew = appState.brews.find((b) => b.id === selectedBrewId);
  const box = $('brewDetailContent');
  if (!brew) return;

  const poursHtml = (brew.pours && brew.pours.length)
    ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;">
        ${brew.pours.map((p) => `<span class="badge blue">Đợt ${p.index}: +${p.addedGrams}g (${p.avgFlow}g/s)</span>`).join('')}
       </div>`
    : '';

  box.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:11px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <div>
          <strong style="font-size:1.02rem;color:var(--text);">${brew.beanName}</strong>
          <div style="font-size:0.78rem;color:var(--muted);">
            ${[
              brew.grinderName ? `⚙️ ${brew.grinderName}${brew.grindSize ? ` (${brew.grindSize})` : ''}` : '',
              brew.brewerName ? `☕ ${brew.brewerName}` : '',
              brew.waterName ? `💧 ${brew.waterName}` : ''
            ].filter(Boolean).join(' • ')}
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${brew.visualizerUrl
            ? `<a href="${brew.visualizerUrl}" target="_blank" rel="noopener" class="badge green" style="text-decoration:none;padding:6px 10px;">🔗 Xem trên Visualizer ↗</a>`
            : ''}
          <button type="button" class="btn-gold" onclick="uploadBrewToVisualizer('${brew.id}')" title="Đẩy trực tiếp đồ thị này lên tài khoản Visualizer.coffee">☁️ ${brew.visualizerUrl ? 'Đẩy lại Visualizer' : 'Đẩy lên Visualizer'}</button>
          <button type="button" onclick="downloadVisualizerJson('${brew.id}')" title="Tải file JSON chuẩn Visualizer để kéo-thả thủ công lên visualizer.coffee">⬇ File .JSON</button>
          ${brew.curve?.length > 2 ? `<button type="button" class="btn-purple" onclick="applyBrewAsGhost('${brew.id}')">Đặt Ghost</button>` : ''}
          <button type="button" class="btn-danger" onclick="deleteBrewEntry('${brew.id}')">Xoá</button>
        </div>
      </div>

      ${poursHtml}

      <div style="display:grid;grid-template-columns:1fr 175px;gap:10px;align-items:center;">
        <canvas id="detailCurveCanvas" style="width:100%;height:155px;background:#0a0d13;border-radius:10px;border:1px solid #1b2230;"></canvas>
        <canvas id="detailRadarCanvas" width="175" height="175" style="width:175px;height:175px;margin:0 auto;"></canvas>
      </div>

      <div style="background:#0d121a;border:1px solid var(--border);border-radius:10px;padding:10px 12px;font-size:0.81rem;color:var(--gold);line-height:1.45;">
        ${getDialInAdvice(brew)}
      </div>
    </div>
  `;

  setTimeout(() => {
    const cc = $('detailCurveCanvas');
    const rc = $('detailRadarCanvas');
    if (cc) drawCurveOnCanvas(cc, brew.curve || []);
    if (rc) drawSensoryRadar(rc, brew.sensory || {});
  }, 15);
}

window.applyBrewAsGhost = function(id) {
  const b = appState.brews.find((x) => x.id === id);
  if (!b?.curve?.length) return;
  ghostPoints = b.curve;
  localStorage.setItem('timemore_ghost_curve', JSON.stringify(ghostPoints));
  syncGhostControls();
  switchView('viewBrew');
  drawLiveChart();
};

window.deleteBrewEntry = async function(id) {
  if (!confirm('Xoá mẻ pha này khỏi nhật ký?')) return;
  await removeItem('brews', id);
};

function renderBeansView() {
  const grid = $('beansGrid');
  if (!appState.beans.length) {
    grid.innerHTML = '<div style="color:var(--muted);">Chưa có túi hạt nào. Bấm "+ Thêm túi hạt mới" để quản lý kho cà phê!</div>';
    return;
  }

  grid.innerHTML = appState.beans.map((b) => {
    const initW = Math.max(1, Number(b.initialWeight) || 250);
    const remW = Math.max(0, Number(b.remainingWeight) || 0);
    const pct = Math.min(100, (remW / initW) * 100);
    const costPer15g = b.price ? Math.round((Number(b.price) / initW) * 15).toLocaleString('vi-VN') : null;
    const brewsOfBean = appState.brews.filter((br) => br.beanId === b.id);
    const avgStar = brewsOfBean.length
      ? (brewsOfBean.reduce((s, x) => s + Number(x.rating || 4), 0) / brewsOfBean.length).toFixed(1)
      : null;

    return `
      <div class="bean-card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
          <div>
            <span class="badge gold" style="margin-bottom:5px;">${b.roastLevel || 'Light'} • ${b.process || 'Washed'}</span>
            <h4>${b.name}</h4>
          </div>
          ${avgStar ? `<span class="badge green">${avgStar} ★ (${brewsOfBean.length})</span>` : ''}
        </div>
        <div class="bean-meta">
          <span>🏠 ${b.roaster || 'Roastery'}</span>
          <span>• 🌍 ${b.origin || '--'}</span>
          ${b.variety ? `<span>• 🌱 ${b.variety}</span>` : ''}
        </div>
        <div style="font-size:0.8rem;color:#e7c37a;">${b.notes || ''}</div>

        <div style="margin-top:auto;display:flex;flex-direction:column;gap:6px;">
          <div style="display:flex;justify-content:space-between;font-size:0.78rem;color:var(--muted);">
            <span>Tồn kho: <strong style="color:var(--text);">${remW}g</strong> / ${initW}g</span>
            <span>${beanAgeBadgeText(b.roastDate)}</span>
          </div>
          <div class="stock-bar-track"><div class="stock-bar-fill" style="width:${pct.toFixed(1)}%"></div></div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;">
            <span style="font-size:0.77rem;color:var(--muted);">${costPer15g ? `~${costPer15g}đ / ly 15g` : ''}</span>
            <div style="display:flex;gap:6px;">
              <button type="button" onclick="editBean('${b.id}')" style="padding:5px 10px;font-size:0.78rem;">Sửa</button>
              <button type="button" class="btn-danger" onclick="deleteBean('${b.id}')" style="padding:5px 10px;font-size:0.78rem;">Xoá</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

window.editBean = function(id) {
  const b = appState.beans.find((x) => x.id === id);
  if (!b) return;
  $('beanModalTitle').textContent = 'Chỉnh sửa Túi Hạt';
  $('bId').value = b.id;
  $('bName').value = b.name || '';
  $('bRoaster').value = b.roaster || '';
  $('bOrigin').value = b.origin || '';
  $('bVariety').value = b.variety || '';
  $('bProcess').value = b.process || '';
  $('bRoastLevel').value = b.roastLevel || 'Light';
  $('bRoastDate').value = b.roastDate || '';
  $('bInitialW').value = b.initialWeight || 250;
  $('bRemainW').value = b.remainingWeight ?? 250;
  $('bPrice').value = b.price || 0;
  $('bNotes').value = b.notes || '';
  $('beanModal').classList.add('open');
};

window.deleteBean = async function(id) {
  if (!confirm('Xoá túi hạt này?')) return;
  await removeItem('beans', id);
};

function renderGearSectionList(elId, category, emptyText) {
  const items = appState.gear.filter((g) => g.category === category);
  if (!items.length) {
    $(elId).innerHTML = `<div style="font-size:0.8rem;color:var(--muted);padding:8px 0;">${emptyText}</div>`;
    return;
  }
  $(elId).innerHTML = items.map((g) => `
    <div style="background:#0e121a;border:1px solid var(--border);border-radius:11px;padding:10px 13px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
      <div>
        <strong>${g.name}</strong>
        ${g.notes ? `<div style="font-size:0.77rem;color:var(--muted);margin-top:2px;">${g.notes}</div>` : ''}
      </div>
      <button type="button" class="btn-danger" onclick="deleteGear('${g.id}')" style="padding:4px 9px;font-size:0.76rem;">Xoá</button>
    </div>
  `).join('');
}

function renderGearAndRecipesView() {
  renderGearSectionList('grindersList', 'grinder', 'Chưa có máy xay nào.');
  renderGearSectionList('brewersList', 'brewer', 'Chưa có phễu lọc / máy pha nào.');
  renderGearSectionList('watersList', 'water', 'Chưa có cấu hình nguồn nước nào.');

  if (!appState.recipes.length) {
    $('recipesList').innerHTML = '<div style="font-size:0.82rem;color:var(--muted);">Chưa có công thức dẫn bước nào.</div>';
    return;
  }
  $('recipesList').innerHTML = appState.recipes.map((r) => `
    <div style="background:#0e121a;border:1px solid var(--border);border-radius:12px;padding:12px 14px;display:flex;justify-content:space-between;align-items:center;gap:10px;">
      <div>
        <strong style="font-size:0.92rem;">${r.name}</strong>
        <div style="font-size:0.78rem;color:var(--muted);">
          ${r.method.toUpperCase()} • Mặc định ${r.defaultDose || 15}g (1:${r.ratio}) • ${r.temp || 92}°C • ${(r.steps || []).length} bước
        </div>
      </div>
      <div style="display:flex;gap:6px;">
        <button type="button" onclick="editRecipe('${r.id}')" style="padding:5px 10px;font-size:0.78rem;">Sửa</button>
        <button type="button" class="btn-danger" onclick="deleteRecipe('${r.id}')" style="padding:5px 10px;font-size:0.78rem;">Xoá</button>
      </div>
    </div>
  `).join('');
}

window.editRecipe = function(id) {
  const r = appState.recipes.find((x) => x.id === id);
  if (!r) return;
  $('rId').value = r.id;
  $('rName').value = r.name;
  $('rMethod').value = r.method || 'pourover';
  $('rDose').value = r.defaultDose || 15;
  $('rRatio').value = r.ratio || 16;
  $('rTemp').value = r.temp || 92;
  $('rStepsText').value = (r.steps || [])
    .map((s) => `${s.label} | ${s.ratioEnd} | ${s.timeSec || 60} | ${s.cue || ''}`)
    .join('\n');
  $('recipeModal').classList.add('open');
};

window.deleteRecipe = async function(id) {
  if (!confirm('Xoá công thức này?')) return;
  await removeItem('recipes', id);
};

window.deleteGear = async function(id) {
  if (!confirm('Xoá dụng cụ này?')) return;
  await removeItem('gear', id);
};

function renderVaultBackups() {
  const box = $('backupsList');
  if (!vaultInfo.backups || !vaultInfo.backups.length) {
    box.innerHTML = '<div style="font-size:0.8rem;color:var(--muted);">Chưa có snapshot trên server (hãy chạy qua ./start.sh).</div>';
    return;
  }
  box.innerHTML = vaultInfo.backups.map((bk) => `
    <div style="background:#0e121a;border:1px solid var(--border);border-radius:10px;padding:8px 12px;display:flex;justify-content:space-between;align-items:center;font-size:0.8rem;">
      <div>
        <strong style="color:var(--text);">${bk.filename}</strong>
        <span style="color:var(--muted);margin-left:8px;">${bk.modifiedAt} (${bk.sizeKB} KB)</span>
      </div>
      <button type="button" onclick="restoreSnapshot('${bk.filename}')" style="padding:4px 10px;font-size:0.76rem;">Khôi phục bản này</button>
    </div>
  `).join('');
}

window.restoreSnapshot = async function(filename) {
  if (!confirm(`Khôi phục toàn bộ dữ liệu về thời điểm file "${filename}"? (Hệ thống sẽ tự chụp 1 bản dự phòng trước khi khôi phục)`)) return;
  const res = await apiCall('/api/restore_file', { filename });
  appState = res.state;
  vaultInfo = res.vault;
  await idbSaveState(appState);
  updateVaultIndicators();
  renderAllViews();
  alert('Đã khôi phục dữ liệu thành công!');
};

// ============================================================================
// 6. BREW SAVE MODAL & SENSORY INTERACTION
// ============================================================================
let selectedModalFlavors = new Set();

function getModalSensoryValues() {
  const obj = {};
  document.querySelectorAll('#brewModal input[type="range"][data-axis]').forEach((sl) => {
    obj[sl.dataset.axis] = Number(sl.value);
  });
  return obj;
}

function calcModalEY() {
  const tds = parseFloat($('mTds').value);
  const dose = Math.max(1, parseFloat($('mDose').value) || 15);
  const yld = Math.max(0, parseFloat($('mYield').value) || 0);
  const method = $('mMethod').value;
  if (!tds || tds <= 0 || yld <= 0) {
    $('mEyPreview').textContent = 'Nhập TDS% để tính EY% (Chuẩn SCA: 18%–22%)';
    return null;
  }
  const bev = method === 'espresso' ? yld : Math.max(yld * 0.85, yld - dose * 2.0);
  const ey = (bev * tds) / dose;
  const tag = ey < 18 ? 'Hơi non (Under)' : ey <= 22 ? 'Chuẩn vàng SCA!' : 'Hơi quá (Over)';
  $('mEyPreview').textContent = `${ey.toFixed(2)}% — ${tag}`;
  return Number(ey.toFixed(2));
}

function openBrewSaveModal(fromLive = true) {
  $('mBean').innerHTML = appState.beans.map((b) => `<option value="${b.id}">${b.name} (còn ${b.remainingWeight}g)</option>`).join('');
  $('mGrinder').innerHTML =
    '<option value="">-- Không chọn --</option>' +
    appState.gear.filter((g) => g.category === 'grinder').map((g) => `<option value="${g.name}">${g.name}</option>`).join('');
  $('mBrewer').innerHTML =
    '<option value="">-- Không chọn --</option>' +
    appState.gear.filter((g) => g.category === 'brewer').map((g) => `<option value="${g.name}">${g.name}</option>`).join('');
  $('mWater').innerHTML =
    '<option value="">-- Không chọn --</option>' +
    appState.gear.filter((g) => g.category === 'water').map((g) => `<option value="${g.name}">${g.name}</option>`).join('');

  if (fromLive) {
    const doseVal = parseFloat($('prepDoseInput').value) || 15;
    const ratioVal = parseFloat($('prepTargetRatio').value) || (workflowMode === 'espresso' ? 2 : 16);
    $('mBean').value = $('prepBeanSelect').value;
    $('mMethod').value = workflowMode;
    $('mRecipeName').value = getSelectedRecipe()?.name || (ratioVal > 0 ? `Tỉ lệ 1:${ratioVal}` : 'Tự do');
    $('mGrinder').value = $('prepGrinderSelect').value;
    $('mGrindSize').value = $('prepGrindSetting').value;
    $('mBrewer').value = $('prepBrewerSelect').value;
    $('mWater').value = $('prepWaterSelect').value;
    $('mTemp').value = $('prepTempInput').value || 92;
    $('mDose').value = doseVal;
    $('mYield').value = currentWeight > 1 ? currentWeight.toFixed(1) : Number((doseVal * ratioVal).toFixed(1));
    $('mTimeSec').value = getTimerSeconds() > 0 ? getTimerSeconds() : (workflowMode === 'espresso' ? 28 : 150);
  }

  selectedModalFlavors = new Set();
  renderFlavorTagPicker();
  $('mTds').value = '';
  $('mNotes').value = '';
  if ($('mPushVisualizer')) {
    $('mPushVisualizer').checked = Boolean(getVisualizerConfig().autoUpload && hasVisualizerCreds());
  }
  calcModalEY();
  drawSensoryRadar($('modalRadarCanvas'), getModalSensoryValues());
  $('brewModal').classList.add('open');
}

function renderFlavorTagPicker() {
  $('mFlavorTags').innerHTML = FLAVOR_WHEEL_TAGS.map((tag) => `
    <span class="tag-opt ${selectedModalFlavors.has(tag) ? 'selected' : ''}" onclick="toggleFlavorTag('${tag}')">${tag}</span>
  `).join('');
}

window.toggleFlavorTag = function(tag) {
  if (selectedModalFlavors.has(tag)) selectedModalFlavors.delete(tag);
  else selectedModalFlavors.add(tag);
  renderFlavorTagPicker();
};

// ============================================================================
// 7. NAVIGATION, DEMO & EVENT LISTENERS
// ============================================================================
const VIEW_META = {
  viewBrew: ['Quầy Pha Trực Tiếp', 'Kết nối cân Timemore Black Mirror Dot • Dẫn rót thời gian thực & tự động vẽ đồ thị'],
  viewJournal: ['Nhật Ký & Phân Tích SCA', 'Lưu trữ chi tiết từng mẻ pha, biểu đồ Radar 6 trục cảm quan & Biểu đồ kiểm soát chiết xuất SCA'],
  viewBeans: ['Kho Hạt Cà Phê (Bean Cellar)', 'Theo dõi ngày rang Degassing, tự động trừ gram tồn kho và tính giá vốn mỗi ly'],
  viewGear: ['Dụng Cụ • Nguồn Nước • Công Thức', 'Quản lý tách biệt Máy xay, Phễu/Máy pha, Nguồn nước và thư viện Công thức dẫn bước tuỳ chọn'],
  viewVault: ['Két Sắt Lưu Trữ & Phần Cứng Cân', 'Bảo vệ dữ liệu 3 lớp trên ổ cứng (SQLite WAL + Auto-JSON) & điều khiển sâu phần cứng cân']
};

function switchView(viewId) {
  document.querySelectorAll('.nav-item[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === viewId));
  document.querySelectorAll('.view-pane').forEach((p) => p.classList.toggle('active', p.id === viewId));
  if (VIEW_META[viewId]) {
    $('pageTitle').textContent = VIEW_META[viewId][0];
    $('pageSub').textContent = VIEW_META[viewId][1];
  }
  if (viewId === 'viewBrew') drawLiveChart();
  if (viewId === 'viewJournal') { renderSelectedBrewInspector(); drawScaControlChart(); }
}

function syncGhostControls() {
  const on = Array.isArray(ghostPoints) && ghostPoints.length > 2;
  $('ghostLegendTag').style.display = on ? 'inline' : 'none';
  $('btnClearGhost').style.display = on ? 'inline-flex' : 'none';
  $('btnPinGhost').classList.toggle('btn-purple', on);
}

function toggleDemo() {
  if (demoTimer) { stopDemo(); return; }
  $('demoBtn').textContent = 'Dừng';
  $('bleDot').classList.add('connected');
  $('bleStatusText').textContent = 'Mô phỏng V60 Live';
  $('batMini').textContent = 'Pin: 94%';
  acquireWakeLock();

  rawWeight = 0; currentWeight = 0; currentFlow = 0; peakFlow = 0;
  pourPulses = []; activePulse = null; lastStepChimed = -1; chartPoints = [];
  localTimerBaseSec = 0;
  setTimerRunning(true);
  demoStartMs = performance.now();

  demoTimer = setInterval(() => {
    const el = (performance.now() - demoStartMs) / 1000;
    let f = 0;
    if (el >= 1 && el < 8.5) f = 6.0;
    else if (el >= 16 && el < 34) f = 5.8;
    else if (el >= 43 && el < 59) f = 5.6;
    if (f > 0) f = Math.max(0, f + Math.sin(el * 3.1) * 0.45);
    const nextW = Math.min(242, rawWeight + f * 0.1);
    ingestSample(nextW, f, null);
  }, 100);
}

function stopDemo() {
  if (!demoTimer) return;
  clearInterval(demoTimer);
  demoTimer = null;
  $('demoBtn').textContent = 'Demo';
  setTimerRunning(false);
  $('bleDot').classList.remove('connected');
  $('bleStatusText').textContent = 'Chưa kết nối cân';
}

function bindEvents() {
  if (location.protocol === 'file:') {
    $('envAlert').style.display = 'block';
    $('envAlert').innerHTML = '<strong>Chú ý:</strong> Bạn đang mở trực tiếp qua <code>file://</code> nên Web Bluetooth & SQLite bị tắt. Hãy chạy <code>./start.sh</code> trong Terminal và mở đường dẫn <code>http://localhost:...</code>.';
  } else if (!navigator.bluetooth) {
    $('envAlert').style.display = 'block';
    $('envAlert').innerHTML = '<strong>Trình duyệt chưa bật Web Bluetooth:</strong> Hãy dùng Google Chrome / Edge. Trên Linux Chrome, mở <code>chrome://flags/#enable-experimental-web-platform-features</code> → chọn <strong>Enabled</strong> → Relaunch.';
  }

  document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  $('connectBtn').onclick = toggleBleConnection;
  $('demoBtn').onclick = toggleDemo;
  $('fullscreenBtn').onclick = () => {
    !document.fullscreenElement
      ? document.documentElement.requestFullscreen().catch(() => {})
      : document.exitFullscreen().catch(() => {});
  };

  // Prep changes
  $('prepBeanSelect').onchange = () => updateSelectedBeanHints(true);
  $('prepRecipeSelect').onchange = () => {
    const rec = getSelectedRecipe();
    if (rec) {
      if (rec.defaultDose) $('prepDoseInput').value = rec.defaultDose;
      if (rec.ratio) $('prepTargetRatio').value = rec.ratio;
      if (rec.temp) $('prepTempInput').value = rec.temp;
    }
    lastStepChimed = -1;
    refreshLiveStudio();
  };
  $('prepDoseInput').oninput = () => { lastStepChimed = -1; refreshLiveStudio(); };
  $('prepTargetRatio').oninput = () => { lastStepChimed = -1; refreshLiveStudio(); };

  // Workflow modes
  document.querySelectorAll('.mode-btn').forEach((b) => {
    b.addEventListener('click', () => {
      document.querySelectorAll('.mode-btn').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      workflowMode = b.dataset.mode;
      autoState = 'off';
      syncAutoArmUI();

      // Mặc định chuyển chế độ sẽ để "Không dùng công thức" (Optional), đặc biệt chuẩn cho Espresso!
      $('prepRecipeSelect').value = '';
      populatePrepDropdowns();

      if (workflowMode === 'espresso') {
        $('paceRangeLabel').textContent = 'Chuẩn: 1.0–2.6 g/s';
        $('paceSweetZone').style.left = '20%';
        $('paceSweetZone').style.width = '32%';
        if (parseFloat($('prepDoseInput').value) === 15) $('prepDoseInput').value = 18;
        if (parseFloat($('prepTargetRatio').value) >= 8) $('prepTargetRatio').value = 2.0;
        // Tự chọn dụng cụ Espresso nếu có trong kho
        const espBrewer = appState.gear.find((g) => g.category === 'brewer' && /espresso|58mm|portafilter/i.test(g.name));
        if (espBrewer) $('prepBrewerSelect').value = espBrewer.name;
      } else {
        $('paceRangeLabel').textContent = 'Chuẩn: 4.0–7.5 g/s';
        $('paceSweetZone').style.left = '33%';
        $('paceSweetZone').style.width = '29%';
        if (parseFloat($('prepDoseInput').value) === 18) $('prepDoseInput').value = 15;
        if (parseFloat($('prepTargetRatio').value) <= 5) $('prepTargetRatio').value = 16;
        const filterBrewer = appState.gear.find((g) => g.category === 'brewer' && !/espresso|58mm/i.test(g.name));
        if (filterBrewer) $('prepBrewerSelect').value = filterBrewer.name;
      }

      // Gợi ý lại thông số ngon nhất của hạt hiện tại cho phương pháp vừa chọn
      updateSelectedBeanHints(true);
      lastStepChimed = -1;
      refreshLiveStudio();
    });
  });

  // Action Deck
  $('btnTare').onclick = cmdTare;
  $('btnAutoArm').onclick = toggleAutoBrew;
  $('btnTimer').onclick = () => (timerRunning ? cmdTimerPause() : cmdTimerStart());
  $('btnReset').onclick = () => { autoState = 'off'; syncAutoArmUI(); cmdTimerReset(); };
  $('btnSwirl').onclick = () => {
    swirlLocked = !swirlLocked;
    $('btnSwirl').classList.toggle('active-gold', swirlLocked);
    $('lblSwirl').textContent = swirlLocked ? 'ĐANG KHOÁ LẮC' : 'KHOÁ LẮC PHỄU';
    refreshLiveStudio();
  };
  $('btnFinishLog').onclick = () => openBrewSaveModal(true);

  // Ghost Curve
  $('btnImportVisGhost').onclick = importGhostFromVisualizer;
  $('btnPinGhost').onclick = () => {
    if (chartPoints.length < 3) { alert('Hãy rót hoặc chạy Demo để có đồ thị trước khi ghim Ghost Curve!'); return; }
    ghostPoints = [...chartPoints];
    localStorage.setItem('timemore_ghost_curve', JSON.stringify(ghostPoints));
    syncGhostControls();
    drawLiveChart();
  };
  $('btnClearGhost').onclick = () => {
    ghostPoints = null;
    localStorage.removeItem('timemore_ghost_curve');
    syncGhostControls();
    drawLiveChart();
  };

  // Save Brew Modal
  $('closeBrewModal').onclick = () => $('brewModal').classList.remove('open');
  $('cancelBrewModal').onclick = () => $('brewModal').classList.remove('open');
  $('btnNewManualLog').onclick = () => openBrewSaveModal(false);
  $('mTds').oninput = calcModalEY;
  $('mDose').oninput = calcModalEY;
  $('mYield').oninput = calcModalEY;
  $('mMethod').onchange = calcModalEY;

  document.querySelectorAll('#brewModal input[type="range"][data-axis]').forEach((sl) => {
    sl.addEventListener('input', () => {
      $(`sv_${sl.dataset.axis}`).textContent = sl.value;
      drawSensoryRadar($('modalRadarCanvas'), getModalSensoryValues());
    });
  });

  $('confirmSaveBrew').onclick = async () => {
    const beanObj = appState.beans.find((b) => b.id === $('mBean').value);
    const finalizedPours = [...pourPulses];
    if (activePulse && activePulse.endW - activePulse.startW >= 5) {
      finalizedPours.push({
        index: finalizedPours.length + 1,
        startSec: activePulse.startSec,
        endSec: activePulse.endSec,
        addedGrams: Number((activePulse.endW - activePulse.startW).toFixed(1)),
        avgFlow: Number((activePulse.sumFlow / Math.max(1, activePulse.samples)).toFixed(1))
      });
    }

    const entry = {
      id: 'brew_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      beanId: beanObj?.id || '',
      beanName: beanObj?.name || 'Cà phê thủ công',
      method: $('mMethod').value,
      recipeName: $('mRecipeName').value.trim() || 'Tự do',
      grinderName: $('mGrinder').value,
      grindSize: $('mGrindSize').value.trim(),
      brewerName: $('mBrewer').value,
      waterName: $('mWater').value,
      temp: parseFloat($('mTemp').value) || 92,
      dose: parseFloat($('mDose').value) || 15,
      yieldWeight: parseFloat($('mYield').value) || 240,
      timeSec: parseInt($('mTimeSec').value, 10) || 0,
      peakFlow: Number(peakFlow.toFixed(1)),
      tds: parseFloat($('mTds').value) || null,
      ey: calcModalEY(),
      rating: parseFloat($('mRating').value) || 4,
      extractionFeel: $('mExtractionFeel').value,
      flavors: Array.from(selectedModalFlavors),
      sensory: getModalSensoryValues(),
      notes: $('mNotes').value.trim(),
      pours: finalizedPours,
      curve: chartPoints.slice(0, 800),
      autoDeduct: $('mAutoDeduct').checked
    };

    await saveItem('brews', entry);
    selectedBrewId = entry.id;
    $('brewModal').classList.remove('open');
    playChime(1046, 150, 1318);
    switchView('viewJournal');

    if ($('mPushVisualizer')?.checked) {
      await window.uploadBrewToVisualizer(entry.id, false);
    }
  };

  // Journal filters
  $('filterSearch').oninput = renderJournalView;
  $('filterBean').onchange = renderJournalView;
  $('filterMethod').onchange = renderJournalView;

  // Bean Modal
  $('btnAddBean').onclick = () => {
    $('beanModalTitle').textContent = 'Thêm Túi Hạt Cà Phê Mới';
    $('bId').value = '';
    $('bName').value = '';
    $('bRoaster').value = '';
    $('bOrigin').value = '';
    $('bVariety').value = '';
    $('bProcess').value = 'Washed';
    $('bRoastDate').value = new Date().toISOString().slice(0, 10);
    $('bInitialW').value = 250;
    $('bRemainW').value = 250;
    $('bPrice').value = 300000;
    $('bNotes').value = '';
    $('beanModal').classList.add('open');
  };
  $('closeBeanModal').onclick = () => $('beanModal').classList.remove('open');
  $('saveBeanBtn').onclick = async () => {
    const name = $('bName').value.trim();
    if (!name) { alert('Vui lòng nhập tên hạt cà phê!'); return; }
    const bean = {
      id: $('bId').value || ('bean_' + Date.now().toString(36)),
      name,
      roaster: $('bRoaster').value.trim(),
      origin: $('bOrigin').value.trim(),
      variety: $('bVariety').value.trim(),
      process: $('bProcess').value.trim(),
      roastLevel: $('bRoastLevel').value,
      roastDate: $('bRoastDate').value,
      initialWeight: parseFloat($('bInitialW').value) || 250,
      remainingWeight: parseFloat($('bRemainW').value) ?? 250,
      price: parseFloat($('bPrice').value) || 0,
      notes: $('bNotes').value.trim(),
      archived: false
    };
    await saveItem('beans', bean);
    $('beanModal').classList.remove('open');
  };

  // Recipe Modal & Gear
  $('btnAddRecipe').onclick = () => {
    $('rId').value = '';
    $('rName').value = '';
    $('recipeModal').classList.add('open');
  };
  $('closeRecipeModal').onclick = () => $('recipeModal').classList.remove('open');
  $('saveRecipeBtn').onclick = async () => {
    const name = $('rName').value.trim();
    if (!name) { alert('Hãy nhập tên công thức!'); return; }
    const steps = $('rStepsText').value.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
      const parts = line.split('|').map((s) => s.trim());
      return {
        label: parts[0] || 'Bước rót',
        ratioEnd: parseFloat(parts[1]) || 15,
        timeSec: parseInt(parts[2], 10) || 60,
        cue: parts[3] || ''
      };
    });
    const rec = {
      id: $('rId').value || ('rec_' + Date.now().toString(36)),
      name,
      method: $('rMethod').value,
      defaultDose: parseFloat($('rDose').value) || 15,
      ratio: parseFloat($('rRatio').value) || 15,
      temp: parseFloat($('rTemp').value) || 92,
      steps
    };
    await saveItem('recipes', rec);
    $('recipeModal').classList.remove('open');
  };

  const addGearByCategory = async (cat, titlePrompt, notePrompt) => {
    const name = prompt(titlePrompt);
    if (!name?.trim()) return;
    const notes = prompt(notePrompt, '') || '';
    await saveItem('gear', { id: 'gear_' + Date.now().toString(36), category: cat, name: name.trim(), notes: notes.trim() });
  };
  $('btnAddGrinder').onclick = () =>
    addGearByCategory('grinder', 'Nhập tên Máy xay (VD: Niche Zero / Comandante C40 / DF64):', 'Ghi chú dải cỡ xay gợi ý (tuỳ chọn):');
  $('btnAddBrewer').onclick = () =>
    addGearByCategory('brewer', 'Nhập tên Phễu lọc hoặc Máy pha (VD: Flair 58 / Gaggia Classic / Origami):', 'Ghi chú rổ lọc / giấy lọc (tuỳ chọn):');
  $('btnAddWater').onclick = () =>
    addGearByCategory('water', 'Nhập tên Nguồn nước (VD: Nước lọc RO + Khoáng TWW 90ppm / La Vie):', 'Thông số TDS / Độ cứng GH / KH (tuỳ chọn):');

  // Vault & Export/Import
  $('btnSnapshotNow').onclick = async () => {
    if (!backendOnline) { alert('Hãy chạy ./start.sh để dùng tính năng Snapshot trực tiếp trên ổ cứng!'); return; }
    const res = await apiCall('/api/snapshot_now', {});
    vaultInfo = res.vault;
    renderVaultBackups();
    updateVaultIndicators();
    alert('Đã tạo bản chụp Snapshot mới vào thư mục data/backups/!');
  };

  $('btnExportJson').onclick = () => {
    if (backendOnline) {
      window.location.href = '/api/export';
    } else {
      const blob = new Blob([JSON.stringify({ schema: 'timemore-coffeeos-v1', data: appState }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'timemore_coffeeos_backup.json';
      a.click();
    }
  };

  $('btnExportCsv').onclick = () => {
    const header = 'Ngay,HatCaPhe,PhuongPhap,CongThuc,MayXay,CoXay,DungCuPha,NguonNuoc,NhietDo_C,Dose_g,Yield_g,ThoiGian_s,TDS_pct,EY_pct,Diem,HuongVi,GhiChu\n';
    const rows = appState.brews.map((b) => [
      b.createdAt, b.beanName, b.method, b.recipeName, b.grinderName, b.grindSize,
      b.brewerName || '', b.waterName || '', b.temp,
      b.dose, b.yieldWeight, b.timeSec, b.tds || '', b.ey || '', b.rating,
      (b.flavors || []).join('; '), b.notes
    ].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([header + rows], { type: 'text/csv;charset=utf-8' }));
    a.download = 'timemore_coffee_journal.csv';
    a.click();
  };

  $('fileImportInput').onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (backendOnline) {
        const res = await apiCall('/api/import', parsed);
        appState = res.state;
        vaultInfo = res.vault;
      } else {
        appState = parsed.data || parsed;
      }
      await idbSaveState(appState);
      updateVaultIndicators();
      renderAllViews();
      alert('Đã nhập dữ liệu thành công!');
    } catch (err) {
      alert('File JSON không hợp lệ: ' + err.message);
    }
    e.target.value = '';
  };

  // Scale Hardware buttons
  $('btnSaveVisConfig').onclick = async () => {
    const nextSettings = {
      ...(appState.settings || {}),
      visualizer: {
        email: $('visEmailInput').value.trim(),
        password: $('visPassInput').value,
        token: $('visTokenInput').value.trim(),
        autoUpload: $('visAutoUploadChk').checked
      }
    };
    appState.settings = nextSettings;
    if (backendOnline) {
      const res = await apiCall('/api/settings', { settings: nextSettings });
      appState = res.state;
      vaultInfo = res.vault;
    }
    await idbSaveState(appState);
    syncVisualizerSettingsUI();
    alert('Đã lưu cấu hình tài khoản Visualizer.coffee an toàn trên máy!');
  };

  $('btnHwGram').onclick = () => sendBleFrame(buildTimemoreFrame(0x03, 0x06, [0x00]), 'UNIT_GRAM');
  $('btnHwOz').onclick = () => sendBleFrame(buildTimemoreFrame(0x03, 0x06, [0x01]), 'UNIT_OZ');
  $('btnHwInfo').onclick = () => {
    sendBleFrame(buildTimemoreFrame(0x02, 0x05, []), 'READ_BATTERY');
    setTimeout(() => sendBleFrame(buildTimemoreFrame(0x02, 0x10, []), 'READ_FW'), 180);
  };
  $('btnHwSleep').onclick = () => {
    if (confirm('Gửi lệnh tắt nguồn (Sleep) tới cân Timemore Dot?')) {
      sendBleFrame(buildTimemoreFrame(0x03, 0x0b, []), 'POWER_OFF');
    }
  };

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (document.querySelector('.modal-backdrop.open')) return;
    const k = e.key.toLowerCase();
    if (e.code === 'Space' || k === 't') { e.preventDefault(); cmdTare(); }
    else if (k === 'a') toggleAutoBrew();
    else if (k === 's') (timerRunning ? cmdTimerPause() : cmdTimerStart());
    else if (k === 'p') $('btnSwirl').click();
    else if (k === 'r') $('btnReset').click();
    else if (k === 'f') $('fullscreenBtn').click();
  });

  window.addEventListener('resize', () => {
    drawLiveChart();
    drawScaControlChart();
  });

  setInterval(() => {
    if (timerRunning) $('valTimer').textContent = formatMMSS(getTimerSeconds());
  }, 250);
}

syncGhostControls();
bindEvents();
initStorage();

// Khi chạy ở chế độ Ứng dụng Desktop độc lập (?desktop=1), giữ kết nối heartbeat để tự tắt tiến trình ngầm khi đóng cửa sổ
if (location.search.includes('desktop=1')) {
  fetch('/api/heartbeat').catch(() => {});
  setInterval(() => {
    fetch('/api/heartbeat').catch(() => {});
  }, 3000);
  window.addEventListener('pagehide', () => {
    if (navigator.sendBeacon) navigator.sendBeacon('/api/window_closed', '{}');
  });
}
