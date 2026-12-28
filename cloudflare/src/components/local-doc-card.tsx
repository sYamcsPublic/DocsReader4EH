import React, { useEffect, useRef } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { ChevronRight, Download, FileText, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { LocalDocMeta } from '../lib/local-docs';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// しきい値（設計メモ案。実機の感触で調整する）
const OPEN_OFFSET = 72; // 開いた状態の固定位置
const SNAP_THRESHOLD = 48; // これ以上引いて離すと開いた状態に固定
const FLICK_VELOCITY = 700; // px/s。これ以上かつOPEN_OFFSET以上でフルスワイプ扱い

function fullSwipeThreshold(cardWidth: number): number {
  return Math.min(220, Math.max(140, cardWidth * 0.4));
}

interface LocalDocCardProps {
  file: LocalDocMeta;
  selected: boolean;
  /** 選択中カードだけ表示する既読割合（undefinedなら出さない） */
  ratio?: number;
  /** スワイプで開いているか（一覧で1件だけ開く制御は親が行う） */
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenFile: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onDownload: () => void;
  /** ダウンロード取得中（アイコンをスピナー化して二重実行を防ぐ） */
  downloading?: boolean;
  selectedRef?: React.Ref<HTMLDivElement>;
}

/**
 * アプリ内ドキュメントのスワイプカード。
 * 右スワイプで編集（鉛筆）、左スワイプで削除（ゴミ箱）を露出する。
 * フルスワイプ／フリックでも、削除は親側で必ず確認ダイアログを出す。
 * PCではマウスドラッグとキーボード（←/→/Esc）でも操作できる。
 */
export function LocalDocCard({
  file, selected, ratio, isOpen, onOpenChange, onOpenFile, onEdit, onDelete, onDownload, downloading, selectedRef,
}: LocalDocCardProps) {
  const x = useMotionValue(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const suppressClickUntilRef = useRef(0);
  const openSideRef = useRef<'edit' | 'delete' | null>(null);

  const editOpacity = useTransform(x, [0, SNAP_THRESHOLD, 140], [0, 1, 1]);
  const deleteOpacity = useTransform(x, [-140, -SNAP_THRESHOLD, 0], [1, 1, 0]);
  const editIconScale = useTransform(x, [OPEN_OFFSET, 160], [1, 1.35]);
  const deleteIconScale = useTransform(x, [-160, -OPEN_OFFSET], [1.35, 1]);

  // 親が閉じたら（別カードを開く・一覧スクロール等）位置を戻す
  useEffect(() => {
    if (!isOpen && x.get() !== 0) {
      openSideRef.current = null;
      animate(x, 0, { type: 'spring', stiffness: 500, damping: 40 });
    }
  }, [isOpen, x]);

  const snapTo = (target: number) => {
    animate(x, target, { type: 'spring', stiffness: 500, damping: 40 });
  };

  const openSide = (side: 'edit' | 'delete') => {
    openSideRef.current = side;
    onOpenChange(true);
    snapTo(side === 'edit' ? OPEN_OFFSET : -OPEN_OFFSET);
  };

  const close = () => {
    openSideRef.current = null;
    onOpenChange(false);
    snapTo(0);
  };

  const runAction = (side: 'edit' | 'delete') => {
    suppressClickUntilRef.current = Date.now() + 400;
    close();
    // カードが戻る動きと確認ダイアログ／編集画面が重ならないよう少し待つ
    window.setTimeout(() => {
      if (side === 'edit') onEdit();
      else onDelete();
    }, 120);
  };

  const handleDragEnd = (_: unknown, info: { offset: { x: number }; velocity: { x: number } }) => {
    const offset = info.offset.x;
    const velocity = info.velocity.x;
    if (Math.abs(offset) > 8) {
      suppressClickUntilRef.current = Date.now() + 300;
    }
    const width = containerRef.current?.clientWidth ?? 360;
    const full = fullSwipeThreshold(width);
    const side: 'edit' | 'delete' = offset > 0 ? 'edit' : 'delete';
    const isFull = Math.abs(offset) >= full
      || (Math.abs(velocity) >= FLICK_VELOCITY && Math.abs(offset) >= OPEN_OFFSET);
    if (isFull) {
      runAction(side);
    } else if (Math.abs(offset) >= SNAP_THRESHOLD) {
      openSide(side);
    } else {
      close();
    }
  };

  const handleClick = () => {
    if (Date.now() < suppressClickUntilRef.current) return;
    if (isOpen || x.get() !== 0) {
      // 開いたカード本体のタップは「開く」ではなく「閉じる」
      close();
      return;
    }
    onOpenFile();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleClick();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      openSide('edit');
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      openSide('delete');
    } else if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      close();
    }
  };

  const editRevealed = isOpen && openSideRef.current === 'edit';
  const deleteRevealed = isOpen && openSideRef.current === 'delete';

  return (
    <div ref={containerRef} className="relative overflow-hidden rounded-xl">
      {/* 背面: 右スワイプで露出する編集アクション */}
      <motion.button
        type="button"
        aria-hidden={!editRevealed}
        tabIndex={editRevealed ? 0 : -1}
        onClick={() => runAction('edit')}
        className="absolute inset-0 flex items-center justify-start pl-5 bg-emerald-500 text-white"
        style={{ opacity: editOpacity, pointerEvents: editRevealed ? 'auto' : 'none' }}
        aria-label={`Edit ${file.name}`}
      >
        <motion.span style={{ scale: editIconScale }} className="flex items-center gap-1.5 font-bold text-sm">
          <Pencil className="w-5 h-5" /> Edit
        </motion.span>
      </motion.button>

      {/* 背面: 左スワイプで露出する削除アクション */}
      <motion.button
        type="button"
        aria-hidden={!deleteRevealed}
        tabIndex={deleteRevealed ? 0 : -1}
        onClick={() => runAction('delete')}
        className="absolute inset-0 flex items-center justify-end pr-5 bg-red-500 text-white"
        style={{ opacity: deleteOpacity, pointerEvents: deleteRevealed ? 'auto' : 'none' }}
        aria-label={`Delete ${file.name}`}
      >
        <motion.span style={{ scale: deleteIconScale }} className="flex items-center gap-1.5 font-bold text-sm">
          <Trash2 className="w-5 h-5" /> Delete
        </motion.span>
      </motion.button>

      <motion.div
        role="button"
        tabIndex={0}
        aria-label={file.name}
        ref={selectedRef}
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: -252, right: 252 }}
        dragElastic={0.05}
        dragMomentum={false}
        onDragEnd={handleDragEnd}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        style={{ x, touchAction: 'pan-y' }}
        className={cn(
          'relative w-full p-4 rounded-xl flex items-center justify-between select-none cursor-grab active:cursor-grabbing',
          selected
            ? 'bg-emerald-500/10 border border-emerald-500/30'
            : 'bg-white dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800',
        )}
      >
        <div className="flex items-center gap-3 overflow-hidden text-left flex-1 min-w-0 pr-4">
          <FileText className={cn('w-5 h-5 flex-shrink-0', selected ? 'text-emerald-400' : 'text-zinc-500')} />
          <span className={cn('font-bold truncate', selected ? 'text-emerald-400' : 'text-zinc-800 dark:text-zinc-300')}>
            {file.name}
          </span>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {selected && ratio !== undefined && (
            <span className="text-[10px] text-zinc-600 dark:text-zinc-300 font-bold tracking-wider bg-zinc-200 dark:bg-zinc-700/80 px-2 py-1 rounded-md border border-zinc-300 dark:border-zinc-600">
              {(ratio * 100).toFixed(1)}%
            </span>
          )}
          <ChevronRight className="w-4 h-4 text-zinc-700" />
          <button
            type="button"
            disabled={downloading}
            aria-hidden={isOpen}
            tabIndex={isOpen ? -1 : 0}
            title={`Download ${file.name} as .txt / .txtでダウンロード`}
            aria-label={`Download ${file.name}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              if (!downloading) onDownload();
            }}
            className={cn(
              'p-1.5 -mr-1.5 text-emerald-500 hover:text-emerald-400 transition-colors disabled:opacity-50',
              isOpen && 'pointer-events-none opacity-0',
            )}
          >
            {downloading
              ? <RefreshCw className="w-5 h-5 animate-spin" />
              : <Download className="w-5 h-5" />}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
