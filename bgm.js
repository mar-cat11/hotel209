// Gapless looping BGM + one-shot SE via Web Audio; starts on the first user gesture (iOS autoplay rule).
// iOS can leave a context "interrupted" after the app is backgrounded, so a fresh context is built on return.
let ctx = null;
// The iOS app plays sound natively (HotelAudio plugin in ios_app): Web Audio in its WebView can stay silent after the
// app returns from the background, while AVAudioEngine pauses and resumes with the app like any other iOS game.
const native = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.HotelAudio : null;
const seUrls = {}, seBufs = {}, loading = {}, loops = {};   // loops: the BGM and the other looping sounds; vol is what the game sets (e.g. carousel)
const level = { bgm: 1, se: 1 };   // the player's volume for everything that loops and for the one-shot sounds
export const BGM_VOLUME = 0.45;
export function startBgm(url, volume = BGM_VOLUME, se = {}, extraLoops = {}) {
  const bgm = loops.bgm ??= { url, buf: null, gain: null, vol: volume };
  for (const [k, u] of Object.entries(extraLoops)) loops[k] ??= { url: u, buf: null, gain: null, vol: 0 };
  if (native) { native.start({ bgm: { url, volume: volume * level.bgm }, se, loops: extraLoops }).catch(e => console.error(e)); return; }
  let started = false, building = null;
  Object.assign(seUrls, se);
  // Asked for once, however often the player taps while it loads; a failed one may be asked for again.
  const load = async (c, u) => {
    const response = await fetch(u);
    if (!response.ok) throw new Error(`Audio HTTP ${response.status}: ${u}`);
    return c.decodeAudioData(await response.arrayBuffer());
  };
  const audio = (c, u) => loading[u] ??= load(c, u).catch(error => { delete loading[u]; throw error; });
  const startLoop = async (l, c) => {
    l.buf ??= await audio(c, l.url);
    if (c !== ctx || document.hidden || l.gain) return;
    l.gain = c.createGain(); l.gain.gain.value = l.vol * level.bgm; l.gain.connect(c.destination);
    const s = c.createBufferSource(); s.buffer = l.buf; s.loop = true; s.connect(l.gain); s.start();
  };
  // The other loops and the one-shot sounds, as far as they are not there yet.
  const startRest = c => {
    for (const l of Object.values(loops)) if (!l.gain) startLoop(l, c).catch(() => {});
    for (const [k, u] of Object.entries(seUrls)) if (!seBufs[k]) audio(c, u).then(b => { seBufs[k] = b; }).catch(() => {});
  };
  const drop = () => {
    const old = ctx; ctx = null; building = null;
    for (const l of Object.values(loops)) l.gain = null;
    old?.close().catch(() => {});
  };
  const build = async () => {
    if (ctx || building || document.hidden) return;
    const c = new (window.AudioContext || window.webkitAudioContext)();
    ctx = c; building = c;
    try {
      await startLoop(bgm, c);   // the BGM decides whether the context works; the other loops may fail alone
      if (c !== ctx || document.hidden) return;
      await c.resume();
      if (c !== ctx || document.hidden) return;
      startRest(c);
    } catch (error) {
      if (c === ctx) drop();
      // A later user gesture retries failed network/decode/context creation.
    } finally { if (building === c) building = null; }
  };
  const attempt = () => { build().catch(() => {}); };
  const unlock = () => {
    started = true;
    if (!ctx) attempt();
    else {
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      if (!building) startRest(ctx);
    }
  };
  ['pointerdown', 'keydown', 'touchend'].forEach(t => addEventListener(t, unlock, { capture: true, passive: true }));
  document.addEventListener('visibilitychange', () => {
    if (!started) return;
    if (document.hidden) drop(); else attempt();   // tries to resume right away; a later tap resumes it if iOS refuses
  });
  addEventListener('pageshow', e => { if (e.persisted && started && !document.hidden) { drop(); attempt(); } });
}
// Play a one-shot SE; silently skipped until audio is unlocked and the sound is decoded.
export function playSe(name, volume = 1, rate = 1) {
  volume *= level.se;
  if (native) { native.playSe({ name, volume, rate }); return; }
  const buf = seBufs[name]; if (!ctx || ctx.state !== 'running' || !buf) return;
  const g = ctx.createGain(); g.gain.value = volume; g.connect(ctx.destination);
  const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate; s.connect(g); s.start();
}
// Set a looping sound's volume (0–1), including "bgm"; eased so position updates don't click.
export function setLoopVolume(name, v) {
  const l = loops[name]; if (!l || l.vol === v) return;
  l.vol = v; sendVolume(name, l);
}
function sendVolume(name, l) {
  const volume = l.vol * level.bgm;
  if (native) native.setLoopVolume({ name, volume });
  else if (l.gain && ctx) l.gain.gain.setTargetAtTime(volume, ctx.currentTime, .15);
}
// The player's volume settings, on top of the volumes the game asks for (1 = as mixed).
export function setLevels(bgm, se) {
  level.bgm = bgm; level.se = se;
  for (const [name, l] of Object.entries(loops)) sendVolume(name, l);
}
