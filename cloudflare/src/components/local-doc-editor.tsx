import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import {
  LOCAL_DOC_MAX_CHARS,
  LOCAL_DOCS_MAX_TOTAL_CHARS,
  type LocalDocMeta,
} from '../lib/local-docs';

interface LocalDocEditorProps {
  /** 編集対象。新規作成モードでは null */
  doc: LocalDocMeta | null;
  initialText: string;
  /** この文書を除いたアプリ内ドキュメント合計文字数（合計上限の見込み表示用） */
  otherTotalChars: number;
  onSave: (name: string, text: string) => Promise<string | null>;
  onClose: () => void;
}

/**
 * アプリ内ドキュメントの編集／新規作成画面（名前＋本文）。
 * 一覧側の再描画から切り離すため独立コンポーネントにしている。
 * 保存失敗時は画面を閉じず、下書きを保持したまま理由を表示する。
 */
export function LocalDocEditor({ doc, initialText, otherTotalChars, onSave, onClose }: LocalDocEditorProps) {
  const [name, setName] = useState(doc?.name ?? '');
  const [text, setText] = useState(initialText);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalizedText = useMemo(
    () => text.replace(/\r\n/g, '\n').replace(/\r/g, '\n'),
    [text],
  );
  const dirty = name.trim() !== (doc?.name ?? '') || normalizedText !== initialText;
  const totalEstimate = otherTotalChars + normalizedText.length;

  const validationError = useMemo<string | null>(() => {
    if (!name.trim()) return 'Document name is empty. / ドキュメント名が空です。';
    if (normalizedText.trim().length === 0) {
      return doc
        ? 'Document text is empty. Delete the document if you want to remove it. / 本文が空です。消したい場合は削除を使ってください。'
        : 'Document text is empty. / 本文が空です。';
    }
    if (normalizedText.includes('\0')) {
      return 'The text contains NUL characters and cannot be saved. / NUL文字を含むため保存できません。';
    }
    if (normalizedText.length > LOCAL_DOC_MAX_CHARS) {
      return `Too large (${normalizedText.length.toLocaleString()} chars, max ${LOCAL_DOC_MAX_CHARS.toLocaleString()}). / 大きすぎます（上限${LOCAL_DOC_MAX_CHARS.toLocaleString()}文字）。`;
    }
    if (totalEstimate > LOCAL_DOCS_MAX_TOTAL_CHARS) {
      return `Local documents total would exceed ${LOCAL_DOCS_MAX_TOTAL_CHARS.toLocaleString()} chars. / 合計が上限（${LOCAL_DOCS_MAX_TOTAL_CHARS.toLocaleString()}文字）を超えます。`;
    }
    return null;
  }, [doc, name, normalizedText, totalEstimate]);

  const canSave = dirty && !validationError && !isSaving;

  const handleClose = () => {
    if (isSaving) return;
    if (dirty && !window.confirm('Discard unsaved changes?\n未保存の変更を破棄しますか？')) return;
    onClose();
  };

  const handleSave = async () => {
    if (!canSave) return;
    setIsSaving(true);
    setError(null);
    try {
      const warning = await onSave(name, normalizedText);
      if (warning) alert(warning);
      onClose();
    } catch (err: any) {
      // 下書きは保持したまま理由だけ表示する
      setError(err?.message || 'Failed to save the document. / ドキュメントを保存できませんでした。');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <motion.div
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      className="fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-2xl z-[110] bg-zinc-50 dark:bg-[#050505] flex flex-col font-['Noto_Sans_JP'] border-x border-zinc-200 dark:border-zinc-900 shadow-2xl"
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="p-4 bg-zinc-100 dark:bg-zinc-800/80 border-b border-zinc-200 dark:border-zinc-700 flex items-center justify-between shadow-sm relative z-10 backdrop-blur-xl">
        <div className="flex items-center gap-4 min-w-0">
          <button
            onClick={handleClose}
            disabled={isSaving}
            className="p-1 -ml-1 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors disabled:opacity-50"
            aria-label={doc ? 'Cancel editing' : 'Cancel creating'}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h2 className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
            {doc ? 'Edit Document' : 'New Document'}
          </h2>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleClose}
            disabled={isSaving}
            className="px-3 py-2 rounded-full text-[11px] font-bold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={!canSave}
            className="px-4 py-2 rounded-full text-[11px] font-black uppercase tracking-widest bg-emerald-500 text-black shadow-lg shadow-emerald-500/20 disabled:opacity-40 disabled:shadow-none transition-all flex items-center gap-1.5"
          >
            {isSaving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
            Save
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col gap-3 p-4 min-h-0 max-w-2xl mx-auto w-full">
        <label className="block">
          <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={isSaving}
            className="mt-1 w-full px-3 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 font-bold outline-none focus:border-emerald-500/60 disabled:opacity-50"
            style={{ fontSize: '16px' }}
          />
        </label>

        <label className="flex-1 flex flex-col min-h-0">
          <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Text</span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={isSaving}
            spellCheck={false}
            className="mt-1 flex-1 min-h-0 w-full px-3 py-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 leading-relaxed outline-none focus:border-emerald-500/60 resize-none disabled:opacity-50"
            style={{ fontSize: '16px' }}
          />
        </label>

        <div className="flex items-center justify-between gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
          <span>
            {normalizedText.length.toLocaleString()} / {LOCAL_DOC_MAX_CHARS.toLocaleString()} chars
            {totalEstimate > LOCAL_DOCS_MAX_TOTAL_CHARS * 0.8 && (
              <> · Total {totalEstimate.toLocaleString()} / {LOCAL_DOCS_MAX_TOTAL_CHARS.toLocaleString()}</>
            )}
          </span>
          {dirty && <span className="text-amber-500 font-bold">Unsaved</span>}
        </div>

        {(validationError && dirty) || error ? (
          <p className="text-xs text-red-500 leading-relaxed">{error || validationError}</p>
        ) : null}
      </div>
    </motion.div>
  );
}
