// Dashboard widget (saved方式) 用の保存テキスト組み立て。
// グラスで直前まで見ていた本文そのものを、SDK localStorage の4キーへ分割保存する。
// manifest: evenhub/public/widget/manifest.json (config.* bindings)
export const WIDGET_KEYS = {
  card: 'g_widget_card_text',
  expanded1: 'g_widget_expanded_1',
  expanded2: 'g_widget_expanded_2',
  expanded3: 'g_widget_expanded_3',
} as const;

// Card案内文: 英語の前に空行、英語と日本語の間に空行。
// 表示は空行1+英語2行程度+空行1+日本語3行程度=7行程度で、
// Cardの9行程度に収まる。
export const WIDGET_NOTICE =
  '\nThe last text shown on your glasses will appear here. No text yet.\n\n' +
  'ここには最後にグラスに表示したテキストを表示します。現在は表示するテキストがありません。';

const MAX_CONTAINER_BYTES = 512;
const CARD_MAX_CHARS = 140;

const encoder = new TextEncoder();

/** UTF-8で maxBytes 以内に、文字（コードポイント）を割らずに切り詰める */
export function truncateUtf8(text: string, maxBytes: number): string {
  if (encoder.encode(text).length <= maxBytes) return text;
  let out = '';
  let bytes = 0;
  for (const ch of text) {
    const n = encoder.encode(ch).length;
    if (bytes + n > maxBytes) break;
    out += ch;
    bytes += n;
  }
  return out;
}

export interface WidgetTexts {
  [key: string]: string;
}

/**
 * グラス表示用の折り返し改行を取り除き、ウィジェット側で自然に
 * 折り返させるためのテキストへ戻す。
 *
 * グラス本文は表示幅（全角28文字相当）で折り返した視覚行の並び。
 * その改行を残すと、幅の違うウィジェットでは「下」「低」のような
 * 1文字だけが次行に残る不自然な折れ方になる。
 *
 * - ほぼ満幅まで詰まった行の直後の改行は折り返しとみなして取り除く
 *   （英単語同士がくっつかないよう、半角英数字同士のときだけ空白を入れる）
 * - 空行は段落の区切りとして残す
 * - 短い行の直後の改行は、見出し・箇条書き・段落末などの元の改行
 *   とみなして残す
 */
const GLASS_LINE_FULL_WIDTH = 52; // グラス1行の上限56（全角=2）に対する「ほぼ満幅」

function visualWidth(line: string): number {
  let width = 0;
  for (const ch of line) {
    const code = ch.codePointAt(0) ?? 0;
    // 半角英数字・記号と半角カナは1、それ以外（全角など）は2とみなす概算
    width += code >= 0x20 && code <= 0x7e ? 1 : code >= 0xff61 && code <= 0xff9f ? 1 : 2;
  }
  return width;
}

export function unwrapGlassLines(lines: string[]): string {
  let out = '';
  let prevLine: string | null = null;
  for (const line of lines) {
    if (!line.trim()) {
      // 空行 = 段落の区切り
      if (out && !out.endsWith('\n\n')) out += '\n\n';
      prevLine = null;
      continue;
    }
    if (!out || out.endsWith('\n')) {
      out += line;
    } else if (prevLine !== null && visualWidth(prevLine) >= GLASS_LINE_FULL_WIDTH) {
      const prevChar = Array.from(out).pop() ?? '';
      const nextChar = Array.from(line)[0] ?? '';
      const needSpace = /[A-Za-z0-9]/.test(prevChar) && /[A-Za-z0-9]/.test(nextChar);
      out += (needSpace ? ' ' : '') + line;
    } else {
      out += '\n' + line;
    }
    prevLine = line;
  }
  return out.trim();
}

/**
 * 現在ページ本文（9行、改行区切り）から4キー分のテキストを作る。
 *
 * Expanded（タップ時全画面）: プラグイン表示＝グラス表示そのもの。
 * グラス表示用の改行（全角28文字折り返し）をそのまま残し、
 * 9行を3行ずつ3キーへ分ける。Expandedの表示幅はグラスより広いため
 * 各行は1行に収まり、コンテナ境界で単語が切れることはない。
 * ヘッダー（年月日・既読割合・バッテリー）は出さない。
 * 3行は日本語で最大約252バイトで、512バイト制限に収まる。
 *
 * Card（ダッシュボードウィジェット）: 小さい画面で多くの情報を
 * 表現するため、折り返し改行を取り除いて自然に折り返させる
 * （段落区切り・見出し行の改行は残す）。
 * 実機実績は1行全角約17文字×9行で理論上約153文字だが、
 * 段落区切りや見出し行が表示行を消費するため、
 * 下端で見切れないよう140文字を上限として維持する。
 *
 * 空本文のときは案内文を返す。
 */
export function buildWidgetTexts(bodyText: string): WidgetTexts {
  const body = bodyText ?? '';
  if (!body.trim()) return buildWidgetNoticeTexts();
  const lines = body.split('\n').slice(0, 9);
  const chunk = (from: number) =>
    truncateUtf8(lines.slice(from, from + 3).join('\n'), MAX_CONTAINER_BYTES);
  const unwrapped = unwrapGlassLines(lines);
  const cardSource = Array.from(unwrapped).slice(0, CARD_MAX_CHARS).join('');
  return {
    [WIDGET_KEYS.card]: truncateUtf8(cardSource, MAX_CONTAINER_BYTES),
    [WIDGET_KEYS.expanded1]: chunk(0),
    [WIDGET_KEYS.expanded2]: chunk(3),
    [WIDGET_KEYS.expanded3]: chunk(6),
  };
}

/**
 * 未投入・削除後の案内文。
 * Cardは英語の前に空行、英語と日本語の間に空行を入れて1コンテナへ。
 * Expandedは全幅（576px）で、英語の前に空行、英語と日本語の間に
 * 空行を入れ、さらに「.」「。」の文区切りで改行する。
 * 配分は3コンテナ（各3行分）に対して:
 * - expanded1: 空行 + 英語1文目 + 英語2文目 = 3行
 * - expanded2: 空行（英日の間） + 日本語1文目 + 日本語2文目 = 3行
 * - expanded3: 空
 * 英語1文目53文字・日本語1文目26文字とも全幅では1行に収まるため、
 * 各コンテナとも3行で高さを超えて切れることはない。
 */
export function buildWidgetNoticeTexts(): WidgetTexts {
  return {
    [WIDGET_KEYS.card]: WIDGET_NOTICE,
    [WIDGET_KEYS.expanded1]:
      '\nThe last text shown on your glasses will appear here.\nNo text yet.',
    [WIDGET_KEYS.expanded2]:
      '\nここには最後にグラスに表示したテキストを表示します。\n現在は表示するテキストがありません。',
    [WIDGET_KEYS.expanded3]: '',
  };
}

interface WidgetBridge {
  setLocalStorage(key: string, value: string): Promise<boolean>;
  getLocalStorage(key: string): Promise<string>;
}

export async function saveWidgetTexts(
  bridge: WidgetBridge,
  texts: WidgetTexts,
): Promise<void> {
  for (const [key, value] of Object.entries(texts)) {
    await bridge.setLocalStorage(key, value);
  }
}

/** 未投入（空）なら案内文を保存する。本文が入っていれば何もしない */
export async function ensureWidgetNoticeIfEmpty(
  bridge: WidgetBridge,
): Promise<void> {
  const current = await bridge.getLocalStorage(WIDGET_KEYS.card);
  if (current && current.trim()) return;
  await saveWidgetTexts(bridge, buildWidgetNoticeTexts());
}
