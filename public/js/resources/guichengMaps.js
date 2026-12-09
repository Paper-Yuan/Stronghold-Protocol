import { resourceStep } from '/js/resources/async.js';
import { CACHE_NAME, RESOURCE_MIME, absoluteUrl, indexUrl } from '/js/resources/common.js';
import { RECEIPT_PATH } from '/js/resources/bundle.js';
import { t } from '../../../shared/i18n.js';

const manifestUrl = '/guicheng-preload-68af2eb6ead7/manifest.json';
const cacheName = 'stronghold-guicheng-maps-v1';
const versioned = /^https:\/\/cdn\.invalid\.invalid\/_v024\/(?:act3autochess-v3_1|talulah-oxi13|guicheng-(?:operators|enemies|portraits|cannon|native-fx|strategy-fx|numeric))-[a-f0-9]{12}\//;
const legacySpine = /^https:\/\/cdn\.invalid\.invalid\/assets\/spine\/(?:op|enemy)\//;
const receiptUrl = '/__sp-guicheng-ready__/' + new URL(manifestUrl,location.origin).pathname.split('/').at(-2);
const hashHeader = 'X-SP-Guicheng-SHA256';
const pending = new Map();
let manifestPromise;

async function manifest() {
  manifestPromise ??= fetch(manifestUrl, { cache: 'force-cache', signal: AbortSignal.timeout(30000) })
    .then(async response => {
      if (!response.ok) throw new Error('暂时无法读取规程素材清单');
      const { files } = await response.json();
      if (!Array.isArray(files) || !files.length || files.some(file => !(versioned.test(file.url) || legacySpine.test(file.url)) ||
        !/^[0-9a-f]{64}$/.test(file.sha256) || !Number.isSafeInteger(file.size) || file.size < 1 ||
        !['maps', 'priority', 'art'].includes(file.group))) {
        throw new Error('规程素材清单格式错误');
      }
      return files;
    }).catch(error => { manifestPromise = null; throw error; });
  return manifestPromise;
}

async function cacheFile(cache, file) {
  const current = pending.get(file.url);
  if (current) return current;
  const task = (async () => {
    const hit = await cache.match(file.url);
    if (hit?.headers.get(hashHeader) === file.sha256) return;
    const verify = async response => {
      if (!response?.ok || response.status !== 200) return null;
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength !== file.size) return null;
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
        b => b.toString(16).padStart(2, '0')).join('');
      return digest === file.sha256 ? bytes : null;
    };
    // Reuse verified copies from the older geometry preload.
    let response = hit;
    let bytes = await verify(response);
    if (!bytes) {
      response = await fetch(file.url, { mode: 'cors', credentials: 'omit',
        cache: hit ? 'reload' : 'default', priority: 'low', signal: AbortSignal.timeout(90000) });
      bytes = await verify(response);
    }
    if (!bytes) throw new Error('规程素材校验失败');
    const headers = new Headers(response.headers);
    headers.delete('Content-Encoding');
    headers.set('Content-Length', String(file.size));
    headers.set(hashHeader, file.sha256);
    await cache.put(file.url, new Response(bytes, { headers }));
  })().finally(() => pending.delete(file.url));
  pending.set(file.url, task);
  return task;
}

export async function fetchGuichengScene(url, init) {
  if (versioned.test(url) || legacySpine.test(url)) {
    try {
      const cached = await resourceStep(async () => {
        const hit = await (await caches.open(cacheName)).match(url);
        if (hit?.ok && hit.headers.get(hashHeader)) return hit;
        if (legacySpine.test(url)) {
          const general = await caches.open(CACHE_NAME);
          const shared = await general.match(absoluteUrl(new URL(url).pathname));
          if (shared?.ok && shared.headers.get('X-SP-Resource-Hash')) return shared;
        }
        return null;
      }, { timeoutMs: 2500, label: t('读取规程素材缓存') });
      if (cached) return cached;
    } catch {
      // The renderer can still use the CDN when Cache Storage is unavailable.
    }
    const response = await fetch(url, init);
    if (response?.ok && response.status === 200 && versioned.test(url)) {
      const clone = response.clone();
      void (async () => {
        try {
          const bytes = await clone.arrayBuffer();
          if (!bytes.byteLength) return;
          const sha = await hashBytes(bytes);
          const headers = new Headers(clone.headers);
          headers.delete('Content-Encoding');
          headers.set('Content-Length', String(bytes.byteLength));
          headers.set(hashHeader, sha);
          const cache = await caches.open(cacheName);
          await cache.put(url, new Response(bytes, { headers }));
        } catch {}
      })();
    }
    return response;
  }
  return fetch(url, { cache: 'no-cache', ...init });
}

export async function hasGuichengReceipt() {
  try {
    const cache = await caches.open(cacheName);
    const receipt = await resourceStep(() => cache.match(receiptUrl), { timeoutMs: 3000, label: t('检查规程缓存记录') });
    const summary = await receipt?.json().catch(() => null);
    return summary?.total ? summary : null;
  } catch { return null; }
}

export async function preloadGuichengProfile(profile, onProgress = () => {}) {
  const files = (await manifest()).filter(({ group }) => profile === 'art' ? group !== 'maps' : group === profile);
  if (!files.length) throw new Error('规程素材清单为空');
  const cache = await caches.open(cacheName);
  let next = 0;
  let done = 0;
  let failed = 0;
  let quotaExceeded = false;
  onProgress(done, files.length);
  const worker = async () => {
    while (!quotaExceeded && next < files.length) {
      const file = files[next++];
      try {
        await cacheFile(cache, file);
        done++;
        if (done % 10 === 0) onProgress(done, files.length);
      } catch (error) {
        if (error?.name === 'QuotaExceededError') quotaExceeded = true;
        failed++;
      }
    }
  };
  const concurrency = profile === 'priority' ? 2 : 4;
  await Promise.all(Array.from({ length: concurrency }, worker));
  onProgress(done, files.length);
  if (quotaExceeded) throw new Error('浏览器缓存空间不足，已下载的规程素材已保留');
  if (failed) throw new Error(`还有 ${failed} 个规程素材未缓存，请重试`);
}

export const preloadGuichengMaps = onProgress => preloadGuichengProfile('maps', onProgress);

async function hashBytes(bytes, algorithm = 'SHA-256') {
  const digest = await crypto.subtle.digest(algorithm, bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

const mime = {
  png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', ogg: 'audio/ogg',
  mp3: 'audio/mpeg', json: 'application/json', atlas: 'text/plain', obj: 'text/plain',
};

function validateParts(files, { format, parts }) {
  if (format !== 1 || !Array.isArray(parts) || !parts.length) throw new Error('规程分包清单格式错误');
  const seen = new Set();
  for (const part of parts) {
    if (!/^\d{3}\.bin$/.test(part.name) || !Number.isSafeInteger(part.size) || part.size < 1 ||
        part.size > 26 * 1024 * 1024 || !/^[0-9a-f]{64}$/.test(part.sha256) || !Array.isArray(part.items) ||
        !part.items.length) throw new Error('规程分包清单格式错误');
    let bytes = 0;
    for (const i of part.items) {
      if (!Number.isInteger(i) || !files[i] || seen.has(i)) throw new Error('规程分包清单格式错误');
      seen.add(i);
      bytes += files[i].size;
    }
    if (bytes > 24 * 1024 * 1024) throw new Error('规程分包过大');
  }
  if (seen.size !== files.length) throw new Error('规程分包清单不完整');
  return parts;
}

const bounded = (job, label) => resourceStep(job, { timeoutMs: 12000, label });

// Save each independently verified pack as soon as it arrives. Slow or failed packs do
// not block the remaining workers, and a retry probes the exact same per-file cache keys.
async function preloadPacks({ cache, files, parts, base, fetchPart, onProgress, general = false, fallback }) {
  const total = files.reduce((n, file) => n + file.size, 0);
  const marker = general ? 'X-SP-Resource-Hash' : hashHeader;
  const stamp = file => general ? file.hash : file.sha256;
  const key = file => general ? absoluteUrl(file.url) : file.url;
  const matches = async (file, bytes) => general ?
    (await hashBytes(bytes, 'SHA-1')).slice(0, 12) === file.hash : await hashBytes(bytes) === file.sha256;
  const save = (file, body) => bounded(() => cache.put(key(file), new Response(body, { headers: {
    'Content-Type': (general ? RESOURCE_MIME : mime)[file.url.split('.').at(-1).toLowerCase()] || 'application/octet-stream',
    'Content-Length': String(file.size), [marker]: stamp(file), ...(general ? { 'X-SP-Resource': '1', 'Accept-Ranges': 'bytes' } : {}),
  } })), t('保存资源缓存'));
  let count = 0, cached = 0, next = 0, storageFull = false;
  const moving = new Map(), failed = [], completed = new Set();
  const progress = () => onProgress({ count, totalFiles: files.length, cached, total,
    inFlight: [...moving.values()].reduce((n, bytes) => n + bytes, 0) });
  const finished = file => {
    if (completed.has(key(file))) return;
    completed.add(key(file)); count++; cached += file.size; progress();
  };
  const unpack = async part => {
    let offset = 0;
    const missing = [];
    // Large Cache.keys() results can hit Chromium's IPC limits. Probe bounded batches instead.
    for (let i = 0; i < part.items.length; i += 12) {
      const batch = part.items.slice(i, i + 12).map(index => files[index]);
      const hits = await Promise.all(batch.map(file => bounded(() => cache.match(key(file)), t('检查资源缓存'))));
      for (let j = 0; j < batch.length; j++) {
        const file = batch[j], hit = hits[j];
        if (hit?.headers.get(marker) === stamp(file) && hit.headers.get('Content-Length') === String(file.size)) finished(file);
        else if (hit && !general) {
          const old = await bounded(() => hit.arrayBuffer(), t('读取旧地图缓存'));
          if (old.byteLength === file.size && await matches(file, old)) { await save(file, old); finished(file); }
          else missing.push({ file, offset });
        } else missing.push({ file, offset });
        offset += file.size;
      }
    }
    if (!missing.length) return;
    const missingBytes = missing.reduce((n, { file }) => n + file.size, 0);
    if (fallback && (typeof DecompressionStream !== 'function' || (missing.length <= 4 && missingBytes < part.size / 2))) {
      for (const { file } of missing) { await fallback(cache, file); finished(file); }
      return;
    }
    let received = 0;
    const packed = await fetchPart(base + part.name, (bytes, rewind) => {
      received = rewind ? 0 : received + bytes;
      moving.set(part.name, Math.min(1, received / part.size) * missingBytes);
      progress();
    }, part.size);
    if (packed.size !== part.size || await hashBytes(await packed.arrayBuffer()) !== part.sha256) {
      throw new Error('分包校验失败');
    }
    const decoded = await new Response(packed.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if (decoded.byteLength !== offset) throw new Error('分包解压大小不符');
    let remaining = missingBytes;
    for (let i = 0; i < missing.length; i += 4) {
      const writes = await Promise.allSettled(missing.slice(i, i + 4).map(async ({ file, offset: start }) => {
        const body = new Uint8Array(decoded, start, file.size);
        if (!await matches(file, body)) throw new Error('素材校验失败');
        await save(file, body);
        remaining -= file.size;
        moving.set(part.name, remaining);
        finished(file);
      }));
      const error = writes.find(result => result.status === 'rejected');
      if (error) throw error.reason;
    }
  };
  progress();
  const queue = parts.map(part => ({ part, attempt: 0 }));
  // Required Guicheng keeps 2 streams on Title; optional General packs use 1 polite background stream.
  const concurrency = general ? 1 : 2;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (!storageFull && next < queue.length) {
      const { part, attempt } = queue[next++];
      try { await unpack(part); }
      catch (error) {
        storageFull ||= error.name === 'QuotaExceededError' || error.message?.includes('空间不足');
        const permanent = (error.name === 'AbortError' && !error.retryable) || /校验失败|大小不符|断点响应不符|HTTP (?:400|401|403|404|410)\b/.test(error.message);
        if (!storageFull && !permanent && (error.retryable || attempt < 2)) {
          await new Promise(resolve => setTimeout(resolve, Math.min(15000, 500 * 2 ** Math.min(attempt, 5))));
          queue.push({ part, attempt: attempt + 1 });
        } else failed.push({ name: part.name, error });
      } finally { moving.delete(part.name); progress(); }
    }
  }));
  if (storageFull) throw new DOMException('浏览器缓存空间不足', 'QuotaExceededError');
  if (failed.length) throw new Error(`${failed.length} 个分包未完成（${failed[0].name}：${failed[0].error.message}）`);
  if (count !== files.length) throw new Error('部分素材尚未缓存');
  return { count, totalFiles: files.length, cached, total, inFlight: 0 };
}

const getIndex = async base => {
  const r = await fetch(base + 'index.json', { cache: 'force-cache', signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`分包清单读取失败（HTTP ${r.status}）`);
  return r.json();
};

export async function preloadRequiredGuicheng({ fetchPart, onProgress }) {
  const run = async () => {
    const cache = await caches.open(cacheName);
    const receipt = await bounded(() => cache.match(receiptUrl), t('检查规程缓存记录'));
    if (receipt) {
      const summary = await receipt.json().catch(() => null);
      if (summary?.total) onProgress(summary);
      return;
    }
    const base = new URL('packs-v1/', manifestUrl).href;
    const [files, index] = await Promise.all([manifest(), getIndex(base)]);
    const parts = validateParts(files, index);
    const summary = await preloadPacks({ cache, files, parts, base, fetchPart, onProgress, fallback: cacheFile });
    await bounded(() => cache.put(receiptUrl, Response.json(summary)), t('保存规程缓存记录'));
  };
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request('sp-guicheng-required-preload', run) : run();
}

export async function preloadGeneralPacks(manifest, { fetchPart, onProgress }) {
  const base = '/bundle/' + manifest.version + '/online-v2/';
  const index = await getIndex(base);
  const files = manifest.files;
  if (index.manifestVersion !== manifest.version || index.files?.length !== files.length ||
      !files.every((f, i) => f.url === index.files[i]?.url && f.hash === index.files[i]?.hash && f.size === index.files[i]?.size)) {
    throw new Error('通用分包与当前资源清单不符');
  }
  const cache = await caches.open(CACHE_NAME);
  await preloadPacks({ cache, files, parts: validateParts(files, index), base, fetchPart, onProgress, general: true });
  const hashes = Object.fromEntries(files.map(f => [absoluteUrl(f.url), f.hash]));
  await bounded(() => cache.put(indexUrl(), Response.json({ version: 1, manifest: manifest.version, files: hashes })), t('保存通用缓存索引'));
  await bounded(() => cache.put(absoluteUrl(RECEIPT_PATH), Response.json({ format: 1, source: 'local-file',
    manifest: manifest.version, count: files.length, optionalCount: 0, importedAt: Date.now() })), t('保存通用缓存记录'));
}
