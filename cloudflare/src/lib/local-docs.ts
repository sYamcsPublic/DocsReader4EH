/**
 * アプリ内ドキュメント（Googleログインなしで読めるテキスト）の保存と
 * 表示対象（クラウド／アプリ内）の状態管理。
 *
 * 本文は保存層（storage.ts）の三層保存に載せる:
 * - 索引: g_local_docs_index_v1（[{id, name, createdAt, updatedAt, chars}]）
 * - 本文: g_local_doc_<id>（SDK側は50,000文字ごとに分割保存）
 * ドキュメントIDは local-<uuid> で、DriveのファイルIDと衝突しない。
 * 既読位置 g_reading_positions はIDキー方式なのでそのまま流用できる。
 */
import {
  storageGet,
  storageSet,
  storageRemove,
  storageSetAndFlush,
  storageRemoveAndFlush,
  type StorageWriteResult,
} from './storage';

export type DocSource = 'cloud' | 'local';

export interface LocalDocMeta {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  chars: number;
}

export const LOCAL_DOC_MAX_CHARS = 200000;
export const LOCAL_DOCS_MAX_TOTAL_CHARS = 1000000;
export const LOCAL_DOCS_MAX_COUNT = 30;

const INDEX_KEY = 'g_local_docs_index_v1';
const BODY_PREFIX = 'g_local_doc_';

export function isLocalDocId(id: string): boolean {
  return id.startsWith('local-');
}

export function docSourceOfFileId(id: string): DocSource {
  return isLocalDocId(id) ? 'local' : 'cloud';
}

// --- 表示対象と最終ファイル（スマホ／グラス連動の要） ---

export function getDocSource(): DocSource {
  return storageGet('g_doc_source') === 'local' ? 'local' : 'cloud';
}

export function setDocSource(source: DocSource): void {
  storageSet('g_doc_source', source);
}

/** 表示対象ごとの最終ファイルID。旧キーしかない場合は出所が合えば流用する。 */
export function getLastFileId(source: DocSource): string | null {
  const specific = storageGet(source === 'local' ? 'g_last_file_id_local' : 'g_last_file_id_cloud');
  if (specific) return specific;
  const legacy = storageGet('g_last_file_id');
  return legacy && docSourceOfFileId(legacy) === source ? legacy : null;
}

/** 最終ファイルを対象別キーと旧キー（互換）の両方へ記録する。 */
export function recordLastFile(fileId: string): void {
  const source = docSourceOfFileId(fileId);
  storageSet(source === 'local' ? 'g_last_file_id_local' : 'g_last_file_id_cloud', fileId);
  storageSet('g_last_file_id', fileId);
}

// --- 索引・本文 ---

function readIndex(): LocalDocMeta[] {
  try {
    const raw = storageGet(INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((e): e is LocalDocMeta =>
      e && typeof e.id === 'string' && isLocalDocId(e.id)
      && typeof e.name === 'string'
      && typeof e.createdAt === 'number'
      && typeof e.updatedAt === 'number'
      && typeof e.chars === 'number');
  } catch (e) {
    console.warn('[local-docs] index parse failed', e);
    return [];
  }
}

/** 一覧表示用。最近順設定なら更新日時降順、そうでなければ名前順。 */
export function listLocalDocs(sortByRecent: boolean): LocalDocMeta[] {
  const docs = readIndex();
  if (sortByRecent) docs.sort((a, b) => b.updatedAt - a.updatedAt);
  else docs.sort((a, b) => a.name.localeCompare(b.name));
  return docs;
}

export function localDocsCount(): number {
  return readIndex().length;
}

export function getLocalDocContent(id: string): string | null {
  if (!isLocalDocId(id)) return null;
  return storageGet(BODY_PREFIX + id);
}

/** 索引に存在するか（グラス閲覧中に削除された文書の再記録ガード用）。 */
export function localDocExists(id: string): boolean {
  return isLocalDocId(id) && readIndex().some(e => e.id === id);
}

function newLocalDocId(): string {
  const uuid = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `local-${uuid}`;
}

export interface AddLocalDocResult {
  meta: LocalDocMeta;
  /** 片方の保存層にしか残らなかった場合の注意文（なければ null） */
  warning: string | null;
}

function saveWarning(result: StorageWriteResult): string | null {
  if (result.browser && result.sdk !== false) return null;
  if (!result.browser && result.sdk) {
    return 'Saved to Even app storage only (browser storage was full). / Evenアプリ側の保存にのみ残りました（ブラウザ保存の容量不足）。';
  }
  if (result.browser && result.sdk === false) {
    return 'Saved to browser storage only (Even app storage failed). It may disappear when the Even app updates. / ブラウザ保存にのみ残りました（Evenアプリ側の保存に失敗）。Evenアプリのアップデートで消える可能性があります。';
  }
  return null;
}

/**
 * テキストをアプリ内ドキュメントとして保存する。
 * 上限超過・保存失敗時は例外を投げ、索引は更新しない（既存を守る）。
 */
export async function addLocalDoc(name: string, text: string): Promise<AddLocalDocResult> {
  const index = readIndex();
  if (index.length >= LOCAL_DOCS_MAX_COUNT) {
    throw new Error(`Too many local documents (max ${LOCAL_DOCS_MAX_COUNT}). Delete one first. / アプリ内ドキュメントが上限（${LOCAL_DOCS_MAX_COUNT}件）に達しています。先に1件削除してください。`);
  }
  if (text.length > LOCAL_DOC_MAX_CHARS) {
    throw new Error(`Document is too large (${text.length} chars, max ${LOCAL_DOC_MAX_CHARS}). / ドキュメントが大きすぎます（${text.length}文字、上限${LOCAL_DOC_MAX_CHARS}文字）。`);
  }
  const totalChars = index.reduce((sum, e) => sum + e.chars, 0);
  if (totalChars + text.length > LOCAL_DOCS_MAX_TOTAL_CHARS) {
    throw new Error(`Local documents total would exceed ${LOCAL_DOCS_MAX_TOTAL_CHARS} chars. Delete one first. / アプリ内ドキュメントの合計が上限（${LOCAL_DOCS_MAX_TOTAL_CHARS}文字）を超えます。先に1件削除してください。`);
  }

  const now = Date.now();
  const meta: LocalDocMeta = {
    id: newLocalDocId(),
    name: name.trim() || 'Untitled',
    createdAt: now,
    updatedAt: now,
    chars: text.length,
  };

  // 本文を先に保存し、残ったことを確認してから索引へ追加する
  const bodyResult = await storageSetAndFlush(BODY_PREFIX + meta.id, text);
  if (!bodyResult.browser && !bodyResult.sdk) {
    await storageRemoveAndFlush(BODY_PREFIX + meta.id);
    throw new Error('Failed to save the document (storage full?). / ドキュメントを保存できませんでした（保存容量不足の可能性があります）。');
  }

  const indexResult = await storageSetAndFlush(INDEX_KEY, JSON.stringify([...index, meta]));
  if (!indexResult.browser && !indexResult.sdk) {
    await storageRemoveAndFlush(BODY_PREFIX + meta.id);
    throw new Error('Failed to save the document index (storage full?). / ドキュメント一覧を保存できませんでした（保存容量不足の可能性があります）。');
  }

  return { meta, warning: saveWarning(bodyResult) ?? saveWarning(indexResult) };
}

/**
 * アプリ内ドキュメントの名前・本文を更新する。
 * - 名前だけの変更では本文を書き直さない（updatedAt は進める）。
 * - 本文変更時は本文→索引の順に保存し、両層失敗時は旧本文へ巻き戻す。
 * - 既読位置は文字位置換算で保持する（新割合 = 旧割合 × 旧chars ÷ 新chars）。
 * - 空名前・空本文・上限超過・存在しないIDは例外（削除済みを復活させない）。
 */
export async function updateLocalDoc(
  id: string, name: string, text: string,
): Promise<AddLocalDocResult> {
  const index = readIndex();
  const current = index.find(e => e.id === id);
  if (!current) {
    throw new Error('Local document not found. It may have been deleted. / アプリ内ドキュメントが見つかりません。削除された可能性があります。');
  }
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error('Document name is empty. / ドキュメント名が空です。');
  }
  const normalizedText = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (normalizedText.includes('\0')) {
    throw new Error('The text contains NUL characters and cannot be saved. / NUL文字を含むため保存できません。');
  }
  if (normalizedText.trim().length === 0) {
    throw new Error('Document text is empty. Delete the document if you want to remove it. / 本文が空です。消したい場合は削除を使ってください。');
  }
  if (normalizedText.length > LOCAL_DOC_MAX_CHARS) {
    throw new Error(`Document is too large (${normalizedText.length} chars, max ${LOCAL_DOC_MAX_CHARS}). / ドキュメントが大きすぎます（${normalizedText.length}文字、上限${LOCAL_DOC_MAX_CHARS}文字）。`);
  }
  const totalChars = index.reduce((sum, e) => sum + e.chars, 0);
  if (totalChars - current.chars + normalizedText.length > LOCAL_DOCS_MAX_TOTAL_CHARS) {
    throw new Error(`Local documents total would exceed ${LOCAL_DOCS_MAX_TOTAL_CHARS} chars. Delete one first. / アプリ内ドキュメントの合計が上限（${LOCAL_DOCS_MAX_TOTAL_CHARS}文字）を超えます。先に1件削除してください。`);
  }

  const oldText = getLocalDocContent(id);
  const bodyChanged = oldText !== normalizedText;
  const nameChanged = current.name !== trimmedName;
  const meta: LocalDocMeta = {
    ...current,
    name: trimmedName,
    updatedAt: (nameChanged || bodyChanged) ? Date.now() : current.updatedAt,
    chars: normalizedText.length,
  };
  const nextIndex = index.map(e => (e.id === id ? meta : e));

  let warning: string | null = null;
  if (bodyChanged) {
    const bodyResult = await storageSetAndFlush(BODY_PREFIX + id, normalizedText);
    if (!bodyResult.browser && !bodyResult.sdk) {
      // メモリ上の新本文を旧本文へ巻き戻す（旧本文がなければ削除）
      if (oldText !== null) await storageSetAndFlush(BODY_PREFIX + id, oldText);
      else await storageRemoveAndFlush(BODY_PREFIX + id);
      throw new Error('Failed to save the document (storage full?). Your edits are kept on screen. / ドキュメントを保存できませんでした（保存容量不足の可能性があります）。編集内容は画面に残しています。');
    }
    warning = saveWarning(bodyResult);
  }

  const indexResult = await storageSetAndFlush(INDEX_KEY, JSON.stringify(nextIndex));
  if (!indexResult.browser && !indexResult.sdk) {
    if (bodyChanged) {
      if (oldText !== null) await storageSetAndFlush(BODY_PREFIX + id, oldText);
      else await storageRemoveAndFlush(BODY_PREFIX + id);
    }
    throw new Error('Failed to save the document index (storage full?). Your edits are kept on screen. / ドキュメント一覧を保存できませんでした（保存容量不足の可能性があります）。編集内容は画面に残しています。');
  }
  warning = warning ?? saveWarning(indexResult);

  // 既読位置を文字位置換算で保持する（chars不変なら何もしない）
  if (bodyChanged && current.chars > 0 && normalizedText.length > 0 && current.chars !== normalizedText.length) {
    try {
      const positions = JSON.parse(storageGet('g_reading_positions') || '{}');
      const oldRatio = positions[id];
      if (typeof oldRatio === 'number' && oldRatio > 0 && oldRatio <= 1.1) {
        positions[id] = Math.min(1, Math.max(0, oldRatio * current.chars / normalizedText.length));
        storageSet('g_reading_positions', JSON.stringify(positions));
      }
    } catch {
      // 既読位置が読めない場合はそのままにする
    }
  }

  return { meta, warning };
}

/** 削除: 索引から除去し、本文・既読位置・最終ファイル参照も消す。 */
export async function deleteLocalDoc(id: string): Promise<void> {
  const index = readIndex().filter(e => e.id !== id);
  const indexResult = await storageSetAndFlush(INDEX_KEY, JSON.stringify(index));
  if (!indexResult.browser && !indexResult.sdk) {
    throw new Error('Failed to save the document index (storage full?). / ドキュメント一覧を保存できませんでした（保存容量不足の可能性があります）。');
  }
  await storageRemoveAndFlush(BODY_PREFIX + id);

  try {
    const positions = JSON.parse(storageGet('g_reading_positions') || '{}');
    if (id in positions) {
      delete positions[id];
      storageSet('g_reading_positions', JSON.stringify(positions));
    }
  } catch {
    // 既読位置が読めない場合はそのままにする
  }
  if (storageGet('g_last_file_id_local') === id) storageRemove('g_last_file_id_local');
  if (storageGet('g_last_file_id') === id) storageRemove('g_last_file_id');
}

// --- アップロード用デコード ---

export interface DecodedTextFile {
  name: string;
  text: string;
}

/**
 * テキストファイルを読む。文字コードは BOM → UTF-8厳密 → Shift_JIS の順で判定し、
 * 改行をLFへ正規化する。空・バイナリらしい内容は例外にする。
 */
export async function decodeTextFile(file: File): Promise<DecodedTextFile> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let text: string | null = null;

  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    text = new TextDecoder('utf-8').decode(buffer);
  } else if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    text = new TextDecoder('utf-16le').decode(buffer);
  } else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    text = new TextDecoder('utf-16be').decode(buffer);
  } else {
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      try {
        text = new TextDecoder('shift_jis', { fatal: true }).decode(buffer);
      } catch {
        text = null;
      }
    }
  }

  if (text === null) {
    throw new Error('Could not decode the file as text (UTF-8 / Shift_JIS). / テキストとして読み取れませんでした（UTF-8 / Shift_JIS）。');
  }
  // BOM除去と改行正規化
  text = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (text.includes('\0')) {
    throw new Error('The file looks like binary data, not text. / バイナリデータのようで、テキストではありません。');
  }
  if (text.trim().length === 0) {
    throw new Error('The file is empty. / ファイルが空です。');
  }

  const name = file.name.replace(/\.(txt|md|markdown)$/i, '') || file.name;
  return { name, text };
}
