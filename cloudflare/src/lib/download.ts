/**
 * テキスト本文を .txt ファイルとして保存させるためのヘルパー。
 *
 * 保存方法は環境で分ける。
 * - PC / Android ブラウザ: Blob + <a download>（HomePilot と同じ方式）
 * - iPhone / iPad: Web Share API の共有シートから「ファイルに保存」
 *   （blob: ダウンロードは遷移してしまう事例があるため使わない）
 * - Even アプリ内ブラウザ等で blob ダウンロードが効かない環境:
 *   共有できなければ unsupported を返し、呼び出し側でコピーへ落とす
 *
 * 形式は .txt 固定・BOMなしUTF-8。
 */

export type SaveTextResult =
  | 'downloaded'
  | 'shared'
  | 'cancelled'
  /** 共有シートを開くためのユーザー操作が切れている。再タップで再試行する */
  | 'needs-confirm'
  /** この環境ではファイル保存ができない。コピー等の代替へ落とす */
  | 'unsupported'
  | 'failed';

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const MAX_BASE_LENGTH = 100;

/** 文書名からダウンロード用ファイル名（.txt）を作る。 */
export function downloadFileName(documentName: string): string {
  let base = (documentName ?? '').replace(/\.(txt|md|markdown)$/i, '');
  // パス区切りやWindowsで使えない記号、制御文字を _ へ置換する
  base = base.replace(/[\\/:*?\"<>|\u0000-\u001f\u007f]/g, '_');
  // 末尾の空白・ピリオドはWindowsで問題になるため除く
  base = base.replace(/[\s.]+$/, '').trim();
  if (WINDOWS_RESERVED.test(base)) base = `_${base}`;
  if (base.length > MAX_BASE_LENGTH) {
    base = Array.from(base).slice(0, MAX_BASE_LENGTH).join('').replace(/[\s.]+$/, '');
  }
  if (!base) base = 'document';
  return `${base}.txt`;
}

function isIOSLike(): boolean {
  const ua = navigator.userAgent ?? '';
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  // iPadOS は Macintosh を名乗るため、タッチ有無で見分ける
  return /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
}

function canShareFile(file: File): boolean {
  try {
    return typeof navigator.share === 'function'
      && typeof navigator.canShare === 'function'
      && navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

async function shareFile(file: File): Promise<SaveTextResult> {
  try {
    // title / text を付けると、iOS がファイル名自体を別テキストとして
    // 保存してしまうため、files のみで共有する。
    await navigator.share({ files: [file] });
    return 'shared';
  } catch (err: any) {
    if (err?.name === 'AbortError') return 'cancelled';
    // ユーザー操作直後でないと開けない。確認画面からの再タップで再試行する
    if (err?.name === 'NotAllowedError') return 'needs-confirm';
    return 'failed';
  }
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  // blob: URL にはファイル名が無いため明示する（HomePilot と同じ方式）
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface SaveTextOptions {
  /**
   * blob ダウンロードを許可するか。
   * Even アプリ内ブラウザのように効くか分からない／遷移の危険がある環境では
   * false にし、共有できなければ unsupported を返す。
   */
  allowBlobDownload?: boolean;
}

export async function saveTextFile(
  filename: string,
  text: string,
  options: SaveTextOptions = {},
): Promise<SaveTextResult> {
  const allowBlobDownload = options.allowBlobDownload !== false;
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const file = new File([blob], filename, { type: 'text/plain;charset=utf-8' });

  if (isIOSLike()) {
    if (canShareFile(file)) return shareFile(file);
    // iOS で blob ダウンロードは遷移して戻れない危険があるため使わない
    return 'unsupported';
  }

  if (!allowBlobDownload) {
    if (canShareFile(file)) return shareFile(file);
    return 'unsupported';
  }

  try {
    downloadBlob(blob, filename);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}

/** 本文全体をクリップボードへコピーする。成功したら true。 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 下のフォールバックへ
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
