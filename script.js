"use strict";

// Tampilkan error di layar supaya mudah didiagnosa
window.addEventListener('error', e => {
  let b = document.getElementById('err-banner');
  if (!b) {
    b = document.createElement('div');
    b.id = 'err-banner';
    b.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:9999;background:#7a0000;color:#fff;font:600 14px/1.4 system-ui,sans-serif;padding:10px 16px;white-space:pre-wrap';
    document.body.appendChild(b);
  }
  b.textContent += '⚠ ' + e.message + ' (' + (e.filename || '').split('/').pop() + ':' + e.lineno + ')\n';
});

/* =====================================================================
   1. CONFIG — FIREBASE & WEB BLUETOOTH
   ===================================================================== */
const FIREBASE_VER = '11.6.1';
const firebaseConfig = {
  apiKey: "AIzaSyDwufUHel7ajFEqrpQfXjSdysvKYLPZmcY",
  authDomain: "databseee-a1a71.firebaseapp.com",
  projectId: "databseee-a1a71",
  storageBucket: "databseee-a1a71.firebasestorage.app",
  messagingSenderId: "149719647946",
  appId: "1:149719647946:web:823647afc1c2bcc84b5633"
};

// UUID standar Nordic UART (ESP32 / micro:bit)
const BLE_SERVICE_UUID = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
const BLE_CHARACTERISTIC_TX = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";

// Alternatif UUID umum (HM-10 / CC2541)
const BLE_SERVICE_ALT = "0000ffe0-0000-1000-8000-00805f9b34fb";
const BLE_CHARACTERISTIC_ALT = "0000ffe1-0000-1000-8000-00805f9b34fb";

const JOY_DEADZONE = 35;

/* ---------- helpers ---------- */
const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* =====================================================================
   2. UI PINO — STAGE SCALING, WAJAH PINO, NAVIGASI
   ===================================================================== */
const stage = $('#stage');
function fit() {
  const s = Math.min(innerWidth / 1440, innerHeight / 900);
  stage.style.transform = `scale(${s})`;
}
addEventListener('resize', fit);
fit();

function pinoSVG(mood) {
  const eyeL = mood === 'surprised' ? 'M30 22 28 46' : 'M32 24 31 44';
  const eyeR = mood === 'surprised' ? 'M74 24 76 46' : 'M68 24 70 42';
  let mouth = '<circle class="mouth" cx="50" cy="73" r="3"/>';
  if (mood === 'surprised') mouth = '<ellipse class="mouth" cx="62" cy="68" rx="10" ry="11"/>';
  if (mood === 'happy')     mouth = '<path d="M38 66q12 14 24 0" fill="none" stroke="#000" stroke-width="3.5" stroke-linecap="round"/>';
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><path class="eye" d="${eyeL}"/><path class="eye" d="${eyeR}"/>${mouth}</svg>`;
}
function setPino(el, mood) { el.innerHTML = pinoSVG(mood); el.dataset.mood = mood; }
$$('[data-pino]').forEach(el => setPino(el, el.dataset.pino || 'neutral'));
setPino($('#auth-pino'), 'surprised');
setPino($('#dash-pino'), 'surprised');

setInterval(() => {
  $$('.pino').forEach(p => p.classList.add('blink'));
  setTimeout(() => $$('.pino').forEach(p => p.classList.remove('blink')), 140);
}, 4200);

const st = document.createElement('style');
st.textContent = '@keyframes wave{0%,60%,100%{transform:rotate(0)}10%{transform:rotate(-16deg)}20%{transform:rotate(14deg)}30%{transform:rotate(-14deg)}40%{transform:rotate(10deg)}50%{transform:rotate(-6deg)}}';
document.head.appendChild(st);

let current = null;
function go(id) {
  $$('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  current = id;
  if (id === 's-guide') gbShow(0);
  if (id === 's-auth')  resetAuthUI();
  if (id === 's-dash')  renderDash();
}

/* =====================================================================
   3. AUTH — FIREBASE AUTHENTICATION
   ===================================================================== */
let fb = null, auth = null, currentUser = null;
let authMode = 'login';
const emailEl = $('#in-email'), passEl = $('#in-pass');
const contBtn = $('#auth-continue'), authMsg = $('#auth-msg');

const AUTH_ERRORS = {
  'auth/invalid-credential': 'Email atau password salah.',
  'auth/user-not-found': 'Akun belum ada. Tekan “New here?” untuk daftar.',
  'auth/wrong-password': 'Password salah.',
  'auth/invalid-email': 'Format email belum benar.',
  'auth/email-already-in-use': 'Email sudah terdaftar. Silakan login.',
  'auth/weak-password': 'Password minimal 6 karakter.',
  'auth/missing-password': 'Password belum diisi.',
  'auth/too-many-requests': 'Terlalu banyak percobaan. Coba lagi sebentar lagi.',
  'auth/network-request-failed': 'Tidak ada koneksi internet.',
  'auth/operation-not-allowed': 'Login Email/Password belum diaktifkan di Firebase Console.'
};

(async () => {
  try {
    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VER}/`;
    const [appM, authM] = await Promise.all([
      import(base + 'firebase-app.js'),
      import(base + 'firebase-auth.js')
    ]);
    fb = authM;
    auth = authM.getAuth(appM.initializeApp(firebaseConfig));
    fb.onAuthStateChanged(auth, user => {
      currentUser = user;
      if (user) {
        if (current !== 's-dash' && current !== 's-guide' && current !== 's-logout') go('s-dash');
      } else if (current !== 's-auth') {
        go('s-auth');
      }
    });
  } catch (e) {
    console.error('Firebase gagal dimuat', e);
  }
})();

function setAuthMode(m) {
  authMode = m;
  $('#auth-title').textContent = m === 'login' ? 'Login' : 'Sign Up';
  $('#auth-switch').textContent = m === 'login' ? 'New here? Sign in' : 'Already have an account? Login';
  $('#auth-say').textContent = m === 'login' ? '“Hey are you new here?”' : '“Welcome! Let’s make one.”';
  passEl.autocomplete = m === 'login' ? 'current-password' : 'new-password';
  authMsg.textContent = '';
  checkAuthReady();
}
function resetAuthUI() { emailEl.value = ''; passEl.value = ''; setAuthMode('login'); checkAuthReady(); }
function checkAuthReady() {
  const ok = emailEl.value.trim() && passEl.value;
  contBtn.style.opacity = ok ? 1 : 0;
  contBtn.style.pointerEvents = ok ? 'auto' : 'none';
  contBtn.style.transform = ok ? 'none' : 'translateY(8px)';
  contBtn.style.transition = 'all .3s';
}
[emailEl, passEl].forEach(e => {
  e.addEventListener('input', checkAuthReady);
  e.addEventListener('keydown', ev => { if (ev.key === 'Enter') submitAuth(); });
});
$('#auth-switch').onclick = () => setAuthMode(authMode === 'login' ? 'signup' : 'login');
contBtn.onclick = submitAuth;

let authBusy = false;
async function submitAuth() {
  if (authBusy) return;
  const email = emailEl.value.trim(), pw = passEl.value;
  if (!email || !pw) return;
  if (!fb) { authMsg.textContent = 'Firebase tidak bisa dimuat. Periksa koneksi internet lalu muat ulang halaman.'; return; }
  authBusy = true; contBtn.disabled = true; authMsg.textContent = '';
  try {
    if (authMode === 'login') await fb.signInWithEmailAndPassword(auth, email, pw);
    else await fb.createUserWithEmailAndPassword(auth, email, pw);
    toast(authMode === 'signup' ? 'Akun dibuat. Selamat datang!' : 'Berhasil login.');
  } catch (err) {
    console.error('Auth error:', err);
    authMsg.textContent = AUTH_ERRORS[err.code] || 'Gagal autentikasi. Periksa email dan password kamu.';
    if (err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
      $('#auth-say').textContent = '“Hmm, I don’t know you yet…”';
    }
  } finally {
    authBusy = false; contBtn.disabled = false;
  }
}

async function logout() {
  disconnectBluetooth();
  try { if (fb && auth) await fb.signOut(auth); } catch (e) {}
  currentUser = null;
  go('s-auth');
}

/* =====================================================================
   4. TERMINAL & TOAST UI
   ===================================================================== */
const termEl = $('#termlog'), tileTerm = $('#tile-term');
let logLines = [];
function esc(s) { return String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }
function timestamp() { return new Date().toTimeString().split(' ')[0]; }
function addLog(msg, cls = '') {
  logLines.push({ t: timestamp(), msg, cls });
  if (logLines.length > 60) logLines.shift();
  termEl.innerHTML = logLines.slice(-6).map(l => `<div class="${l.cls}">[${l.t}] ${esc(l.msg)}</div>`).join('');
  tileTerm.classList.add('has-log');
}
const termClearBtn = $('#term-clear');
if (termClearBtn) {
  termClearBtn.onclick = () => {
    logLines = [];
    termEl.innerHTML = '';
    tileTerm.classList.remove('has-log');
  };
}

let toastT;
function toast(msg) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 2600);
}

/* =====================================================================
   5. WEB BLUETOOTH (KHUSUS BBC MICRO:BIT)
   ===================================================================== */
let bluetoothDevice = null;
let rxCharacteristic = null;
let connecting = false;

function isConnected() {
  return !!(bluetoothDevice && bluetoothDevice.gatt && bluetoothDevice.gatt.connected && rxCharacteristic);
}

function renderDash(customStatus = null) {
  const on = isConnected();
  $('#pwr').className = 'pwr ' + (connecting ? 'on busy' : on ? 'on' : 'off');
  $('#status').textContent = customStatus || ('STATUS : ' + (connecting ? 'MENGHUBUNGKAN…' : on ? 'TERHUBUNG' : 'TERPUTUS'));
  $('#btn-bt').textContent = on ? 'Disconnect To Bluetooth' : (connecting ? 'Connecting…' : 'Connect To Bluetooth');
  $('#btn-bt').disabled = connecting;
  setPino($('#dash-pino'), on ? 'happy' : 'surprised');
  $('#pino-label').textContent = on && bluetoothDevice ? ('Pino · ' + (bluetoothDevice.name || 'micro:bit')) : 'Pino';
}

function isWebBluetoothSupported() {
  if (!navigator.bluetooth) {
    alert("Browser ini belum mendukung Web Bluetooth API. Disarankan menggunakan Google Chrome, Microsoft Edge, atau Opera melalui localhost/HTTPS.");
    addLog("Browser tidak mendukung Web Bluetooth.", "err");
    return false;
  }
  return true;
}

async function connectBluetooth() {
  if (connecting || !isWebBluetoothSupported()) return;

  connecting = true;
  renderDash("STATUS : MENCARI MICRO:BIT…");
  addLog("Mencari perangkat BBC micro:bit...", "sys");

  try {
    // Hanya tampilkan perangkat BBC micro:bit
    bluetoothDevice = await navigator.bluetooth.requestDevice({
      filters: [
        { namePrefix: "BBC micro:bit" }
      ],
      optionalServices: [BLE_SERVICE_UUID, BLE_SERVICE_ALT]
    });

    renderDash(`STATUS : MENGHUBUNGKAN KE ${bluetoothDevice.name || "MICRO:BIT"}…`);
    addLog(`Menghubungkan ke ${bluetoothDevice.name || "micro:bit"}...`, "sys");

    bluetoothDevice.addEventListener("gattserverdisconnected", onDisconnected);
    const server = await bluetoothDevice.gatt.connect();

    // Cari service BLE UART (micro:bit / Nordic UART) atau fallback HM-10
    let service;
    try {
      service = await server.getPrimaryService(BLE_SERVICE_UUID);
      const chars = await service.getCharacteristics();
      rxCharacteristic = chars.find(c => c.properties.write || c.properties.writeWithoutResponse);
      if (!rxCharacteristic) {
        rxCharacteristic = await service.getCharacteristic(BLE_CHARACTERISTIC_TX);
      }
    } catch (e) {
      service = await server.getPrimaryService(BLE_SERVICE_ALT);
      rxCharacteristic = await service.getCharacteristic(BLE_CHARACTERISTIC_ALT);
    }

    addLog(`Terhubung ke ${bluetoothDevice.name || "micro:bit"}!`, "sys");
    toast("Bluetooth terhubung");
  } catch (error) {
    console.error("Gagal menghubungkan Bluetooth:", error);
    rxCharacteristic = null;
    bluetoothDevice = null;
    if (error.name !== "NotFoundError") {
      alert("Koneksi gagal: " + error.message);
      addLog("Koneksi gagal: " + error.message, "err");
    } else {
      addLog("Pemilihan perangkat dibatalkan.", "sys");
    }
  } finally {
    connecting = false;
    renderDash();
  }
}

function disconnectBluetooth() {
  if (bluetoothDevice && bluetoothDevice.gatt.connected) {
    bluetoothDevice.gatt.disconnect();
  } else {
    onDisconnected();
  }
}

function onDisconnected() {
  rxCharacteristic = null;
  bluetoothDevice = null;
  setMove(null);
  addLog("Bluetooth terputus.", "sys");
  renderDash();
}

// Fungsi mengirim perintah
async function sendCommand(command) {
  console.log("Kirim perintah:", command);
  addLog("Kirim: " + command);

  if (rxCharacteristic) {
    try {
      const encoder = new TextEncoder();
      const data = encoder.encode(command + "\n");

      if (rxCharacteristic.writeValueWithResponse) {
        await rxCharacteristic.writeValueWithResponse(data);
      } else {
        await rxCharacteristic.writeValue(data);
      }
    } catch (error) {
      console.error("Gagal mengirim perintah via Bluetooth:", error);
      addLog("Gagal kirim: " + error.message, "err");
    }
  } else {
    toast("Sambungkan Bluetooth dulu");
  }
}

// Kirim perintah kustom dari input terminal
const cmdForm = $('#cmd-form');
if (cmdForm) {
  cmdForm.addEventListener('submit', e => {
    e.preventDefault();
    const inp = $('#cmd-in'), val = inp.value.trim();
    if (!val) return;
    sendCommand(val);
    inp.value = '';
  });
}

/* =====================================================================
   6. KONTROL MOVEMENT — D-PAD, JOYSTICK, KEYBOARD (WASD & ARROWS)
   ===================================================================== */
const moveRot = { UP: -90, DOWN: 90, LEFT: 180, RIGHT: 0 };
const mIco = $('#move-ico'), mDot = $('#move-dot'), mTag = $('#tile-move .tag');
const IDLE_ICON = '<path d="M26 22H72a14 14 0 0 1 0 28H30a14 14 0 0 0 0 28H74"/><path d="M38 8 24 22l14 14"/><path d="M62 64 76 78 62 92"/>';

function setMove(cmd) {
  if (cmd && moveRot[cmd] !== undefined) {
    mIco.innerHTML = '<path d="M14 50h66M56 24l26 26-26 26"/>';
    mIco.style.transform = `rotate(${moveRot[cmd]}deg)`;
    mDot.style.background = '#5be3a4';
    mDot.style.boxShadow = '0 0 12px #5be3a4';
    mDot.style.width = mDot.style.height = '13px';
    mTag.textContent = { UP: 'MAJU', DOWN: 'MUNDUR', LEFT: 'KIRI', RIGHT: 'KANAN' }[cmd];
  } else {
    mIco.style.transform = '';
    mIco.innerHTML = IDLE_ICON;
    mDot.style.background = '#fff';
    mDot.style.boxShadow = 'none';
    mDot.style.width = mDot.style.height = '11px';
    mTag.textContent = 'MOVEMENT';
  }
}

// Event Listener tombol D-Pad & Stop pada UI PINO
const dpadMap = [
  { id: 'b-up',    command: 'UP' },
  { id: 'b-down',  command: 'DOWN' },
  { id: 'b-left',  command: 'LEFT' },
  { id: 'b-right', command: 'RIGHT' },
  { id: 'b-stop',  command: 'STOP' }
];

dpadMap.forEach(({ id, command }) => {
  const btn = document.getElementById(id);
  if (!btn) return;
  btn.addEventListener('click', () => {
    sendCommand(command);
    setMove(command === 'STOP' ? null : command);
  });
});

// Joystick UI PINO
const joy = $('#joy'), knob = $('#knob'), joyLabel = $('#joy-label');
const JOY_R = 67;
let joyPid = null, joyActive = false, joyDir = null;

function joyMove(e) {
  const r = joy.getBoundingClientRect(), k = r.width / 230;
  let dx = (e.clientX - (r.left + r.width / 2)) / k;
  let dy = (e.clientY - (r.top + r.height / 2)) / k;
  const d = Math.hypot(dx, dy);
  if (d > JOY_R) { dx *= JOY_R / d; dy *= JOY_R / d; }
  knob.style.transform = `translate(${dx}px,${dy}px)`;

  const nx = Math.round(dx / JOY_R * 100), ny = Math.round(-dy / JOY_R * 100);
  joyLabel.textContent = `Joystick (${nx}, ${ny})`;

  const mag = Math.hypot(nx, ny);
  const dir = mag < JOY_DEADZONE ? null : (Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? 'RIGHT' : 'LEFT') : (ny > 0 ? 'UP' : 'DOWN'));

  if (dir !== joyDir) {
    sendCommand(dir || 'STOP');
    joyDir = dir;
    setMove(dir);
  }
}

function joyRelease() {
  if (!joyActive) return;
  joyActive = false; joyPid = null;
  joy.classList.remove('drag', 'active');
  knob.style.transform = '';
  joyLabel.textContent = 'Joystick';
  if (joyDir) sendCommand('STOP');
  joyDir = null;
  setMove(null);
}

joy.addEventListener('pointerdown', e => {
  e.preventDefault();
  joyActive = true; joyPid = e.pointerId;
  try { joy.setPointerCapture(joyPid); } catch (_) {}
  joy.classList.add('drag', 'active');
  joyMove(e);
});
joy.addEventListener('pointermove', e => { if (joyActive && e.pointerId === joyPid) joyMove(e); });
['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => joy.addEventListener(ev, joyRelease));

// Kontrol Keyboard (WASD, Arrow Keys, Space, X)
const keyMap = {
  "ArrowUp":    { id: "b-up",    command: "UP" },
  "KeyW":       { id: "b-up",    command: "UP" },
  "ArrowDown":  { id: "b-down",  command: "DOWN" },
  "KeyS":       { id: "b-down",  command: "DOWN" },
  "ArrowLeft":  { id: "b-left",  command: "LEFT" },
  "KeyA":       { id: "b-left",  command: "LEFT" },
  "ArrowRight": { id: "b-right", command: "RIGHT" },
  "KeyD":       { id: "b-right", command: "RIGHT" },
  "Space":      { id: "b-stop",  command: "STOP" },
  "KeyX":       { id: "b-stop",  command: "STOP" }
};

window.addEventListener("keydown", function (event) {
  if (current !== 's-dash' || event.target.tagName === "INPUT" || event.target.tagName === "TEXTAREA") return;

  const mapping = keyMap[event.code];
  if (mapping) {
    event.preventDefault();
    const btn = document.getElementById(mapping.id);
    if (btn && !btn.classList.contains("pressed")) {
      btn.classList.add("pressed");
      sendCommand(mapping.command);
      setMove(mapping.command === 'STOP' ? null : mapping.command);
    }
  }
});

window.addEventListener("keyup", function (event) {
  const mapping = keyMap[event.code];
  if (mapping) {
    const btn = document.getElementById(mapping.id);
    if (btn) btn.classList.remove("pressed");
  }
});

/* =====================================================================
   7. TOMBOL DASHBOARD, LOGOUT & GUIDEBOOK
   ===================================================================== */
$('#btn-bt').onclick = () => isConnected() ? disconnectBluetooth() : connectBluetooth();
$('#pwr').onclick = () => $('#btn-bt').click();
$('#btn-logout').onclick = () => go('s-logout');
$('#btn-guide').onclick = () => go('s-guide');

$('#lo-yes').onclick = logout;
$('#lo-no').onclick = () => go('s-dash');
$('#lo-back').onclick = () => go('s-dash');

let gbIdx = 0;
function gbShow(i) {
  gbIdx = Math.max(0, Math.min(2, i));
  $$('#gb-pages>div').forEach((d, n) => d.classList.toggle('on', n === gbIdx));
  $('#gb-next').style.display = gbIdx === 2 ? 'none' : 'flex';
}
$('#gb-next').onclick = () => gbShow(gbIdx + 1);
$('#gb-back').onclick = () => gbIdx === 0 ? go('s-dash') : gbShow(gbIdx - 1);

/* init */
go('s-auth');