/**
 * 保存層: メモリキャッシュ + ブラウザlocalStorage + Even Hub SDK保存の三層。
 *
 * Evenアプリ内WebViewのブラウザlocalStorageは、アプリの再起動や
 * アップデートで消えることがあるため、永続化にはSDKの
 * setLocalStorage / getLocalStorage（Evenアプリ側の保存）が推奨されている。
 * ただしSDK保存は非同期で、単体PWA・PCブラウザにはbridge自体がない。
 * そのため読み取りは同期でメモリから返し、書き込みはメモリと
 * ブラウザへ即時、SDKへは直列化・間引きして非同期に書く。
 *
 * 起動時にbridgeがあれば対象キーを照合する（毎起動）:
 * - SDKが空でブラウザに値がある -> ブラウザ値をSDKへ移行（読み戻し検証つき）
 * - SDKに値がありブラウザが空 -> SDK値で復元
 * - 両方に異なる値がある -> 更新時刻（メタ情報）の新しい方を採用。
 *   メタ情報がない旧データ同士ではSDK側を優先する。
 * 旧ブラウザ値は消さず二重書き込みを続ける（旧版への切り戻しや
 * SDK保存失敗時の復元元になるため）。
 *
 * 本文キャッシュ g_content_cache は最大5文書の全文で容量が大きいため、
 * SDK側では50,000文字ごとに分割保存し、索引（マニフェスト）を
 * g_content_cache キー自体へ書く。保存に失敗してもブラウザ側
 * キャッシュで動作を継続し、失敗はコンソールへ出す。
 *
 * アプリ内ドキュメント本文（g_local_doc_<id>）も同じ分割保存を使い、
 * 索引 g_local_docs_index_v1 と表示対象 g_doc_source も移行対象にする。
 * 起動時照合は固定キーの後に索引・メタ情報から本文キーを集めて行う。
 *
 * ウィジェット用キー（g_widget_*）は対象外で、従来どおり
 * widget-text.ts が直接SDKへ保存する。
 */

export interface StorageBridge {
  setLocalStorage(key: string, value: string): Promise<boolean>;
  getLocalStorage(key: string): Promise<string>;
}

/** SDK保存へ移行するキー（既存の g_ 接頭辞のまま） */
export const MIGRATED_KEYS = [
  // 認証・GCP情報
  'g_client_id',
  'g_client_secret',
  'g_folder_id',
  'g_refresh_token',
  'g_pkce_verifier',
  // 既読位置・最終状態
  'g_reading_positions',
  'g_last_file_id',
  'g_last_file_id_cloud',
  'g_last_file_id_local',
  'g_last_page_type',
  // アプリ内ドキュメント（本文は動的キー、SDK側は分割保存）
  'g_doc_source',
  'g_local_docs_index_v1',
  'g_last_updated',
  // 設定
  'g_scroll_speed',
  'g_color_theme',
  'g_auto_allowed',
  'g_auto_enabled',
  'g_cache_enabled',
  'g_resume_reading',
  'g_sort_by_recent',
  'g_verbatim_mode',
  'g_glass_view_mode',
  // 本文キャッシュ（SDK側は分割保存）
  'g_content_cache',
] as const;

const MIGRATED_SET = new Set<string>(MIGRATED_KEYS);
const META_KEY = 'g_storage_meta_v1';
const MARKER_KEY = 'g_storage_migrated_v1';
const CACHE_KEY = 'g_content_cache';
const LOCAL_DOCS_INDEX_KEY = 'g_local_docs_index_v1';
const LOCAL_DOC_BODY_PREFIX = 'g_local_doc_';
const CHUNK_CHARS = 50000;

/** アプリ内ドキュメント本文キーか（分割キー自体は含めない） */
export function isLocalDocBodyKey(key: string): boolean {
  return key.startsWith(LOCAL_DOC_BODY_PREFIX)
    && !key.startsWith('g_local_docs_')
    && !/_part_\d+$/.test(key);
}

function isMigratedKey(key: string): boolean {
  return MIGRATED_SET.has(key) || isLocalDocBodyKey(key);
}

/** SDK側で分割保存する大きな値キーか */
function isChunkedKey(key: string): boolean {
  return key === CACHE_KEY || isLocalDocBodyKey(key);
}

function chunkPrefix(key: string): string {
  return key === CACHE_KEY ? 'g_content_cache_part_' : `${key}_part_`;
}
const SDK_WRITE_DELAY_MS = 500;

type Meta = Record<string, number>;

const memory = new Map<string, string | null>();
let browserMeta: Meta = loadBrowserMeta();
let sdkMeta: Meta = {};
let bridge: StorageBridge | null = null;
let sdkReady = false;
let initPromise: Promise<void> | null = null;
const lastSdkChunks = new Map<string, number>();
const lastSdkWriteResults = new Map<string, boolean>();

const pendingSdkWrites = new Set<string>();
let writeTimer: ReturnType<typeof setTimeout> | null = null;
let processing: Promise<void> | null = null;

// --- ブラウザlocalStorage（失敗してもアプリを止めない） ---

function browserGet(key: string): string | null {
  try {
    const v = localStorage.getItem(key);
    return v === '' ? null : v;
  } catch (e) {
    console.warn(`[storage] browser read failed: key=${key}`, e);
    return null;
  }
}

function browserSet(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch (e) {
    // 容量超過など。メモリとSDK側の値で動作を継続する。
    console.warn(`[storage] browser write failed: key=${key} size=${value?.length ?? 0}`, e);
    return false;
  }
}

function loadBrowserMeta(): Meta {
  try {
    const raw = localStorage.getItem(META_KEY);
    return raw ? (JSON.parse(raw) as Meta) : {};
  } catch {
    return {};
  }
}

function saveBrowserMeta(): void {
  browserSet(META_KEY, JSON.stringify(browserMeta));
}

function ensureLoaded(key: string): string | null {
  if (!memory.has(key)) memory.set(key, browserGet(key));
  return memory.get(key) ?? null;
}

// --- 同期API（既存コードはこちらを使う） ---

export function storageGet(key: string): string | null {
  if (!isMigratedKey(key)) return browserGet(key);
  return ensureLoaded(key);
}

/** ブラウザ側へ書けたかどうかを返す。SDK側の成否は storageSetAndFlush で確認する。 */
export function storageSet(key: string, value: string): boolean {
  if (!isMigratedKey(key)) {
    return browserSet(key, value === '' ? null : value);
  }
  if (value === '') {
    return storageRemove(key);
  }
  if (ensureLoaded(key) === value) {
    // 前回SDK保存に失敗していたら再送を試みる
    if (bridge && sdkReady && lastSdkWriteResults.get(key) === false) enqueueSdkWrite(key);
    return browserGet(key) === value;
  }
  memory.set(key, value);
  const browserOk = browserSet(key, value);
  browserMeta[key] = Date.now();
  saveBrowserMeta();
  enqueueSdkWrite(key);
  return browserOk;
}

export function storageRemove(key: string): boolean {
  if (!isMigratedKey(key)) {
    return browserSet(key, null);
  }
  const hadValue = ensureLoaded(key) !== null;
  memory.set(key, null);
  const browserOk = browserSet(key, null);
  // 削除も更新として記録する（SDK側に残った旧値の復活防止）。
  // 値が元々なく、削除記録も既にある場合は何もしない。
  if (!hadValue && browserMeta[key] !== undefined && sdkReady) return browserOk;
  browserMeta[key] = Date.now();
  saveBrowserMeta();
  enqueueSdkWrite(key);
  return browserOk;
}

export interface StorageWriteResult {
  /** ブラウザlocalStorageへ書けたか */
  browser: boolean;
  /** SDK保存へ書けたか。bridgeがない場合は null */
  sdk: boolean | null;
}

/**
 * 保存してSDK書き込み完了まで待つ。アップロード等、保存できたかを
 * UIで伝える必要がある場合に使う。どちらか一方でも残れば復元できる。
 */
export async function storageSetAndFlush(key: string, value: string): Promise<StorageWriteResult> {
  const browser = storageSet(key, value);
  await flushStorage();
  return { browser, sdk: bridge ? (lastSdkWriteResults.get(key) ?? false) : null };
}

export async function storageRemoveAndFlush(key: string): Promise<StorageWriteResult> {
  const browser = storageRemove(key);
  await flushStorage();
  return { browser, sdk: bridge ? (lastSdkWriteResults.get(key) ?? false) : null };
}

// --- SDK書き込みキュー（直列化＋間引き） ---

function enqueueSdkWrite(key: string): void {
  pendingSdkWrites.add(key);
  if (!bridge || !sdkReady) return;
  if (writeTimer !== null || processing) return;
  // 既読位置の毎秒書き込みを間引く。タイマーは張り直さないので、
  // 連続書き込み中でも一定間隔で最新値がSDKへ届く。
  writeTimer = setTimeout(() => {
    writeTimer = null;
    void processSdkWrites();
  }, SDK_WRITE_DELAY_MS);
}

async function processSdkWrites(): Promise<void> {
  if (processing) return processing;
  if (!bridge || !sdkReady) return;
  processing = (async () => {
    while (pendingSdkWrites.size > 0) {
      const keys = [...pendingSdkWrites];
      pendingSdkWrites.clear();
      for (const key of keys) {
        const value = memory.get(key) ?? null;
        const ok = await writeSdkValue(key, value);
        lastSdkWriteResults.set(key, ok);
        if (ok) {
          // 成功したキーだけSDK側メタ情報を進める。失敗したキーの
          // 更新時刻を進めると、次回照合で古いSDK値に巻き戻る恐れがある。
          if (browserMeta[key] !== undefined) sdkMeta[key] = browserMeta[key];
        } else {
          console.warn(
            `[storage] SDK save failed: key=${key} size=${value?.length ?? 0}. ` +
            'Browser copy is kept and will be retried on next startup.',
          );
        }
      }
      await writeSdkMetaAndMarker();
    }
  })();
  try {
    await processing;
  } finally {
    processing = null;
    if (pendingSdkWrites.size > 0 && bridge && sdkReady && writeTimer === null) {
      writeTimer = setTimeout(() => {
        writeTimer = null;
        void processSdkWrites();
      }, SDK_WRITE_DELAY_MS);
    }
  }
}

/** 未送信のSDK書き込みを今すぐ送る（画面遷移・リロード前など） */
export async function flushStorage(): Promise<void> {
  if (initPromise) {
    try { await initPromise; } catch { /* init側でログ済み */ }
  }
  if (writeTimer !== null) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  await processSdkWrites();
}

// --- SDK値の読み書き（本文キャッシュは分割） ---

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

interface CacheManifest {
  v: 1;
  chunks: number;
  length: number;
  hash: string;
}

async function sdkSet(key: string, value: string): Promise<boolean> {
  if (!bridge) return false;
  try {
    return await bridge.setLocalStorage(key, value);
  } catch (e) {
    console.warn(`[storage] SDK setLocalStorage threw: key=${key} size=${value.length}`, e);
    return false;
  }
}

async function sdkGet(key: string): Promise<string | null> {
  if (!bridge) return null;
  try {
    const v = await bridge.getLocalStorage(key);
    return v === '' ? null : v;
  } catch (e) {
    console.warn(`[storage] SDK getLocalStorage threw: key=${key}`, e);
    return null;
  }
}

async function writeSdkValue(key: string, value: string | null): Promise<boolean> {
  if (!isChunkedKey(key)) return sdkSet(key, value ?? '');

  const prefix = chunkPrefix(key);
  if (value === null) {
    // 分割数が分からない場合（照合前の削除等）はマニフェストから知る
    let chunks = lastSdkChunks.get(key);
    if (chunks === undefined) {
      const manifest = parseChunkManifest(await sdkGet(key));
      chunks = manifest?.chunks ?? 0;
    }
    let ok = await sdkSet(key, '');
    for (let i = 0; i < chunks; i++) {
      ok = (await sdkSet(prefix + i, '')) && ok;
    }
    lastSdkChunks.set(key, 0);
    return ok;
  }

  const chunks: string[] = [];
  for (let i = 0; i < value.length; i += CHUNK_CHARS) {
    chunks.push(value.slice(i, i + CHUNK_CHARS));
  }

  // 分割データを先に書き、索引を最後に書く。途中で失敗したら
  // 索引の長さ・ハッシュと合わなくなり、読み取り側で弾かれる。
  for (let i = 0; i < chunks.length; i++) {
    if (!(await sdkSet(prefix + i, chunks[i]))) return false;
  }
  const manifest: CacheManifest = {
    v: 1,
    chunks: chunks.length,
    length: value.length,
    hash: fnv1a(value),
  };
  if (!(await sdkSet(key, JSON.stringify(manifest)))) return false;

  // 前回より分割数が減った分の残りを消す
  const previousChunks = lastSdkChunks.get(key) ?? 0;
  for (let i = chunks.length; i < previousChunks; i++) {
    await sdkSet(prefix + i, '');
  }
  lastSdkChunks.set(key, chunks.length);
  return true;
}

function parseChunkManifest(raw: string | null): CacheManifest | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && parsed.v === 1
      && Number.isInteger(parsed.chunks) && parsed.chunks >= 0
      && Number.isInteger(parsed.length) && parsed.length >= 0
      && typeof parsed.hash === 'string') {
      return parsed as CacheManifest;
    }
  } catch {
    // 索引でない
  }
  return null;
}

async function readSdkValue(key: string): Promise<string | null> {
  const raw = await sdkGet(key);
  if (raw === null || !isChunkedKey(key)) return raw;

  const manifest = parseChunkManifest(raw);
  // 索引でない場合は、分割前の形式（値そのもの）として扱う
  if (!manifest) return raw;

  lastSdkChunks.set(key, manifest.chunks);
  const prefix = chunkPrefix(key);
  let joined = '';
  for (let i = 0; i < manifest.chunks; i++) {
    const part = await sdkGet(prefix + i);
    if (part === null) {
      console.warn(`[storage] SDK chunk missing: key=${key} index=${i}/${manifest.chunks}`);
      return null;
    }
    joined += part;
  }
  if (joined.length !== manifest.length || fnv1a(joined) !== manifest.hash) {
    console.warn(`[storage] SDK chunk manifest mismatch: key=${key}. Falling back to browser copy.`);
    return null;
  }
  return joined;
}

async function writeSdkMetaAndMarker(): Promise<void> {
  await sdkSet(META_KEY, JSON.stringify(sdkMeta));
  await sdkSet(MARKER_KEY, '1');
  browserSet(MARKER_KEY, '1');
}

// --- 起動時の引き継ぎ（毎起動照合で自己回復） ---

/**
 * bridgeがあればSDK保存と照合して移行・復元する。
 * bridgeなし（単体PWA・PCブラウザ）では何もせず、ブラウザ保存のみで動く。
 * 後からbridgeが見つかった場合は、その時点で改めて呼んでよい。
 */
export function initStorage(b: StorageBridge | null): Promise<void> {
  if (!b) return Promise.resolve();
  if (initPromise) return initPromise;
  bridge = b;
  initPromise = reconcile().catch((e) => {
    console.warn('[storage] SDK storage reconcile failed. Continuing with browser storage.', e);
  });
  return initPromise;
}

async function reconcile(): Promise<void> {
  for (const key of MIGRATED_KEYS) ensureLoaded(key);
  const startMeta: Meta = { ...browserMeta };

  const sdkMetaRaw = await sdkGet(META_KEY);
  if (sdkMetaRaw) {
    try { sdkMeta = JSON.parse(sdkMetaRaw) as Meta; } catch { sdkMeta = {}; }
  }

  for (const key of MIGRATED_KEYS) {
    try {
      await reconcileKey(key, startMeta);
    } catch (e) {
      console.warn(`[storage] reconcile failed: key=${key}`, e);
    }
  }

  // アプリ内ドキュメント本文（動的キー）: 索引とメタ情報の両方から集める。
  // 索引がSDK側から復元された直後でも本文を照合できるよう二段構えにする。
  const bodyKeys = new Set<string>();
  try {
    const indexRaw = ensureLoaded(LOCAL_DOCS_INDEX_KEY);
    const index = indexRaw ? JSON.parse(indexRaw) : [];
    if (Array.isArray(index)) {
      for (const entry of index) {
        if (entry && typeof entry.id === 'string') bodyKeys.add(LOCAL_DOC_BODY_PREFIX + entry.id);
      }
    }
  } catch (e) {
    console.warn('[storage] local docs index parse failed during reconcile', e);
  }
  for (const key of [...Object.keys(browserMeta), ...Object.keys(sdkMeta)]) {
    if (isLocalDocBodyKey(key)) bodyKeys.add(key);
  }
  for (const key of bodyKeys) {
    try {
      await reconcileKey(key, startMeta);
    } catch (e) {
      console.warn(`[storage] reconcile failed: key=${key}`, e);
    }
  }

  await writeSdkMetaAndMarker();
  sdkReady = true;
  // 照合中に溜まった書き込みを送る
  if (pendingSdkWrites.size > 0) void processSdkWrites();
}

async function reconcileKey(key: string, startMeta: Meta): Promise<void> {
  const browserValue = ensureLoaded(key);
  const sdkValue = await readSdkValue(key);
  const bTs = browserMeta[key];
  const sTs = sdkMeta[key];

  // 照合中にこのキーが書き換えられていたら、その新しい値を優先する
  if (browserMeta[key] !== startMeta[key] && memory.get(key) !== browserValue) {
    enqueueSdkWrite(key);
    return;
  }

  if (sdkValue === null && browserValue === null) {
    const ts = Math.max(bTs ?? 0, sTs ?? 0);
    if (ts > 0) sdkMeta[key] = ts;
    return;
  }

  if (sdkValue !== null && browserValue === null) {
    if (bTs !== undefined && sTs !== undefined && bTs > sTs) {
      // ブラウザ側の削除の方が新しい: SDK側も消す
      enqueueSdkWrite(key);
    } else {
      restoreFromSdk(key, sdkValue, sTs);
    }
    return;
  }

  if (browserValue !== null && sdkValue === null) {
    if (sTs !== undefined && bTs !== undefined && sTs > bTs) {
      // SDK側の削除の方が新しい: ブラウザ側も消す
      memory.set(key, null);
      browserSet(key, null);
      browserMeta[key] = sTs;
      saveBrowserMeta();
    } else {
      await migrateToSdk(key, browserValue);
    }
    return;
  }

  // 両方に値がある
  if (browserValue === sdkValue) {
    const ts = Math.max(bTs ?? 0, sTs ?? 0);
    if (ts > 0) {
      browserMeta[key] = ts;
      sdkMeta[key] = ts;
      saveBrowserMeta();
    }
    return;
  }
  if (bTs !== undefined && sTs !== undefined && bTs > sTs) {
    await migrateToSdk(key, browserValue as string);
  } else {
    // メタ情報がない旧データ同士、またはSDK側が新しい場合はSDK優先
    restoreFromSdk(key, sdkValue as string, sTs);
  }
}

function restoreFromSdk(key: string, value: string, sTs: number | undefined): void {
  memory.set(key, value);
  browserSet(key, value);
  browserMeta[key] = sTs ?? Date.now();
  sdkMeta[key] = browserMeta[key];
  saveBrowserMeta();
  console.log(`[storage] restored from SDK storage: key=${key} size=${value.length}`);
}

async function migrateToSdk(key: string, value: string): Promise<void> {
  const ok = await writeSdkValue(key, value);
  if (!ok) {
    console.warn(
      `[storage] migration to SDK storage failed: key=${key} size=${value.length}. ` +
      'Browser copy is kept and will be retried on next startup.',
    );
    return;
  }
  const readBack = await readSdkValue(key);
  if (readBack !== value) {
    console.warn(`[storage] migration verify mismatch: key=${key} size=${value.length}`);
    return;
  }
  if (browserMeta[key] === undefined) {
    browserMeta[key] = Date.now();
    saveBrowserMeta();
  }
  sdkMeta[key] = browserMeta[key];
  console.log(`[storage] migrated to SDK storage: key=${key} size=${value.length}`);
}

// 画面を離れる前に未送信分を送る（ベストエフォート）
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushStorage();
  });
  window.addEventListener('pagehide', () => {
    void flushStorage();
  });
}
