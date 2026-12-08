import { isAndroidNative, MusakNative } from './nativeBridge';

const memoryArtworkCache = new Map<string, string | null>();
const inFlightRequests = new Map<string, Promise<string | null>>();

interface QueueTask {
  cacheKey: string;
  request: { uri?: string; audioFileName?: string; maxSize?: number };
  resolve: (value: string | null) => void;
}

const pendingQueue: QueueTask[] = [];
let activeWorkers = 0;
const MAX_CONCURRENT = 2;

function pumpQueue(): void {
  while (activeWorkers < MAX_CONCURRENT && pendingQueue.length > 0) {
    const task = pendingQueue.shift();
    if (!task) break;
    activeWorkers += 1;
    MusakNative.getDeviceAudioArtwork(task.request)
      .then((res) => {
        const url = res.artworkDataUrl || null;
        memoryArtworkCache.set(task.cacheKey, url);
        task.resolve(url);
      })
      .catch(() => {
        memoryArtworkCache.set(task.cacheKey, null);
        task.resolve(null);
      })
      .finally(() => {
        activeWorkers -= 1;
        inFlightRequests.delete(task.cacheKey);
        pumpQueue();
      });
  }
}

export function getCachedNativeArtwork(key: string): string | null | undefined {
  return memoryArtworkCache.get(key);
}

export function seedNativeArtworkCache(key: string, dataUrl: string | null): void {
  memoryArtworkCache.set(key, dataUrl);
}

export function clearNativeArtworkCache(key: string): void {
  memoryArtworkCache.delete(key);
}

export function fetchNativeArtwork(
  opts: { uri?: string; audioFileName?: string; maxSize?: number },
  highPriority = false
): Promise<string | null> {
  if (!isAndroidNative()) {
    return Promise.resolve(null);
  }
  const cacheKey = opts.uri
    ? `uri:${opts.uri}`
    : opts.audioFileName
      ? `file:${opts.audioFileName}`
      : '';
  if (!cacheKey) {
    return Promise.resolve(null);
  }

  if (memoryArtworkCache.has(cacheKey)) {
    return Promise.resolve(memoryArtworkCache.get(cacheKey) ?? null);
  }
  const existing = inFlightRequests.get(cacheKey);
  if (existing) {
    return existing;
  }

  const promise = new Promise<string | null>((resolve) => {
    const task: QueueTask = {
      cacheKey,
      request: { ...opts, maxSize: opts.maxSize ?? 512 },
      resolve,
    };
    if (highPriority) {
      pendingQueue.unshift(task);
    } else {
      pendingQueue.push(task);
    }
    pumpQueue();
  });

  inFlightRequests.set(cacheKey, promise);
  return promise;
}
