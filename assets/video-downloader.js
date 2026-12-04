/* Giverny video and audio downloader. Browser only: files go from the host straight to your device.
 * Supports direct media files and HLS (.m3u8) streams (quality choice, AES-128, audio only, batch).
 * It cannot fetch YouTube, Instagram, TikTok or Facebook pages: browsers block that, and those platforms don't allow it. */
const $ = (s, el = document) => el.querySelector(s);
const track = (n, p) => { try { window.giverny && window.giverny.track(n, p); } catch {} };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let toastT; function toast(m, ms = 3500) { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), ms); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fmtSize = n => n >= 1e9 ? (n / 1e9).toFixed(2) + " GB" : n >= 1e6 ? (n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + " MB" : n >= 1e3 ? Math.round(n / 1e3) + " KB" : n + " B";
const fmtDur = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); };
const MEDIA_EXT = /\.(mp4|m4v|mov|webm|mkv|avi|ogv|3gp|mp3|m4a|aac|wav|ogg|oga|opus|flac)(\?|#|$)/i, AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac)(\?|#|$)/i;

/* ---------------- platforms we can't (and won't) download from ---------------- */
const PLATFORMS = [
  { re: /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/, name: "YouTube", own: "Your own videos: YouTube Studio → Content → ⋮ → Download.", other: "To watch offline, use the Download button in the YouTube app (YouTube Premium)." },
  { re: /(^|\.)(instagram\.com|instagr\.am)$/, name: "Instagram", own: "Your own posts and Reels: Accounts Center → Your information and permissions → Download your information.", other: "You can save posts to a collection inside the app." },
  { re: /(^|\.)(facebook\.com|fb\.watch|fb\.com|fbcdn\.net)$/, name: "Facebook", own: "Your own videos: Settings → Your Facebook information → Download your information.", other: "You can save videos to watch later inside Facebook." },
  { re: /(^|\.)(tiktok\.com|vm\.tiktok\.com)$/, name: "TikTok", own: "Your own videos: Settings and privacy → Account → Download your data.", other: "Where the creator allows it, the app’s Save video option downloads the clip." },
  { re: /(^|\.)(twitter\.com|x\.com|t\.co)$/, name: "X (Twitter)", own: "Your own posts: Settings → Your account → Download an archive of your data.", other: "" },
  { re: /(^|\.)(vimeo\.com)$/, name: "Vimeo", own: "", other: "Vimeo shows a Download button on videos where the owner has allowed it." },
  { re: /(^|\.)(reddit\.com|redd\.it|twitch\.tv|dailymotion\.com|snapchat\.com|pinterest\.com|linkedin\.com|netflix\.com|primevideo\.com|disneyplus\.com|hulu\.com|spotify\.com|soundcloud\.com)$/, name: "This site", own: "", other: "" }
];

/* ---------------- jobs ---------------- */
const jobs = []; let seq = 0;
const listEl = $("#vd-list");

function addLinks(text) {
  const urls = [...new Set(text.split(/[\s,]+/).map(s => s.trim()).filter(Boolean))].slice(0, 60);
  if (!urls.length) { toast("Paste at least one link first."); return; }
  let n = 0;
  for (const raw of urls) {
    if (jobs.some(j => j.url === raw)) continue;
    const job = { id: ++seq, url: raw, state: "analyzing", info: null, choice: 0, progress: 0, msg: "" }; jobs.push(job); n++;
    const li = document.createElement("li"); li.className = "vi"; li.id = "job-" + job.id; listEl.appendChild(li); job.el = li; render(job);
    analyze(job);
  }
  syncTop(); track("vd_analyze", { links: n });
}

async function analyze(job) {
  let u;
  try { u = new URL(job.url); if (!/^https?:$/.test(u.protocol)) throw 0; } catch { return fail(job, "invalid", "That doesn’t look like a web link. Links should start with http:// or https://."); }
  const plat = PLATFORMS.find(p => p.re.test(u.hostname));
  if (plat) { job.state = "unsupported"; job.platform = plat; return render(job); }
  try {
    const head = await probe(job.url);
    if (head.kind === "hls") job.info = await analyzeHls(job.url);
    else if (head.kind === "file") job.info = await analyzeFile(job.url, head);
    else if (head.kind === "html") return fail(job, "html", "This link is a web page, not a video or audio file. Paste the direct link to the media file (it usually ends in .mp4, .mp3 or .m3u8).");
    else return fail(job, "unknown", "Couldn’t tell what this link is. Paste a direct link to a video or audio file, or an .m3u8 stream.");
    job.state = "ready"; job.choice = 0;
  } catch (e) {
    if (e && e.cors) { job.state = "blocked"; job.msg = e.message; job.playable = await probeVideo(job.url); return render(job), syncTop(); }
    return fail(job, "error", e.message || "Couldn’t read this link.");
  }
  render(job); syncTop();
}
function fail(job, kind, msg) { job.state = "error"; job.msg = msg; render(job); syncTop(); }

/* Ask the host what this link is. A TypeError from fetch means the browser blocked it (no CORS permission). */
async function probe(url) {
  const ctl = new AbortController(); let r;
  try { r = await fetch(url, { signal: ctl.signal, cache: "no-store" }); }
  catch (e) { const err = new Error("This host doesn’t allow other websites to download its files, so it can’t be saved from here. (It may still play when opened directly.)"); err.cors = true; throw err; }
  const type = (r.headers.get("content-type") || "").toLowerCase(), size = +r.headers.get("content-length") || 0, ok = r.ok;
  let sniff = ""; if (/text|mpegurl|octet|json|xml|^$/.test(type) || !type) { try { const rd = r.body.getReader(); const { value } = await rd.read(); sniff = new TextDecoder().decode((value || new Uint8Array()).subarray(0, 512)); } catch {} }
  ctl.abort();
  if (!ok) throw new Error(`The host answered with an error (${r.status}). Check that the link still works.`);
  const path = new URL(url).pathname;
  if (/mpegurl/.test(type) || /\.m3u8$/i.test(path) || sniff.startsWith("#EXTM3U")) return { kind: "hls", type };
  if (/^(video|audio)\//.test(type) || MEDIA_EXT.test(path) || (/octet-stream/.test(type) && MEDIA_EXT.test(path))) return { kind: "file", type, size };
  if (/html/.test(type) || /^\s*<(!doctype|html)/i.test(sniff)) return { kind: "html" };
  return { kind: "unknown", type, size };
}
function probeVideo(url) {
  return new Promise(res => { const v = document.createElement("video"); v.preload = "metadata"; v.muted = true; const t = setTimeout(() => { v.src = ""; res(false); }, 7000);
    v.onloadedmetadata = () => { clearTimeout(t); v.src = ""; res(true); }; v.onerror = () => { clearTimeout(t); res(false); }; v.src = url; });
}

/* ---------------- direct files ---------------- */
async function analyzeFile(url, head) {
  const name = fileName(url), isAudio = /^audio\//.test(head.type) || AUDIO_EXT.test(new URL(url).pathname), ext = (name.match(/\.(\w{2,5})$/) || [, ""])[1].toUpperCase() || (head.type.split("/")[1] || "").toUpperCase();
  const info = { kind: "file", title: name, size: head.size, isAudio, options: [] };
  let res = ""; let dur = 0;
  if (!isAudio) { const m = await metaOf(url); if (m) { res = m.h && m.w ? Math.min(m.w, m.h) + "p" : ""; dur = m.d; } }
  info.dur = dur;
  info.options.push({ id: "orig", type: isAudio ? "audio" : "video", label: isAudio ? "Audio" : res || "Original quality", sub: [ext, head.size ? fmtSize(head.size) : "", dur ? fmtDur(dur) : ""].filter(Boolean).join(" · "), best: true });
  if (!isAudio && (!head.size || head.size <= 700e6) && (!dur || dur <= 3600)) info.options.push({ id: "wav", type: "audio", label: "Audio only", sub: "WAV · lossless" });
  return info;
}
function metaOf(url) {
  return new Promise(res => { const v = document.createElement("video"); v.preload = "metadata"; v.muted = true; const t = setTimeout(() => { v.src = ""; res(null); }, 7000);
    v.onloadedmetadata = () => { clearTimeout(t); const o = { w: v.videoWidth, h: v.videoHeight, d: v.duration }; v.src = ""; res(o); }; v.onerror = () => { clearTimeout(t); res(null); }; v.src = url; });
}
function fileName(url) { try { const p = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() || ""); const n = p.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 120); return n && /\.\w{2,5}$/.test(n) ? n : (n || new URL(url).hostname) + ".mp4"; } catch { return "video.mp4"; } }

/* ---------------- HLS ---------------- */
const attrs = s => { const o = {}; for (const m of s.matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)) o[m[1]] = m[2].replace(/^"|"$/g, ""); return o; };
const abs = (u, base) => new URL(u, base).href;
async function getText(url) { const r = await fetch(url, { cache: "no-store" }); if (!r.ok) throw new Error(`The stream answered with an error (${r.status}).`); return r.text(); }
function parseMedia(text, base) {
  const lines = text.split(/\r?\n/).map(l => l.trim()), segs = []; let key = null, map = null, dur = 0, msq = 0, end = false, byterange = false, ext = null, seg = 0;
  for (let i = 0; i < lines.length; i++) { const l = lines[i];
    if (l.startsWith("#EXT-X-MEDIA-SEQUENCE:")) msq = +l.split(":")[1] || 0;
    else if (l.startsWith("#EXT-X-ENDLIST")) end = true;
    else if (l.startsWith("#EXT-X-KEY:")) { const a = attrs(l.slice(11)); key = a.METHOD === "NONE" ? null : { method: a.METHOD, uri: a.URI ? abs(a.URI, base) : null, iv: a.IV || null }; }
    else if (l.startsWith("#EXT-X-MAP:")) { const a = attrs(l.slice(11)); if (a.BYTERANGE) byterange = true; map = a.URI ? abs(a.URI, base) : null; }
    else if (l.startsWith("#EXT-X-BYTERANGE")) byterange = true;
    else if (l.startsWith("#EXTINF:")) dur = parseFloat(l.slice(8)) || 0;
    else if (l && !l.startsWith("#")) { segs.push({ uri: abs(l, base), dur, key, map, seq: msq + seg }); seg++; ext = ext || (l.split("?")[0].match(/\.(\w+)$/) || [])[1]; }
  }
  return { segs, end, byterange, total: segs.reduce((a, s) => a + s.dur, 0), fmp4: !!(segs[0] && segs[0].map) || /^(m4s|mp4|m4a|cmfv|cmfa)$/i.test(ext || "") };
}
async function analyzeHls(url) {
  const text = await getText(url); if (!text.includes("#EXTM3U")) throw new Error("That doesn’t look like a valid .m3u8 playlist.");
  const info = { kind: "hls", title: new URL(url).hostname + (new URL(url).pathname.split("/").filter(Boolean).slice(-2, -1)[0] ? " · " + new URL(url).pathname.split("/").filter(Boolean).slice(-2, -1)[0] : ""), options: [], url };
  if (!text.includes("#EXT-X-STREAM-INF")) {
    const pl = parseMedia(text, url); if (!pl.end) throw new Error("This is a live stream, which can’t be saved because it has no end yet.");
    info.dur = pl.total; info.options.push({ id: "v0", type: "video", label: "Original quality", sub: "Stream · " + fmtDur(pl.total), uri: url, best: true });
    if (!pl.fmp4) info.options.push({ id: "a0", type: "audio", label: "Audio only", sub: "AAC", uri: url, extract: true });
    return info;
  }
  const lines = text.split(/\r?\n/).map(l => l.trim()), vars = [], media = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith("#EXT-X-STREAM-INF:")) { const a = attrs(lines[i].slice(18)); let j = i + 1; while (j < lines.length && (!lines[j] || lines[j].startsWith("#"))) j++; if (lines[j]) vars.push({ a, uri: abs(lines[j], url) }); }
    else if (lines[i].startsWith("#EXT-X-MEDIA:")) { const a = attrs(lines[i].slice(13)); if (a.TYPE === "AUDIO") media.push({ a, uri: a.URI ? abs(a.URI, url) : null }); }
  }
  const px = v => { const [w, h] = (v.a.RESOLUTION || "0x0").split("x").map(Number); return (w || 0) * (h || 0); };
  vars.sort((x, y) => (px(y) - px(x)) || (+y.a.BANDWIDTH - +x.a.BANDWIDTH));
  const seen = new Set(), uniq = vars.filter(v => { const k = v.uri; if (seen.has(k)) return false; seen.add(k); return true; });
  try { const first = parseMedia(await getText(uniq[0].uri), uniq[0].uri); if (!first.end) throw new Error("This is a live stream, which can’t be saved because it has no end yet."); info.dur = first.total; } catch (e) { if (/live/.test(e.message)) throw e; }
  uniq.forEach((v, i) => {
    const h = Math.min(...(v.a.RESOLUTION || "0x0").split("x").map(Number).filter(Boolean), Infinity) || 0, bw = +(v.a.AVERAGE_BANDWIDTH || v.a.BANDWIDTH) || 0;
    const aud = v.a.AUDIO ? media.find(m => m.a["GROUP-ID"] === v.a.AUDIO && m.uri && (m.a.DEFAULT === "YES" || true)) : null;
    const est = info.dur && bw ? bw / 8 * info.dur : 0;
    info.options.push({ id: "v" + i, type: "video", label: h ? h + "p" : bw ? Math.round(bw / 1000) + " kbps" : "Original", sub: [bw ? (bw / 1e6).toFixed(1) + " Mbps" : "", est ? "≈ " + fmtSize(est) : "", aud ? "+ separate audio file" : ""].filter(Boolean).join(" · "), uri: v.uri, audioUri: aud ? aud.uri : null, best: i === 0, est });
  });
  const aOnly = media.find(m => m.uri && m.a.DEFAULT === "YES") || media.find(m => m.uri);
  if (aOnly) info.options.push({ id: "a0", type: "audio", label: "Audio only", sub: "separate audio track", uri: aOnly.uri });
  else info.options.push({ id: "a0", type: "audio", label: "Audio only", sub: "AAC · from the stream", uri: uniq[uniq.length - 1].uri, extract: true });
  return info;
}

/* AES-128 segment decryption */
const keyCache = new Map();
async function decrypt(buf, seg) {
  const k = seg.key; if (!k) return buf;
  if (k.method !== "AES-128") throw new Error("This stream uses " + k.method + " protection, which can’t be saved.");
  if (!keyCache.has(k.uri)) keyCache.set(k.uri, fetch(k.uri).then(r => { if (!r.ok) throw new Error("Couldn’t get the stream’s decryption key."); return r.arrayBuffer(); }).then(b => crypto.subtle.importKey("raw", b, "AES-CBC", false, ["decrypt"])));
  const iv = new Uint8Array(16); if (k.iv) { const h = k.iv.replace(/^0x/i, "").padStart(32, "0"); for (let i = 0; i < 16; i++) iv[i] = parseInt(h.substr(i * 2, 2), 16); } else { new DataView(iv.buffer).setUint32(12, seg.seq >>> 0); }
  return crypto.subtle.decrypt({ name: "AES-CBC", iv }, await keyCache.get(k.uri), buf);
}
async function fetchSeg(seg, tries = 3) {
  let err; for (let t = 0; t < tries; t++) { try { const r = await fetch(seg.uri); if (!r.ok) throw new Error("Segment error " + r.status); return await decrypt(await r.arrayBuffer(), seg); } catch (e) { err = e; if (/protection|decryption key/.test(e.message)) throw e; await sleep(400 * (t + 1)); } }
  throw err;
}

/* MPEG-TS: pull the audio stream out (AAC/MP3) without re-encoding */
function makeTsAudio() {
  let pmtPid = null, audioPid = null, kind = null, cur = null; const out = [];
  const flush = () => { if (!cur) return; const b = cat(cur); cur = null; if (b.length > 9 && b[0] === 0 && b[1] === 0 && b[2] === 1) out.push(b.subarray(9 + b[8])); };
  return {
    push(bytes) { const u = new Uint8Array(bytes);
      for (let o = 0; o + 188 <= u.length; o += 188) { if (u[o] !== 0x47) { const n = u.indexOf(0x47, o + 1); if (n < 0) break; o = n - 188; continue; }
        const pusi = !!(u[o + 1] & 0x40), pid = ((u[o + 1] & 0x1f) << 8) | u[o + 2], afc = (u[o + 3] >> 4) & 3; let p = o + 4; if (afc & 2) p += 1 + u[p]; if (!(afc & 1) || p >= o + 188) continue;
        const pl = u.subarray(p, o + 188);
        if (pid === 0 && pmtPid === null && pusi) { const s = pl[0] + 1; pmtPid = ((pl[s + 10] & 0x1f) << 8) | pl[s + 11]; }
        else if (pid === pmtPid && audioPid === null && pusi) { const s = pl[0] + 1, secLen = ((pl[s + 1] & 0x0f) << 8) | pl[s + 2], pinfo = ((pl[s + 10] & 0x0f) << 8) | pl[s + 11]; let q = s + 12 + pinfo; const endq = s + 3 + secLen - 4;
          while (q + 5 <= endq) { const st = pl[q], ep = ((pl[q + 1] & 0x1f) << 8) | pl[q + 2], il = ((pl[q + 3] & 0x0f) << 8) | pl[q + 4]; if (st === 0x0f) { audioPid = ep; kind = "aac"; break; } if (st === 0x03 || st === 0x04) { audioPid = ep; kind = "mp3"; break; } q += 5 + il; } }
        else if (audioPid !== null && pid === audioPid) { if (pusi) { flush(); cur = []; } if (cur) cur.push(pl); }
      } },
    take() { return out.splice(0, out.length); }, finish() { flush(); }, get kind() { return kind; }
  };
}
const cat = arr => { let n = 0; for (const a of arr) n += a.length; const o = new Uint8Array(n); let p = 0; for (const a of arr) { o.set(a, p); p += a.length; } return o; };

/* ---------------- saving ---------------- */
function makeSink(name, mime, est) {
  const chunks = []; let bytes = 0, stream = null;
  return {
    async open() { if (est > 250e6 && window.showSaveFilePicker) { try { const h = await window.showSaveFilePicker({ suggestedName: name }); stream = await h.createWritable(); } catch (e) { if (e && e.name === "AbortError") throw new Error("Save cancelled."); } } },
    async write(b) { const u = b instanceof Uint8Array ? b : new Uint8Array(b); bytes += u.length; if (stream) await stream.write(u); else chunks.push(u); if (!stream && bytes > 1.9e9) throw new Error("This file is too large to save from the browser on this device. Try a lower quality or a laptop."); },
    async close() { if (stream) { await stream.close(); return bytes; } const url = URL.createObjectURL(new Blob(chunks, { type: mime })); const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); return bytes; },
    get bytes() { return bytes; }, name
  };
}

async function downloadFile(job, opt) {
  const name = job.info.title, setP = f => { job.progress = f; paint(job); };
  if (opt.id === "wav") {
    const buf = await fetchWithProgress(job.url, setP, 0.8); setMsg(job, "Extracting audio…");
    const ac = new (window.AudioContext || window.webkitAudioContext)(); let audio;
    try { audio = await ac.decodeAudioData(buf); } catch { throw new Error("Couldn’t read the audio in this file (the browser can’t decode it)."); } finally { try { ac.close(); } catch {} }
    const wav = encodeWav(audio); const sink = makeSink(name.replace(/\.\w+$/, "") + ".wav", "audio/wav", wav.length); await sink.open(); await sink.write(wav); await sink.close(); setP(1); return { name: name.replace(/\.\w+$/, "") + ".wav", bytes: wav.length };
  }
  const sink = makeSink(name, job.info.isAudio ? "audio/*" : "video/*", job.info.size); await sink.open();
  const r = await fetch(job.url); if (!r.ok) throw new Error("The host answered with an error (" + r.status + ").");
  const total = +r.headers.get("content-length") || job.info.size || 0, rd = r.body.getReader(); let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; await sink.write(value); got += value.length; if (total) setP(Math.min(0.99, got / total)); else setMsg(job, "Downloading… " + fmtSize(got)); }
  await sink.close(); setP(1); return { name, bytes: sink.bytes };
}
async function fetchWithProgress(url, setP, share) {
  const r = await fetch(url); if (!r.ok) throw new Error("The host answered with an error (" + r.status + ")."); const total = +r.headers.get("content-length") || 0, rd = r.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (total) setP(Math.min(share, got / total * share)); }
  return cat(parts).buffer;
}
function encodeWav(ab) {
  const ch = ab.numberOfChannels, n = ab.length, sr = ab.sampleRate, out = new DataView(new ArrayBuffer(44 + n * ch * 2)), w = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); out.setUint32(4, 36 + n * ch * 2, true); w(8, "WAVEfmt "); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true); out.setUint32(24, sr, true); out.setUint32(28, sr * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); w(36, "data"); out.setUint32(40, n * ch * 2, true);
  const chans = []; for (let c = 0; c < ch; c++) chans.push(ab.getChannelData(c)); let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const v = Math.max(-1, Math.min(1, chans[c][i])); out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2; }
  return new Uint8Array(out.buffer);
}

async function downloadHls(job, opt) {
  const info = job.info, base = info.title.replace(/[^\w.-]+/g, "_").slice(0, 60) || "video", setP = f => { job.progress = f; paint(job); };
  // Downloads one media playlist: every segment is fetched (4+ at a time), decrypted, and written in order.
  const run = async (uri, extract, nameBase, share0, share1) => {
    const pl = parseMedia(await getText(uri), uri);
    if (!pl.segs.length) throw new Error("The stream has no video pieces to download.");
    if (!pl.end) throw new Error("This is a live stream, which can’t be saved because it has no end yet.");
    if (pl.byterange) throw new Error("This stream uses a layout (byte ranges) that isn’t supported yet.");
    const n = pl.segs.length, WIN = 8, tasks = [], est = (opt.est || 0) * (extract ? 0.1 : 1);
    const start = i => { if (i < n && !tasks[i]) { const p = fetchSeg(pl.segs[i]); p.catch(() => {}); tasks[i] = p; } };
    let sink = null, name = "", mode = null, tx = null, txOut = [], tsA = null, initWritten = false;
    const open = async (ext, mime) => { name = `${nameBase}.${ext}`; sink = makeSink(name, mime, est); await sink.open(); };
    const drainTx = async () => { while (txOut.length) { const o = txOut.shift(); if (!initWritten) { initWritten = true; await sink.write(o.initSegment); } await sink.write(o.data); } };
    const initSeg = pl.fmp4 && pl.segs[0].map ? await fetchSeg({ uri: pl.segs[0].map, key: pl.segs[0].key, seq: pl.segs[0].seq }) : null;
    for (let i = 0; i < Math.min(WIN, n); i++) start(i);
    for (let i = 0; i < n; i++) {
      const buf = await tasks[i]; tasks[i] = null; start(i + WIN);
      if (i === 0) {   // pick how to write this stream from its first piece
        if (pl.fmp4) { mode = "fmp4"; await open(extract ? "m4a" : "mp4", extract ? "audio/mp4" : "video/mp4"); if (initSeg) await sink.write(initSeg); }
        else if (extract) { mode = "tsaudio"; tsA = makeTsAudio(); tsA.push(buf); if (!tsA.kind) throw new Error("Couldn’t find an audio track in this stream that can be extracted."); await open(tsA.kind === "mp3" ? "mp3" : "aac", tsA.kind === "mp3" ? "audio/mpeg" : "audio/aac"); }
        else { tx = new window.muxjs.mp4.Transmuxer({ keepOriginalTimestamps: false }); tx.on("data", d => txOut.push(d)); tx.push(new Uint8Array(buf)); tx.flush(); mode = txOut.length ? "mp4" : "ts"; await open(mode === "mp4" ? "mp4" : "ts", mode === "mp4" ? "video/mp4" : "video/mp2t"); }
      }
      if (mode === "fmp4" || mode === "ts") await sink.write(buf);
      else if (mode === "tsaudio") { if (i > 0) tsA.push(buf); for (const c of tsA.take()) await sink.write(c); }
      else if (mode === "mp4") { if (i > 0) { tx.push(new Uint8Array(buf)); tx.flush(); } await drainTx(); }
      setP(share0 + (share1 - share0) * (i + 1) / n);
    }
    if (mode === "tsaudio") { tsA.finish(); for (const c of tsA.take()) await sink.write(c); }
    await sink.close(); return { name, bytes: sink.bytes };
  };
  if (opt.type === "audio") { const r = await run(opt.uri, !!opt.extract, base + "-audio", 0, 1); setP(1); return r; }
  if (opt.audioUri) { const r1 = await run(opt.uri, false, `${base}-${opt.label}`, 0, 0.8); setMsg(job, "Downloading the audio track…"); const r2 = await run(opt.audioUri, false, `${base}-${opt.label}-audio`, 0.8, 1); setP(1); return { name: r1.name + " + " + r2.name, bytes: r1.bytes + r2.bytes }; }
  const r = await run(opt.uri, false, `${base}-${opt.label}`, 0, 1); setP(1); return r;
}

/* ---------------- run a job ---------------- */
let running = Promise.resolve();
async function startDownload(job) {
  if (job.state === "downloading") return; const opt = job.info.options[job.choice]; job.state = "downloading"; job.progress = 0; job.msg = ""; render(job); syncTop();
  try {
    const res = job.info.kind === "hls" ? await downloadHls(job, opt) : await downloadFile(job, opt);
    job.state = "done"; job.result = res; track("vd_download", { kind: job.info.kind, type: opt.type });
  } catch (e) { console.error(e); job.state = "ready"; job.msg = e.message || "The download failed."; toast(job.msg, 6000); }
  render(job); syncTop();
}
const queue = job => { running = running.then(() => startDownload(job)); return running; };

/* ---------------- UI ---------------- */
function setMsg(job, m) { job.msg = m; const el = $(".vi-status", job.el); if (el) el.textContent = m; }
function paint(job) { const f = $(".bar-fill", job.el); if (f) f.style.width = Math.round(job.progress * 100) + "%"; const s = $(".vi-status", job.el); if (s && job.state === "downloading" && !job.msg.startsWith("Down") && !/Extract/.test(job.msg)) s.textContent = Math.round(job.progress * 100) + "%"; }
function render(job) {
  const li = job.el, i = job.info;
  const head = `<div class="vi-head"><div><div class="vi-title">${esc(i ? i.title : job.platform ? job.platform.name + " link" : "Checking link…")}</div><div class="vi-url">${esc(job.url)}</div></div><button class="vi-x" aria-label="Remove this link" title="Remove">×</button></div>`;
  let body = "";
  if (job.state === "analyzing") body = `<div class="vi-status">Looking at this link…</div>`;
  else if (job.state === "error") body = `<div class="vi-status err">${esc(job.msg)}</div>`;
  else if (job.state === "blocked") body = `<div class="vi-status err">${esc(job.msg)}</div>${job.playable ? `<div class="vi-help">This file plays in a browser but the host doesn’t allow saving it from a web page.</div>` : ""}<div class="vi-row"><a class="btn" href="${esc(job.url)}" target="_blank" rel="noopener noreferrer">Open the link in a new tab</a></div>`;
  else if (job.state === "unsupported") { const p = job.platform; body = `<div class="vi-help"><b>${esc(p.name)} links can’t be downloaded here.</b> This site runs entirely in your browser, and ${esc(p.name === "This site" ? "this site doesn’t" : "these platforms don’t")} offer a file a browser can fetch. Downloading would need a server to pull the video, and their terms don’t allow downloading without the owner’s permission.<ul>${p.own ? `<li>${esc(p.own)}</li>` : ""}${p.other ? `<li>${esc(p.other)}</li>` : ""}<li>Ask the creator to share the file.</li><li>Got a direct link to a media file (.mp4, .mp3) or a stream (.m3u8)? Paste that instead.</li></ul></div>`; }
  else {
    const opts = i.options.map((o, k) => `<button type="button" class="opt ${o.type === "audio" ? "audio" : ""}" role="radio" aria-checked="${k === job.choice}" data-k="${k}" ${job.state === "downloading" ? "disabled" : ""}>${esc(o.label)}${o.best && i.options.length > 1 && o.type === "video" ? " · Best" : ""}<small>${esc(o.sub)}</small></button>`).join("");
    body = `<div class="vi-opts" role="radiogroup" aria-label="Choose quality">${opts}</div>`;
    if (job.state === "downloading") body += `<div class="bar-wrap"><div class="bar-fill" style="width:${Math.round(job.progress * 100)}%"></div></div><div class="vi-status">${job.msg ? esc(job.msg) : Math.round(job.progress * 100) + "%"}</div>`;
    else if (job.state === "done") body += `<div class="vi-status ok">Saved: ${esc(job.result.name)} (${fmtSize(job.result.bytes)})</div><div class="vi-row"><button class="btn" data-a="dl">Download again</button></div>`;
    else body += `${job.msg ? `<div class="vi-status err">${esc(job.msg)}</div>` : ""}<div class="vi-row"><button class="btn btn-primary" data-a="dl">Download ${i.options[job.choice].type === "audio" ? "audio" : "video"}</button></div>`;
  }
  li.innerHTML = head + body;
}
listEl.addEventListener("click", e => {
  const li = e.target.closest(".vi"); if (!li) return; const job = jobs.find(j => "job-" + j.id === li.id); if (!job) return;
  if (e.target.closest(".vi-x")) { jobs.splice(jobs.indexOf(job), 1); li.remove(); syncTop(); return; }
  const opt = e.target.closest(".opt"); if (opt && job.state !== "downloading") { job.choice = +opt.dataset.k; job.msg = ""; if (job.state === "done") job.state = "ready"; render(job); return; }
  if (e.target.closest('[data-a="dl"]')) queue(job);
});
const readyJobs = () => jobs.filter(j => (j.state === "ready"));
function syncTop() {
  $("#vd-all").hidden = jobs.length < 2 || !readyJobs().length; $("#vd-clear").hidden = !jobs.length;
  const n = jobs.length, ok = jobs.filter(j => j.state === "ready" || j.state === "done").length; $("#vd-count").textContent = n ? `${n} link${n > 1 ? "s" : ""}${ok ? ` · ${ok} ready` : ""}` : "";
}
$("#vd-go").addEventListener("click", () => { addLinks($("#vd-input").value); $("#vd-input").value = ""; });
$("#vd-input").addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $("#vd-go").click(); } });
$("#vd-input").addEventListener("paste", () => setTimeout(() => { const v = $("#vd-input").value.trim(); if (v && !/\n/.test(v) && /^https?:\/\/\S+$/.test(v)) $("#vd-go").click(); }, 30));
$("#vd-all").addEventListener("click", () => { const r = readyJobs(); r.forEach(queue); toast(`Downloading ${r.length} items one after another…`); });
$("#vd-clear").addEventListener("click", () => { jobs.length = 0; listEl.innerHTML = ""; syncTop(); });
window.__vd = { jobs, parseMedia, makeTsAudio };
