"use strict";
/* =====================================================================
   PINO — Bluetooth Controller
   ===================================================================== */

/* ---------- CONFIG ---------- */
// Login: Firebase Authentication (project yang sama dengan repo smartparking8)
const FIREBASE_VER = '11.6.1';
const firebaseConfig = {
  apiKey: "AIzaSyC8ieoNy7lMi6DbOSi3W0kHEsIT8tCq-tc",
  authDomain: "robotic-database.firebaseapp.com",
  projectId: "robotic-database",
  storageBucket: "robotic-database.firebasestorage.app",
  messagingSenderId: "450052791558",
  appId: "1:450052791558:web:47400903f74607779ed287"
};
// Bluetooth: Nordic UART Service (micro:bit) — sama persis dengan repo sultan_controler
const UART_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const TX_CHAR_UUID = '6e400002-b5a3-f393-e0a9-e50e24dcca9e'; // Notify (baca dari micro:bit)
const RX_CHAR_UUID = '6e400003-b5a3-f393-e0a9-e50e24dcca9e'; // Write (kirim ke micro:bit)
const DEVICE_FILTERS = [{ namePrefix: 'BBC micro:bit' }, { namePrefix: 'Calliope mini' }];
const JOY_INTERVAL_MS = 150;   // batas kirim "joy:x,y"

/* ---------- helpers ---------- */
const $  = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const encoder = new TextEncoder();

/* ---------- stage scaling (desain 1440 × 900) ---------- */
const stage = $('#stage');
function fit(){
  const s = Math.min(innerWidth/1440, innerHeight/900);
  stage.style.transform = `scale(${s})`;
}
addEventListener('resize', fit); fit();

/* ---------- Pino face ---------- */
function pinoSVG(mood){
  // viewBox 100x100 ; mood: neutral | surprised | happy
  const eyeL = mood==='surprised' ? 'M30 22 28 46' : 'M32 24 31 44';
  const eyeR = mood==='surprised' ? 'M74 24 76 46' : 'M68 24 70 42';
  let mouth = '<circle class="mouth" cx="50" cy="73" r="3"/>';
  if(mood==='surprised') mouth = '<ellipse class="mouth" cx="62" cy="68" rx="10" ry="11"/>';
  if(mood==='happy')     mouth = '<path d="M38 66q12 14 24 0" fill="none" stroke="#000" stroke-width="3.5" stroke-linecap="round"/>';
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><path class="eye" d="${eyeL}"/><path class="eye" d="${eyeR}"/>${mouth}</svg>`;
}
function setPino(el, mood){ el.innerHTML = pinoSVG(mood); el.dataset.mood = mood; }
$$('[data-pino]').forEach(el => setPino(el, el.dataset.pino || 'neutral'));
setPino($('#auth-pino'), 'surprised');
setPino($('#dash-pino'), 'surprised');
// blink
setInterval(()=>{ $$('.pino').forEach(p=>p.classList.add('blink')); setTimeout(()=>$$('.pino').forEach(p=>p.classList.remove('blink')),140); }, 4200);

/* wave animation keyframes (dibuat via JS agar CSS tetap ringkas) */
const st = document.createElement('style');
st.textContent = '@keyframes wave{0%,60%,100%{transform:rotate(0)}10%{transform:rotate(-16deg)}20%{transform:rotate(14deg)}30%{transform:rotate(-14deg)}40%{transform:rotate(10deg)}50%{transform:rotate(-6deg)}}';
document.head.appendChild(st);

/* ---------- navigation ---------- */
let current = null;
function go(id){
  $$('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  current = id;
  if(id === 's-guide') gbShow(0);
  if(id === 's-auth')  { resetAuthUI(); }
  if(id === 's-dash')  { renderDash(); }
}

/* =====================================================================
   AUTH — Firebase Authentication (email + password), dari smartparking8
   ===================================================================== */
let fb = null, auth = null, currentUser = null;
let authMode = 'login'; // login | signup
const emailEl = $('#in-email'), passEl = $('#in-pass');
const contBtn = $('#auth-continue'), authMsg = $('#auth-msg');

const AUTH_ERRORS = {
  'auth/invalid-credential':'Email atau password salah.',
  'auth/user-not-found':'Akun belum ada. Tekan “New here?” untuk daftar.',
  'auth/wrong-password':'Password salah.',
  'auth/invalid-email':'Format email belum benar.',
  'auth/email-already-in-use':'Email sudah terdaftar. Silakan login.',
  'auth/weak-password':'Password minimal 6 karakter.',
  'auth/missing-password':'Password belum diisi.',
  'auth/too-many-requests':'Terlalu banyak percobaan. Coba lagi sebentar lagi.',
  'auth/network-request-failed':'Tidak ada koneksi internet.',
  'auth/operation-not-allowed':'Login Email/Password belum diaktifkan di Firebase Console.'
};

try{
  const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VER}/`;
  const [appM, authM] = await Promise.all([ import(base+'firebase-app.js'), import(base+'firebase-auth.js') ]);
  fb = authM;
  auth = authM.getAuth(appM.initializeApp(firebaseConfig));
}catch(e){
  console.error('Firebase gagal dimuat', e);
}

function setAuthMode(m){
  authMode = m;
  $('#auth-title').textContent = m==='login' ? 'Login' : 'Sign Up';
  $('#auth-switch').textContent = m==='login' ? 'New here? Sign in' : 'Already have an account? Login';
  $('#auth-say').textContent = m==='login' ? '“Hey are you new here?”' : '“Welcome! Let’s make one.”';
  passEl.autocomplete = m==='login' ? 'current-password' : 'new-password';
  authMsg.textContent = '';
  checkAuthReady();
}
function resetAuthUI(){ emailEl.value=''; passEl.value=''; setAuthMode('login'); checkAuthReady(); }
function checkAuthReady(){
  const ok = emailEl.value.trim() && passEl.value;
  contBtn.style.opacity = ok ? 1 : 0;
  contBtn.style.pointerEvents = ok ? 'auto' : 'none';
  contBtn.style.transform = ok ? 'none' : 'translateY(8px)';
  contBtn.style.transition = 'all .3s';
}
[emailEl, passEl].forEach(e => { e.addEventListener('input', checkAuthReady); e.addEventListener('keydown', ev => { if(ev.key==='Enter') submitAuth(); }); });
$('#auth-switch').onclick = () => setAuthMode(authMode==='login' ? 'signup' : 'login');
contBtn.onclick = submitAuth;

let authBusy = false;
async function submitAuth(){
  if(authBusy) return;
  const email = emailEl.value.trim(), pw = passEl.value;
  if(!email || !pw) return;
  if(!fb){ authMsg.textContent = 'Firebase tidak bisa dimuat. Periksa koneksi internet lalu muat ulang halaman.'; return; }
  authBusy = true; contBtn.disabled = true; authMsg.textContent = '';
  try{
    if(authMode === 'login') await fb.signInWithEmailAndPassword(auth, email, pw);
    else await fb.createUserWithEmailAndPassword(auth, email, pw);
    toast(authMode==='signup' ? 'Akun dibuat. Selamat datang!' : 'Berhasil login.');
  }catch(err){
    console.error('Auth error:', err);
    authMsg.textContent = AUTH_ERRORS[err.code] || 'Gagal autentikasi. Periksa email dan password kamu.';
    if(err.code==='auth/user-not-found' || err.code==='auth/invalid-credential') $('#auth-say').textContent = '“Hmm, I don’t know you yet…”';
  }finally{
    authBusy = false; contBtn.disabled = false;
  }
}
async function logout(){
  disconnectBT(true);
  try{ if(fb && auth) await fb.signOut(auth); }catch(e){}
  currentUser = null; go('s-auth');
}
if(fb){
  fb.onAuthStateChanged(auth, user => {
    currentUser = user;
    if(user){ if(current !== 's-dash' && current !== 's-guide' && current !== 's-logout') go('s-dash'); }
    else if(current !== 's-auth'){ go('s-auth'); }
  });
}

/* =====================================================================
   BLUETOOTH + TERMINAL — Web Bluetooth Nordic UART, dari sultan_controler
   ===================================================================== */
let device = null, server = null, service = null, txCharacteristic = null, rxCharacteristic = null;
let connecting = false;

const termEl = $('#termlog'), tileTerm = $('#tile-term');
let logLines = [];
function esc(s){ return String(s).replace(/[&<>]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])); }
function timestamp(){ return new Date().toTimeString().split(' ')[0]; }
function addLog(msg, cls=''){
  logLines.push({t:timestamp(), msg, cls}); if(logLines.length>60) logLines.shift();
  termEl.innerHTML = logLines.slice(-6).map(l=>`<div class="${l.cls}">[${l.t}] ${esc(l.msg)}</div>`).join('');
  tileTerm.classList.add('has-log');
}
$('#term-clear').onclick = () => { logLines=[]; termEl.innerHTML=''; tileTerm.classList.remove('has-log'); };

let toastT;
function toast(msg){ const t=$('#toast'); if(!t) return; t.textContent=msg; t.classList.add('show'); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove('show'),2600); }

function connected(){ return !!(rxCharacteristic && device && device.gatt && device.gatt.connected); }

function renderDash(){
  const on = connected();
  $('#pwr').className = 'pwr ' + (connecting ? 'on busy' : on ? 'on' : 'off');
  $('#status').textContent = 'STATUS : ' + (connecting ? 'MENGHUBUNGKAN…' : on ? 'TERHUBUNG' : 'TERPUTUS');
  $('#btn-bt').textContent = on ? 'Disconnect To Bluetooth' : (connecting ? 'Connecting…' : 'Connect To Bluetooth');
  $('#btn-bt').disabled = connecting;
  setPino($('#dash-pino'), 'surprised');
  $('#pino-label').textContent = on && device ? ('Pino · ' + (device.name || 'micro:bit')) : 'Pino';
}

// Promise queue — mencegah tabrakan saat banyak perintah dikirim bersamaan
let gattQueue = Promise.resolve();
function queueGattOperation(op){ gattQueue = gattQueue.then(op, op); return gattQueue; }

function sendUART(data){
  if(!connected()){ console.warn('Belum terhubung. Data batal dikirim:', data); return false; }
  const bytes = encoder.encode(data + '\n');
  const ch = rxCharacteristic;   // tangkap sekarang: bisa jadi null saat antrean jalan
  queueGattOperation(() =>
    ch.writeValue(bytes).catch(err => { console.error(err); addLog('Gagal kirim data: ' + err.message, 'err'); })
  );
  return true;
}

function handleIncomingData(event){
  const text = new TextDecoder('utf-8').decode(event.target.value).trim();
  if(text) addLog('📩 micro:bit: ' + text, 'rx');
}

async function connectDevice(){
  if(connecting) return;
  if(!('bluetooth' in navigator)){
    addLog('Web Bluetooth tidak didukung. Pakai Chrome atau Edge (HTTPS atau localhost).', 'err');
    toast('Browser tidak mendukung Web Bluetooth'); return;
  }
  connecting = true; renderDash();
  try{
    addLog('Mencari perangkat micro:bit...', 'sys');
    device = await navigator.bluetooth.requestDevice({ filters: DEVICE_FILTERS, optionalServices: [UART_SERVICE_UUID] });
    addLog('Menghubungkan ke GATT server...', 'sys');
    device.addEventListener('gattserverdisconnected', onDisconnected);
    server = await device.gatt.connect();
    addLog('Menemukan UART Service...', 'sys');
    service = await server.getPrimaryService(UART_SERVICE_UUID);
    addLog('Menghubungkan jalur komunikasi...', 'sys');
    txCharacteristic = await service.getCharacteristic(TX_CHAR_UUID);
    rxCharacteristic = await service.getCharacteristic(RX_CHAR_UUID);
    await txCharacteristic.startNotifications();
    txCharacteristic.addEventListener('characteristicvaluechanged', handleIncomingData);
    addLog('Tersambung ke micro:bit! 🎉', 'sys');
    toast('Bluetooth terhubung');
  }catch(error){
    console.error(error);
    const m = error && error.name==='NotFoundError' ? 'Pemilihan perangkat dibatalkan.' : (error && error.message) || String(error);
    addLog('❌ Gagal terhubung: ' + m, 'err'); toast('Gagal terhubung');
    try{ device && device.gatt && device.gatt.connected && device.gatt.disconnect(); }catch(e){}
    resetConnectionState();
  }finally{
    connecting = false; renderDash();
  }
}
function disconnectBT(silent){
  if(device && device.gatt && device.gatt.connected){
    if(!silent) addLog('Memutuskan koneksi...', 'sys');
    try{ sendUART('joy:0,0'); sendUART('stop'); }catch(e){}
    device.gatt.disconnect();   // memicu onDisconnected
  }else{
    resetConnectionState();
  }
  renderDash();
}
function onDisconnected(){
  addLog('Bluetooth Terputus.', 'err'); toast('Bluetooth terputus');
  resetConnectionState(); renderDash();
}
function resetConnectionState(){
  releaseAllInputs();
  device = server = service = txCharacteristic = rxCharacteristic = null;
  setMove(null);
}

/* kirim perintah teks kustom dari terminal */
$('#cmd-form').addEventListener('submit', e => {
  e.preventDefault();
  const inp = $('#cmd-in'), val = inp.value.trim();
  if(!val) return;
  if(!connected()){ toast('Sambungkan Bluetooth dulu'); addLog('Perintah ditolak: belum terhubung.', 'err'); return; }
  addLog('You sent: “' + val + '”');
  sendUART(val); inp.value = '';
});

/* =====================================================================
   MOVEMENT — D-pad, STOP, Joystick, keyboard (protokol sultan_controler)
   D-pad: tekan = "UP/DOWN/LEFT/RIGHT/STOP", lepas = huruf kecil
   Joystick: "joy:x,y" (-100..100), lepas = "joy:0,0"
   ===================================================================== */
const labels = { up:'Driving forward', down:'Driving backward', left:'Turning left', right:'Turning right', stop:'Stopped' };
const moveRot = { up:-90, down:90, left:180, right:0 };
const mIco = $('#move-ico'), mDot = $('#move-dot'), mTag = $('#tile-move .tag');
const IDLE_ICON = '<path d="M26 22H72a14 14 0 0 1 0 28H30a14 14 0 0 0 0 28H74"/><path d="M38 8 24 22l14 14"/><path d="M62 64 76 78 62 92"/>';
function setMove(dir){
  if(dir && moveRot[dir] !== undefined){
    mIco.innerHTML = '<path d="M14 50h66M56 24l26 26-26 26"/>';
    mIco.style.transform = `rotate(${moveRot[dir]}deg)`;
    mDot.style.background = '#5be3a4'; mDot.style.boxShadow = '0 0 12px #5be3a4'; mDot.style.width = mDot.style.height = '13px';
    mTag.textContent = {up:'MAJU',down:'MUNDUR',left:'KIRI',right:'KANAN'}[dir];
  }else{
    mIco.style.transform = ''; mIco.innerHTML = IDLE_ICON;
    mDot.style.background = '#fff'; mDot.style.boxShadow = 'none'; mDot.style.width = mDot.style.height = '11px';
    mTag.textContent = 'MOVEMENT';
  }
}

/* --- D-pad + STOP --- */
const held = new Set();               // tombol yang sedang ditekan
function pressDir(dir, btn){
  if(held.has(dir)) return;
  if(!connected()){ toast('Sambungkan Bluetooth dulu'); addLog('Perintah ditolak: belum terhubung.', 'err'); return; }
  held.add(dir); btn && btn.classList.add('pressed');
  addLog(labels[dir] + '.');
  sendUART(dir.toUpperCase());
  setMove(dir === 'stop' ? null : dir);
}
function releaseDir(dir, btn){
  if(!held.has(dir)) return;
  held.delete(dir); btn && btn.classList.remove('pressed');
  sendUART(dir.toLowerCase());
  if(dir !== 'stop') setMove([...held].find(d=>d!=='stop') || null);
}
const padBtns = { up:$('#b-up'), down:$('#b-down'), left:$('#b-left'), right:$('#b-right'), stop:$('#b-stop') };
Object.entries(padBtns).forEach(([dir, b])=>{
  b.addEventListener('pointerdown', e=>{ e.preventDefault(); try{ b.setPointerCapture(e.pointerId);}catch(_){} pressDir(dir, b); });
  ['pointerup','pointercancel','lostpointercapture'].forEach(ev=> b.addEventListener(ev, ()=>releaseDir(dir, b)));
  b.addEventListener('contextmenu', e=>e.preventDefault());
});

/* --- Joystick --- */
const joy = $('#joy'), knob = $('#knob'), joyLabel = $('#joy-label');
const JOY_R = 67;
let joyPid = null, joyLast = 0, joyActive = false;
function joyMove(e){
  const r = joy.getBoundingClientRect(), k = r.width/230;
  let dx = (e.clientX-(r.left+r.width/2))/k, dy = (e.clientY-(r.top+r.height/2))/k;
  const d = Math.hypot(dx,dy); if(d > JOY_R){ dx *= JOY_R/d; dy *= JOY_R/d; }
  knob.style.transform = `translate(${dx}px,${dy}px)`;
  const nx = Math.round(dx/JOY_R*100), ny = Math.round(-dy/JOY_R*100);
  joyLabel.textContent = `Joystick (${nx}, ${ny})`;
  const now = Date.now();
  if(now - joyLast > JOY_INTERVAL_MS){ sendUART(`joy:${nx},${ny}`); joyLast = now; }
  const mag = Math.hypot(nx,ny);
  setMove(mag < 25 ? null : Math.abs(nx) > Math.abs(ny) ? (nx>0?'right':'left') : (ny>0?'up':'down'));
}
function joyRelease(){
  if(!joyActive) return;
  joyActive = false; joyPid = null;
  joy.classList.remove('drag','active'); knob.style.transform = '';
  joyLabel.textContent = 'Joystick';
  sendUART('joy:0,0'); setMove(null);
}
joy.addEventListener('pointerdown', e=>{
  e.preventDefault();
  if(!connected()){ toast('Sambungkan Bluetooth dulu'); return; }
  joyActive = true; joyPid = e.pointerId; try{ joy.setPointerCapture(joyPid); }catch(_){}
  joy.classList.add('drag','active'); joyMove(e);
});
joy.addEventListener('pointermove', e=>{ if(joyActive && e.pointerId===joyPid) joyMove(e); });
['pointerup','pointercancel','lostpointercapture'].forEach(ev=>joy.addEventListener(ev, joyRelease));

function releaseAllInputs(){
  [...held].forEach(d=>{ held.delete(d); padBtns[d].classList.remove('pressed'); });
  joyRelease();
}

/* --- keyboard: panah = gerak, spasi = stop --- */
const keyDir = { ArrowUp:'up', ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right', ' ':'stop' };
addEventListener('keydown', e=>{
  if(current !== 's-dash' || e.repeat || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  const dir = keyDir[e.key]; if(!dir) return;
  e.preventDefault(); pressDir(dir, padBtns[dir]);
});
addEventListener('keyup', e=>{
  const dir = keyDir[e.key]; if(!dir) return;
  releaseDir(dir, padBtns[dir]);
});
addEventListener('blur', ()=>{ [...held].forEach(d=>releaseDir(d, padBtns[d])); joyRelease(); });
document.addEventListener('visibilitychange', ()=>{ if(document.hidden){ [...held].forEach(d=>releaseDir(d, padBtns[d])); joyRelease(); } });

/* dashboard buttons */
$('#btn-bt').onclick = () => connected() ? disconnectBT() : connectDevice();
$('#pwr').onclick = () => $('#btn-bt').click();
$('#btn-logout').onclick = () => go('s-logout');
$('#btn-guide').onclick = () => go('s-guide');

/* logout screen */
$('#lo-yes').onclick = logout;
$('#lo-no').onclick = () => go('s-dash');
$('#lo-back').onclick = () => go('s-dash');

/* guidebook */
let gbIdx = 0;
function gbShow(i){
  gbIdx = Math.max(0, Math.min(2, i));
  $$('#gb-pages>div').forEach((d,n)=>d.classList.toggle('on', n===gbIdx));
  $('#gb-next').style.display = gbIdx===2 ? 'none' : 'flex';
}
$('#gb-next').onclick = () => gbShow(gbIdx+1);
$('#gb-back').onclick = () => gbIdx===0 ? go('s-dash') : gbShow(gbIdx-1);

/* init */
addEventListener('beforeunload', ()=>{ try{ if(connected()){ sendUART('joy:0,0'); sendUART('stop'); } }catch(e){} });
go('s-auth');