import React, { useState, useEffect, useRef } from 'react';
import { type EvenAppBridge } from '@evenrealities/even_hub_sdk';
import { getBridge, probeBridge } from './lib/simulator-helper';
import { storageGet, storageSet, storageRemove, initStorage, flushStorage } from './lib/storage';
import { GoogleDriveService, type GoogleUser } from './lib/google-drive';
import {
  addLocalDoc,
  decodeTextFile,
  deleteLocalDoc,
  getDocSource,
  getLastFileId,
  getLocalDocContent,
  isLocalDocId,
  listLocalDocs,
  recordLastFile,
  setDocSource,
  updateLocalDoc,
  type DocSource,
  type LocalDocMeta,
} from './lib/local-docs';
import { PageManager } from './hud/page-manager';
import { renderStartupPage } from './hud/startup-page';
import { FileListPage } from './hud/pages/file-list-page';
import { ReaderPage } from './hud/pages/reader-page';
import { ResumePromptPage } from './hud/pages/resume-prompt-page';
import { buildWidgetNoticeTexts, ensureWidgetNoticeIfEmpty, saveWidgetTexts } from './hud/widget-text';
import {
  LogIn,
  Glasses,
  CheckCircle2,
  Settings as SettingsIcon,
  ChevronRight,
  RefreshCw,
  Smartphone,
  ArrowLeft,
  ArrowRight,
  FileText,
  Copy,
  Check,
  HelpCircle,
  Cloud,
  Plus,
  Clock,
  ArrowDownAZ,
  Download
} from 'lucide-react';
import { setSimulatorBannerVisible } from './lib/simulator-helper';
import { motion, AnimatePresence } from 'framer-motion';
import { LocalDocCard } from './components/local-doc-card';
import { copyTextToClipboard, downloadFileName, saveTextFile } from './lib/download';
import { LocalDocEditor } from './components/local-doc-editor';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { OsEventTypeList } from '@evenrealities/even_hub_sdk';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const DEFAULT_CLIENT_ID = ""; // User needs to provide this

function App() {
  const [clientId, setClientId] = useState(storageGet('g_client_id') || DEFAULT_CLIENT_ID);
  const [clientSecret, setClientSecret] = useState(storageGet('g_client_secret') || "");
  const [folderId, setFolderId] = useState(storageGet('g_folder_id') || "");
  const [user, setUser] = useState<GoogleUser | null>(null);
  const [bridge, setBridge] = useState<EvenAppBridge | null>(null);
  const [status, setStatus] = useState<string>("Ready");
  const [isLoading, setIsLoading] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [scrollSpeed, setScrollSpeed] = useState<number>(Number(storageGet('g_scroll_speed')) || 20);
  const [isPhoneReaderOpen, setIsPhoneReaderOpen] = useState(false);
  const [cloudFiles, setCloudFiles] = useState<any[]>([]);
  const [localDocs, setLocalDocs] = useState<LocalDocMeta[]>(() =>
    listLocalDocs(storageGet('g_sort_by_recent') === 'true'));
  const [docSource, setDocSourceState] = useState<DocSource>(() => getDocSource());
  const currentFiles = docSource === 'local' ? localDocs : cloudFiles;
  const [syncLoading, setSyncLoading] = useState(false);
  const [theme, setTheme] = useState<'system' | 'light' | 'dark'>((storageGet('g_color_theme') as any) || 'system');
  const [isAutoAllowed, setIsAutoAllowed] = useState(storageGet('g_auto_allowed') === 'true');
  const [isAutoEnabled, setIsAutoEnabled] = useState(storageGet('g_auto_enabled') === 'true');
  const [isCacheEnabled, setIsCacheEnabled] = useState(storageGet('g_cache_enabled') !== 'false');
  const [isResumeReadingEnabled, setIsResumeReadingEnabled] = useState(storageGet('g_resume_reading') === 'true');
  const [isSortByRecent, setIsSortByRecent] = useState(storageGet('g_sort_by_recent') === 'true');
  const [isVerbatimMode, setIsVerbatimMode] = useState(storageGet('g_verbatim_mode') === 'true');
  const [showHelp, setShowHelp] = useState(false);
  const [helpContent, setHelpContent] = useState("");
  const [isHelpLoading, setIsHelpLoading] = useState(false);
  // 取得失敗時はtrueにして、次回ヘルプを開いたときに再試行できるようにする
  const [helpLoadFailed, setHelpLoadFailed] = useState(false);

  // State for copy feedback
  const [isTokenCopied, setIsTokenCopied] = useState(false);
  const [isGlassesActive, setIsGlassesActive] = useState(false);
  const [launchSource, setLaunchSource] = useState<'appMenu' | 'glassesMenu' | null>(null);
  const [isConnectable, setIsConnectable] = useState(false);
  // SDK保存との照合（移行・復元）が終わるまで、設定の保存と認証処理を保留する。
  // ブラウザ側が消えていた場合に、空・既定値でSDK側を上書きしないため。
  const [storageReady, setStorageReady] = useState(false);
  // EvenアプリまたはシミュレータからのURL（mode=evenhub）を検知して保存
  const isEvenHubMode = React.useMemo(() => {
    // まず現在のURLにmode=evenhubがあればlocalStorageに保存する
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'evenhub') {
      storageSet('g_launch_mode', 'evenhub');
      console.log('[App.tsx] mode=evenhub detected in URL, saved to localStorage.');
    }
    // localStorageの値を参照してボタン表示を決定
    const savedMode = storageGet('g_launch_mode');
    console.log('[App.tsx] g_launch_mode from localStorage: ' + savedMode);
    return savedMode === 'evenhub';
  }, []);
  const pageManagerRef = useRef<PageManager | null>(null);
  // 起動コンテナ作成済みか。evenhub側で開始表示を出した場合はstartup=1で渡る。
  const startupCreatedRef = useRef(
    new URLSearchParams(window.location.search).get('startup') === '1');
  const glassesListPageRef = useRef<FileListPage | null>(null);
  const docSourceRef = useRef<DocSource>(docSource);
  const cloudFilesRef = useRef<any[]>([]);
  const localDocsRef = useRef<LocalDocMeta[]>(localDocs);
  const autoSyncLaunchedRef = useRef(false);

  // SDK保存から復元された値をReact stateへ反映する
  const refreshSettingsFromStorage = () => {
    setClientId(storageGet('g_client_id') || DEFAULT_CLIENT_ID);
    setClientSecret(storageGet('g_client_secret') || "");
    setFolderId(storageGet('g_folder_id') || "");
    setScrollSpeed(Number(storageGet('g_scroll_speed')) || 20);
    setTheme((storageGet('g_color_theme') as any) || 'system');
    setIsAutoAllowed(storageGet('g_auto_allowed') === 'true');
    setIsAutoEnabled(storageGet('g_auto_enabled') === 'true');
    setIsCacheEnabled(storageGet('g_cache_enabled') !== 'false');
    setIsResumeReadingEnabled(storageGet('g_resume_reading') === 'true');
    setIsSortByRecent(storageGet('g_sort_by_recent') === 'true');
    setIsVerbatimMode(storageGet('g_verbatim_mode') === 'true');
    const restoredSource = getDocSource();
    docSourceRef.current = restoredSource;
    setDocSourceState(restoredSource);
    const restoredLocalDocs = listLocalDocs(storageGet('g_sort_by_recent') === 'true');
    localDocsRef.current = restoredLocalDocs;
    setLocalDocs(restoredLocalDocs);
  };

  // Probe for bridge on startup
  useEffect(() => {
    const initProbe = async () => {
      const connectable = await probeBridge();
      setIsConnectable(connectable);
      if (connectable) {
        setStatus("Searching for bridge...");
        await connectToBridge(); // Populate 'bridge' state automatically
      } else {
        // bridgeなし（単体PWA・PCブラウザ）: ブラウザ保存のみで起動する
        await initStorage(null);
        setStorageReady(true);
      }
    };
    initProbe();
  }, []);

  useEffect(() => {
    if (storageReady) storageSet('g_color_theme', theme);
    const root = document.documentElement;
    if (theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      root.classList.add('dark');
      root.style.setProperty('--bg-color', '#050505');
    } else {
      root.classList.remove('dark');
      root.style.setProperty('--bg-color', '#fafafa');
    }
  }, [theme, storageReady]);

  const driveService = React.useMemo(() => new GoogleDriveService(clientId, clientSecret), [clientId, clientSecret]);
  const driveServiceRef = useRef(driveService);
  driveServiceRef.current = driveService;

  // Purge any existing "Export Error" from cache on startup
  useEffect(() => {
    if (!storageReady) return;
    const CACHE_KEY = 'g_content_cache';
    try {
      const cacheRaw = storageGet(CACHE_KEY);
      if (cacheRaw) {
        const cache: any[] = JSON.parse(cacheRaw);
        const filtered = cache.filter(c => !c.content.includes("Export Error"));
        if (filtered.length !== cache.length) {
          storageSet(CACHE_KEY, JSON.stringify(filtered));
        }
      }
    } catch (e) {
      console.error("Cache purge failed", e);
    }
  }, [storageReady]);

  const logoutGoogle = async () => {
    storageRemove('g_refresh_token');
    // SDK側の削除が届く前にリロードしない（次回起動で復活させないため）
    await flushStorage();
    setUser(null);
    setStatus("Logged out");
    // Reload to clear in-memory state
    window.location.reload();
  };

  const handleError = (err: any, msg: string) => {
    console.error(err);
    if (err.message === "AUTH_EXPIRED") {
      setStatus("Session expired");
      // Don't auto-logout immediately, let refresh try first in _fetch
    } else if (err instanceof TypeError && err.message === "Failed to fetch") {
      setStatus("Network Error");
    } else {
      setStatus(msg);
    }
  };

  // Sync scroll speed to HUD and persistence
  useEffect(() => {
    ReaderPage.autoScrollSpeed = scrollSpeed;
    if (storageReady) storageSet('g_scroll_speed', scrollSpeed.toString());
  }, [scrollSpeed, storageReady]);

  // Persist settings
  useEffect(() => {
    if (!storageReady) return;
    storageSet('g_client_id', clientId);
    storageSet('g_client_secret', clientSecret);
    storageSet('g_folder_id', folderId);
    storageSet('g_auto_allowed', isAutoAllowed.toString());
    storageSet('g_cache_enabled', isCacheEnabled.toString());
    storageSet('g_resume_reading', isResumeReadingEnabled.toString());
    storageSet('g_sort_by_recent', isSortByRecent.toString());
    refreshLocalDocs();
  }, [clientId, clientSecret, folderId, isAutoAllowed, isCacheEnabled, isResumeReadingEnabled, isSortByRecent, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    storageSet('g_auto_enabled', isAutoEnabled.toString());
  }, [isAutoEnabled, storageReady]);

  // Handle Google login callback / Refresh
  useEffect(() => {
    const handleAuthCallback = async () => {
      if (!storageReady || !clientId) return;
      setIsLoading(true);
      try {
        const u = await driveService.handleCallback();
        if (u) {
          setUser(u);
          setStatus(`Welcome, ${u.name || 'User'}`);
        } else {
          // Check if there was an error in URL params
          const params = new URLSearchParams(window.location.search);
          const error = params.get("error");
          if (error) {
            setStatus(`Login error: ${error}`);
          } else {
            setStatus("Account not connected");
          }
        }
      } catch (err: any) {
        handleError(err, `Login callback failed: ${err.message}`);
      } finally {
        setIsLoading(false);
      }
    };
    handleAuthCallback();
  }, [driveService, clientId, storageReady]);


  const loginGoogle = async () => {
    if (!clientId) {
      alert("Please set Google Client ID in settings first.");
      setShowSettings(true);
      return;
    }
    setIsLoading(true);
    try {
      await driveService.login();
    } catch (err) {
      handleError(err, "Login initiation failed");
    } finally {
      setIsLoading(false);
    }
  };

  const connectToBridge = async () => {
    setStatus("Searching for bridge...");
    try {
      const b = await getBridge();
      // ログイン判定や保存照合より前に、グラスへ開始表示を出す。
      // 未ログインでも起動直後にグラスが空白にならないようにする。
      startupCreatedRef.current = await renderStartupPage(b, startupCreatedRef.current);
      // SDK保存と照合して移行・復元してから、グラス側処理を始める
      await initStorage(b);
      refreshSettingsFromStorage();
      setStorageReady(true);
      setBridge(b);
      setStatus("Connected to glasses");
      // ウィジェット未投入なら英日案内文を保存しておく（本文があれば触らない）
      ensureWidgetNoticeIfEmpty(b).catch((e) =>
        console.log(`[App.tsx] widget notice save failed: ${e}`));
      return b;
    } catch (err) {
      handleError(err, "Failed to find bridge");
      return null;
    }
  };

  const openHelp = async () => {
    setShowHelp(true);
    if (isHelpLoading) return;
    if (helpContent && !helpLoadFailed) return;
    setIsHelpLoading(true);
    // 出典URLは成功時・変換失敗時・取得失敗時のすべてで表示する。
    // アプリ内で読めない人がURLをコピーしてブラウザで見に行けるようにするため。
    const helpSourcePrefix = `
        <div class="text-[10px] text-zinc-500 dark:text-zinc-500 mb-6 p-3 bg-zinc-100 dark:bg-zinc-900/50 rounded-xl border border-zinc-200 dark:border-zinc-800">
          <p>This content is being displayed from <span class="break-all font-mono opacity-80">https://github.com/sYamcsPublic/DocsReader4EH/blob/main/README.md</span>.</p>
          <p class="mt-1">ここでは <span class="break-all font-mono opacity-80">https://github.com/sYamcsPublic/DocsReader4EH/blob/main/README.md</span> の内容を表示しています。</p>
        </div>
      `;
    try {
      const readmeResponse = await fetch("https://raw.githubusercontent.com/sYamcsPublic/DocsReader4EH/refs/heads/main/README.md");
      if (!readmeResponse.ok) {
        throw new Error(`README fetch failed: ${readmeResponse.status}`);
      }
      const readmeText = await readmeResponse.text();
      let html: string;
      try {
        // 認証なしのGitHub APIはIP単位のレート制限や一時的な503で失敗することがある。
        // その場合はエラー文を表示せず、README本文をプレーンテキストで表示する。
        const response = await fetch("https://api.github.com/markdown", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: readmeText })
        });
        if (!response.ok) {
          throw new Error(`Markdown rendering failed: ${response.status}`);
        }
        html = await response.text();
      } catch (renderErr) {
        console.log(`[App.tsx] help markdown rendering failed, showing plain text: ${renderErr}`);
        const note = document.createElement('p');
        note.className = 'text-sm text-zinc-500 dark:text-zinc-400 mb-4';
        note.textContent = "Markdown rendering is temporarily unavailable (the help service may be busy), so the README is shown as plain text below. You can also copy the URL above and open it in your browser to read the help there. / Markdown変換が一時的に利用できないため（混み合っているかもしれません）、READMEをプレーンテキストで表示しています。上のURLをコピーしてブラウザで開くと、そちらでヘルプを読むこともできます。";
        const pre = document.createElement('pre');
        pre.className = 'whitespace-pre-wrap break-words text-sm';
        pre.textContent = readmeText;
        html = note.outerHTML + pre.outerHTML;
      }
      // Strip external links and keep only their text (with some basic styling)
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, 'text/html');
      const anchors = Array.from(doc.querySelectorAll('a'));
      anchors.forEach(a => {
        const href = a.getAttribute('href');
        if (href && href.startsWith('http')) {
          const span = document.createElement('span');
          span.className = 'break-all';
          span.innerHTML = a.innerHTML;
          a.replaceWith(span);
        }
      });
      setHelpContent(helpSourcePrefix + doc.body.innerHTML);
      setHelpLoadFailed(false);
    } catch (err) {
      console.log(`[App.tsx] help load failed: ${err}`);
      // 取得失敗時も出典URLを残す。混み合っているときこそ、URLをコピーして
      // ブラウザで直接読めるようにするため。
      setHelpContent(helpSourcePrefix + "<p>Failed to load help content. The help service may be busy right now. Please copy the URL above and open it in your browser to read the help there, or close and reopen this help later to try again. / ヘルプを読み込めませんでした。今は混み合っているかもしれません。上のURLをコピーしてブラウザで開くと、そちらでヘルプを読めます。時間をおいて、ヘルプを閉じて開き直すと再試行もできます。</p>");
      setHelpLoadFailed(true);
    } finally {
      setIsHelpLoading(false);
    }
  };

  // --- Automatic Bridge Connection removed (As requested: User action only) ---

  useEffect(() => {
    if (!bridge) return;

    // Listen for launch source (glasses menu vs app menu)
    const unsubLaunch = bridge.onLaunchSource((source) => {
      console.log(`[App.tsx] Launch source: ${source}`);
      setLaunchSource(source);
    });

    // Handle problem 1: Update phone UI when app is closed from glasses
    const unsubEvent = bridge.onEvenHubEvent((event) => {
      // 開始表示のまま（未ログイン/未同期でページ未表示）ダブルタップされたら
      // OS終了確認を出す。ページ表示中はPageManager側が処理する。
      if (!pageManagerRef.current) {
        const ev: any = event.sysEvent ?? event.textEvent ?? event.listEvent;
        const eventType = ev
          ? (OsEventTypeList.fromJson(ev.eventType)
            ?? (typeof ev.eventType === 'number' ? ev.eventType : undefined))
          : undefined;
        if (eventType === OsEventTypeList.DOUBLE_CLICK_EVENT) {
          void bridge.shutDownPageContainer(1);
          return;
        }
      }
      if (event.sysEvent) {
        const type = event.sysEvent.eventType;
        // Handle SYSTEM_EXIT_EVENT and ABNORMAL_EXIT_EVENT
        if (type === OsEventTypeList.SYSTEM_EXIT_EVENT || type === OsEventTypeList.ABNORMAL_EXIT_EVENT) {
          console.log(`[App.tsx] App closed from glasses (type: ${type})`);
          setIsGlassesActive(false);
          if (pageManagerRef.current) {
            pageManagerRef.current.destroy();
            pageManagerRef.current = null;
          }
          glassesListPageRef.current = null;
          startupCreatedRef.current = false;
          setStatus("Bridge Ready"); // Back to ready/green state
        }
      }
    });

    return () => {
      unsubLaunch();
      unsubEvent();
    };
  }, [bridge]);

  // グラスメニューから起動したら、保存済みの表示対象で自動同期する。
  // クラウド設定不足・未ログインでもエラー一覧ではなくアプリ内一覧を出す。
  useEffect(() => {
    if (launchSource === 'glassesMenu' && bridge && !autoSyncLaunchedRef.current) {
      autoSyncLaunchedRef.current = true;
      void syncFilesToGlasses();
    }
  }, [launchSource, bridge]);

  // --- 表示対象（クラウド／アプリ内）と一覧の連動 ---

  const refreshLocalDocs = (): LocalDocMeta[] => {
    const docs = listLocalDocs(storageGet('g_sort_by_recent') === 'true');
    localDocsRef.current = docs;
    setLocalDocs(docs);
    return docs;
  };

  const isCloudConfigured = (): boolean => !!(
    (storageGet('g_client_id') || clientId)
    && (storageGet('g_client_secret') || clientSecret)
    && (storageGet('g_folder_id') || folderId)
    && storageGet('g_refresh_token')
  );

  const fetchCloudFiles = async (): Promise<any[]> => {
    const targetFolderId = storageGet('g_folder_id') || folderId;
    const isSortRecent = storageGet('g_sort_by_recent') === 'true';
    const orderBy = isSortRecent ? "recency desc" : "name";
    const fetchedFiles = await driveServiceRef.current.listFiles(targetFolderId, orderBy);
    if (!isSortRecent) {
      fetchedFiles.sort((a: any, b: any) => a.name.localeCompare(b.name));
    }
    cloudFilesRef.current = fetchedFiles;
    setCloudFiles(fetchedFiles);
    return fetchedFiles;
  };

  /** グラス側一覧ページへ差し替えを反映する（閲覧中なら戻る一覧が変わる） */
  const syncGlassesList = async (files: any[], source: DocSource, initialFileId?: string) => {
    const listPage = glassesListPageRef.current;
    if (!listPage) return;
    listPage.setFiles(files, source, initialFileId ?? (getLastFileId(source) || undefined));
    if (pageManagerRef.current?.getCurrentPage()?.pageType === 'FileListPage') {
      await pageManagerRef.current.rerenderCurrent();
    }
  };

  /**
   * 並び順（最近順／名前順）を保存し、PWA側設定とグラス側一覧・
   * メニューラベルへ連動させる。クラウドは取得順自体が変わるため再取得する。
   */
  const applySortByRecent = async (next: boolean): Promise<void> => {
    storageSet('g_sort_by_recent', next.toString());
    setIsSortByRecent(next);
    const local = refreshLocalDocs();
    const source = docSourceRef.current;
    let files: any[] = local;
    if (source === 'cloud') {
      if (isCloudConfigured()) {
        try {
          files = await fetchCloudFiles();
        } catch (err: any) {
          // 取得できない場合は手元の一覧を新しい設定で並べ替えて表示する
          handleError(err, "Failed to reload cloud documents for sort change");
          files = cloudFilesRef.current;
        }
      } else {
        files = cloudFilesRef.current;
      }
    }
    const selectedFileId = glassesListPageRef.current?.getSelectedFileId();
    await syncGlassesList(files, source, selectedFileId);
    setStatus(next ? "Sort: Recent" : "Sort: Name");
  };

  const toggleSortByRecent = async (): Promise<void> => {
    await applySortByRecent(storageGet('g_sort_by_recent') !== 'true');
  };

  /**
   * 表示対象を切り替えて保存し、スマホ側とグラス側の両方へ反映する。
   * クラウドが使えない場合（未ログイン・設定不足）は切り替えず false を返す。
   * 一覧へリセットする記録（g_last_page_type='list'）は、表示対象が実際に
   * 変わった場合と、resetToList で明示された場合（フォールバック等）だけ書く。
   * 同じ表示対象で開き直すときに書くと、MobileReader／グラス側の
   * 「最後に読んでいたファイルから再開」判定を上書きしてしまうため。
   */
  const applyDocSource = async (next: DocSource, fetchCloud: boolean = false, resetToList?: boolean): Promise<boolean> => {
    const sourceChanged = next !== docSourceRef.current;
    let files: any[];
    if (next === 'cloud') {
      if (!isCloudConfigured()) {
        setStatus("Google login / setup required for cloud documents");
        return false;
      }
      if (fetchCloud || sourceChanged || cloudFilesRef.current.length === 0) {
        try {
          files = await fetchCloudFiles();
        } catch (err: any) {
          if (err?.message === 'AUTH_EXPIRED') {
            setStatus("Session expired. Please login again for cloud documents.");
          } else {
            handleError(err, "Failed to load cloud documents");
          }
          return false;
        }
      } else {
        files = cloudFilesRef.current;
      }
    } else {
      files = refreshLocalDocs();
    }

    setDocSource(next);
    docSourceRef.current = next;
    setDocSourceState(next);
    if (resetToList ?? sourceChanged) {
      storageSet('g_last_page_type', 'list');
    }
    await syncGlassesList(files, next);
    setStatus(next === 'local' ? "Local documents" : "Google Drive documents");
    return true;
  };

  const toggleDocSource = async (): Promise<boolean> => {
    const next: DocSource = docSourceRef.current === 'local' ? 'cloud' : 'local';
    const ok = await applyDocSource(next);
    if (!ok && next === 'cloud') {
      alert("Please login to Google and set Folder ID first to show cloud documents.\nクラウドのドキュメントを表示するには、先にGoogleログインとフォルダID設定を完了してください。");
    }
    return ok;
  };

  const openPhoneReader = async (requestedSource?: DocSource) => {
    setIsLoading(true);
    try {
      const target = requestedSource ?? getDocSource();
      if (target === 'cloud' && !isCloudConfigured()) {
        // 未ログイン・設定不足ではアプリ内一覧へ寄せ、一覧から始める
        await applyDocSource('local', false, true);
        setStatus("Local documents (Google login required for cloud)");
      } else {
        const ok = await applyDocSource(target, target === 'cloud');
        if (!ok) {
          // 認証切れ等でクラウドが開けない場合はアプリ内一覧を一覧から開く
          await applyDocSource('local', false, true);
        }
      }
      // 最後に開いたファイルの復元は MobileReader 側で行う。
      // 明示的にアプリ内を開いた場合は一覧から始める。
      if (requestedSource === 'local') {
        storageSet('g_last_page_type', 'list');
      }
      setIsPhoneReaderOpen(true);
    } catch (err) {
      handleError(err, "Failed to load files for phone");
    } finally {
      setIsLoading(false);
    }
  };

  const syncCloudData = async () => {
    if (!user) return;
    if (!confirm("Sync data with Google Drive?\n(Data will be updated with the latest version regardless of device)")) return;

    setSyncLoading(true);
    setStatus("Checking sync data...");

    try {
      const DATE_FILE = "DocsReader4EH.datetime.txt";
      const DATA_FILE = "DocsReader4EH.data.json";

      const localUpdated = storageGet('g_last_updated') || "1970/1/1 00:00:00";

      const remoteDateId = await driveService.findFileByName(DATE_FILE);
      let remoteUpdated = "1970/1/1 00:00:00";

      if (remoteDateId) {
        remoteUpdated = await driveService.readFile(remoteDateId);
      }

      const localTime = new Date(localUpdated).getTime();
      const remoteTime = new Date(remoteUpdated).getTime();

      if (localTime > remoteTime) {
        setStatus("Uploading to Cloud...");
        // アプリ内ドキュメントの既読位置は端末内だけのものなので同期対象から除く
        const allPositions = JSON.parse(storageGet('g_reading_positions') || '{}');
        const cloudPositions = Object.fromEntries(
          Object.entries(allPositions).filter(([id]) => !isLocalDocId(id))
        );
        const syncData = {
          positions: JSON.stringify(cloudPositions),
          lastFileId: getLastFileId('cloud'),
          lastPageType: storageGet('g_last_page_type'),
          scrollSpeed: storageGet('g_scroll_speed'),
          folderId: folderId,
          sortByRecent: storageGet('g_sort_by_recent')
        };
        await driveService.saveFile(DATE_FILE, localUpdated);
        await driveService.saveFile(DATA_FILE, JSON.stringify(syncData, null, "  "));
        setStatus("Cloud updated!");
      } else if (remoteTime > localTime) {
        setStatus("Downloading from Cloud...");
        const remoteDataId = await driveService.findFileByName(DATA_FILE);
        if (remoteDataId) {
          const rawData = await driveService.readFile(remoteDataId);
          const data = JSON.parse(rawData);

          if (data.positions) {
            // リモートのクラウド分と、手元のアプリ内分を合わせて残す
            const remotePositions = JSON.parse(data.positions);
            const currentPositions = JSON.parse(storageGet('g_reading_positions') || '{}');
            const localPositions = Object.fromEntries(
              Object.entries(currentPositions).filter(([id]) => isLocalDocId(id))
            );
            storageSet('g_reading_positions', JSON.stringify({ ...remotePositions, ...localPositions }));
          }
          if (data.lastFileId) recordLastFile(data.lastFileId);
          if (data.lastPageType) storageSet('g_last_page_type', data.lastPageType);
          if (data.scrollSpeed) {
            storageSet('g_scroll_speed', data.scrollSpeed);
            setScrollSpeed(Number(data.scrollSpeed));
          }
          if (data.folderId) {
            storageSet('g_folder_id', data.folderId);
            setFolderId(data.folderId);
          }
          const remoteSortByRecent = data.sortByRecent === 'true';
          storageSet('g_sort_by_recent', remoteSortByRecent.toString());
          setIsSortByRecent(remoteSortByRecent);
          storageSet('g_last_updated', remoteUpdated);
          setStatus("Local updated!");
          setTimeout(() => window.location.reload(), 1000);
        }
      } else {
        setStatus("Already up-to-date");
      }
    } catch (err) {
      handleError(err, "Sync failed");
    } finally {
      setSyncLoading(false);
    }
  };

  const updateTimestamp = () => {
    storageSet('g_last_updated', new Date().toLocaleString());
  };

  /** 本文取得。アプリ内は保存済み本文、クラウドはキャッシュ→Drive取得。 */
  const fetchDocument = async (file: any): Promise<string> => {
    if (isLocalDocId(file.id)) {
      const content = getLocalDocContent(file.id);
      if (content === null) {
        throw new Error("Local document not found. / アプリ内ドキュメントが見つかりません。");
      }
      return content;
    }

    updateTimestamp();
    const CACHE_KEY = 'g_content_cache';
    const MAX_CACHE = 5;
    const cacheEnabled = storageGet('g_cache_enabled') !== 'false';
    const verbatimMode = storageGet('g_verbatim_mode') === 'true';

    if (cacheEnabled) {
      const cacheRaw = storageGet(CACHE_KEY) || '[]';
      let cache: any[] = JSON.parse(cacheRaw);
      const cachedItem = cache.find(c => c.id === file.id);
      if (cachedItem && !cachedItem.content.includes("Export Error")) {
        const updatedCache = [cachedItem, ...cache.filter(c => c.id !== file.id)].slice(0, MAX_CACHE);
        storageSet(CACHE_KEY, JSON.stringify(updatedCache));
        return cachedItem.content;
      }
    }

    setStatus(`Fetching from Drive: ${file.name}...`);
    const rawText = verbatimMode
      ? await driveServiceRef.current.getDocContentVerbatim(file.id)
      : await driveServiceRef.current.getDocContent(file.id);
    if (rawText.startsWith("Export Error") || rawText.startsWith("Network Error") || rawText.startsWith("AUTH_EXPIRED")) return rawText; // Don't cache errors
    const MONO_SPACE = '\u3000';
    const text = verbatimMode
      ? rawText.replace(/\r\n/g, '\n').replace(/　/g, MONO_SPACE)
      : rawText.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/　/g, MONO_SPACE);

    if (cacheEnabled) {
      const cacheRaw = storageGet(CACHE_KEY) || '[]';
      let cache: any[] = JSON.parse(cacheRaw);
      const newCache = [{ id: file.id, content: text }, ...cache.filter(c => c.id !== file.id)].slice(0, MAX_CACHE);
      storageSet(CACHE_KEY, JSON.stringify(newCache));
      setStatus("Document loaded and cached");
    } else {
      setStatus("Document loaded (nocache)");
    }
    return text;
  };

  /**
   * ダウンロード用の本文取得。
   * クラウドはキャッシュ優先（キャッシュがあればそれを使い、無ければDrive取得）。
   * 取得失敗時はエラー文字列を本文として返さず、理由つきで例外にする。
   * キャッシュが残っている場合は cachedText に添えて、確認のうえ保存できるようにする。
   */
  const fetchDocumentForDownload = async (file: any): Promise<string> => {
    if (isLocalDocId(file.id)) {
      const content = getLocalDocContent(file.id);
      if (content === null) {
        throw new Error("Local document not found. / アプリ内ドキュメントが見つかりません。");
      }
      return content;
    }

    const CACHE_KEY = 'g_content_cache';
    const MAX_CACHE = 5;
    const cacheEnabled = storageGet('g_cache_enabled') !== 'false';
    const verbatimMode = storageGet('g_verbatim_mode') === 'true';

    let cache: any[] = [];
    try {
      const parsed = JSON.parse(storageGet(CACHE_KEY) || '[]');
      if (Array.isArray(parsed)) cache = parsed;
    } catch {
      cache = [];
    }
    const cachedItem = cache.find(c => c.id === file.id
      && typeof c.content === 'string'
      && !c.content.includes("Export Error")
      && !c.content.startsWith("Network Error")
      && !c.content.startsWith("AUTH_EXPIRED"));

    // キャッシュ優先: 有効なキャッシュがあればDriveへ取りに行かない
    if (cacheEnabled && cachedItem) return cachedItem.content;

    setStatus(`Fetching from Drive: ${file.name}...`);
    const rawText = verbatimMode
      ? await driveServiceRef.current.getDocContentVerbatim(file.id)
      : await driveServiceRef.current.getDocContent(file.id);
    if (rawText.startsWith("Export Error") || rawText.startsWith("Network Error") || rawText.startsWith("AUTH_EXPIRED")) {
      const reason = rawText.startsWith("AUTH_EXPIRED")
        ? "Google authentication has expired. Please log in again. / Google認証が切れています。再度ログインしてください。"
        : rawText.startsWith("Network Error")
          ? "Network error while fetching from Google Drive. / Googleドライブからの取得でネットワークエラーが発生しました。"
          : `Google Drive export failed (${rawText}). / Googleドライブからの取得に失敗しました（${rawText}）。`;
      const err: any = new Error(reason);
      if (cachedItem) err.cachedText = cachedItem.content;
      throw err;
    }
    const MONO_SPACE = '\u3000';
    const text = verbatimMode
      ? rawText.replace(/\r\n/g, '\n').replace(/　/g, MONO_SPACE)
      : rawText.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/　/g, MONO_SPACE);
    if (cacheEnabled) {
      const newCache = [{ id: file.id, content: text }, ...cache.filter(c => c.id !== file.id)].slice(0, MAX_CACHE);
      storageSet(CACHE_KEY, JSON.stringify(newCache));
    }
    setStatus("Document loaded");
    return text;
  };

  const handleHelpClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    const anchor = target.closest('a');
    if (anchor) {
      const href = anchor.getAttribute('href');
      if (href) {
        if (href.startsWith('http')) {
          e.preventDefault();
          e.stopPropagation();
          // External links are disabled as requested
        } else if (href.startsWith('#')) {
          e.preventDefault();
          e.stopPropagation();
          const id = href.substring(1).toLowerCase();
          // GitHub Markdown API prepends 'user-content-' to actual IDs
          const targetId = `user-content-${id}`;
          const element = document.getElementById(targetId) ||
            document.getElementById(id) ||
            document.getElementsByName(targetId)[0];

          if (element) {
            // Find the scrollable container (the drawer)
            const container = anchor.closest('.overflow-y-auto');
            if (container) {
              const rect = element.getBoundingClientRect();
              const containerRect = container.getBoundingClientRect();
              const offset = rect.top - containerRect.top + container.scrollTop - 20; // 20px padding
              container.scrollTo({
                top: offset,
                behavior: 'smooth'
              });
            } else {
              element.scrollIntoView({ behavior: 'smooth' });
            }
          }
        }
      }
    }
  };

  const syncFilesToGlasses = async () => {
    if (!bridge) {
      await connectToBridge();
      return;
    }

    setIsLoading(true);
    setStatus("Syncing...");

    try {
      // Clean up previous PageManager if any to stop old timers and audio
      if (pageManagerRef.current) {
        pageManagerRef.current.destroy();
      }
      const pageManager = new PageManager(
        bridge,
        (glassesStatus) => {
          setStatus(glassesStatus);
        },
        (key, value) => {
          if (key === 'g_auto_enabled') setIsAutoEnabled(value === 'true');
          if (key === 'g_sort_by_recent') setIsSortByRecent(value === 'true');
        },
        startupCreatedRef.current
      );
      pageManagerRef.current = pageManager;

      // 保存済みの表示対象で開く。クラウド設定不足・未ログイン・認証切れでは
      // エラー一覧ではなくアプリ内一覧を出す。
      let source = getDocSource();
      let files: any[];
      if (source === 'cloud' && !isCloudConfigured()) {
        source = 'local';
        files = refreshLocalDocs();
      } else if (source === 'cloud') {
        try {
          files = await fetchCloudFiles();
        } catch (err: any) {
          if (err?.message !== 'AUTH_EXPIRED') throw err;
          source = 'local';
          files = refreshLocalDocs();
          setStatus("Session expired. Showing local documents on glasses.");
        }
      } else {
        files = refreshLocalDocs();
      }
      setDocSource(source);
      docSourceRef.current = source;
      setDocSourceState(source);

      const onRefreshFiles = async () => {
        const currentSource = glassesListPageRef.current?.getSource() ?? docSourceRef.current;
        return currentSource === 'local' ? refreshLocalDocs() : fetchCloudFiles();
      };

      const lastFileId = getLastFileId(source);
      const lastPageType = storageGet('g_last_page_type') || 'list';

      const initialListPage = new FileListPage(
        files,
        fetchDocument,
        lastFileId || undefined,
        onRefreshFiles,
        {
          source,
          onToggleSource: async () => {
            const next: DocSource = docSourceRef.current === 'local' ? 'cloud' : 'local';
            return applyDocSource(next);
          },
          onToggleSort: toggleSortByRecent,
        }
      );
      glassesListPageRef.current = initialListPage;

      let initialPage: any = initialListPage;

      if (lastPageType === 'reader' && lastFileId) {
        const lastFile = files.find(f => f.id === lastFileId);
        if (lastFile) {
          try {
            const idx = files.indexOf(lastFile);
            const isResumeReading = storageGet('g_resume_reading') === 'true';

            if (isResumeReading) {
              // Check if there's a saved reading position worth resuming
              const positions = JSON.parse(storageGet('g_reading_positions') || '{}');
              const savedRatio = positions[lastFile.id];
              if (savedRatio !== undefined && savedRatio > 0.001) {
                // Show ResumePromptPage instead of directly opening reader
                initialPage = new ResumePromptPage(
                  files,
                  idx,
                  fetchDocument,
                  initialListPage
                );
              } else {
                // No meaningful saved position, open reader normally
                const content = await fetchDocument(lastFile);
                initialPage = new ReaderPage(
                  files,
                  idx,
                  content,
                  initialListPage,
                  fetchDocument
                );
              }
            } else {
              // Resume reading prompt disabled, open reader normally
              const content = await fetchDocument(lastFile);
              initialPage = new ReaderPage(
                files,
                idx,
                content,
                initialListPage,
                fetchDocument
              );
            }
          } catch (err) {
            handleError(err, "Failed to restore reader state");
            initialPage = initialListPage;
          }
        }
      }

      const success = await pageManager.init(initialPage);
      if (success) {
        setStatus(source === 'local' ? "Local documents synced to glasses!" : "List synced to glasses!");
        setIsGlassesActive(true);
      } else {
        setStatus("Sync failed (Glasses OOM?)");
        setIsGlassesActive(false);
      }
    } catch (err) {
      handleError(err, "Sync failed");
      setIsGlassesActive(false);
    } finally {
      setIsLoading(false);
    }
  };

  const closeGlassesApp = async () => {
    if (!bridge) return;
    try {
      await bridge.shutDownPageContainer(0);
      startupCreatedRef.current = false;
      setIsGlassesActive(false);
      if (pageManagerRef.current) {
        pageManagerRef.current.destroy();
        pageManagerRef.current = null;
      }
      glassesListPageRef.current = null;
      setStatus("Glasses app closed");
    } catch (err) {
      handleError(err, "Failed to close glasses app");
    }
  };

  // アプリ内ドキュメントへの入口（ログイン状態によらず常時表示）
  const localDocsButton = (
    <button
      onClick={() => openPhoneReader('local')}
      disabled={isLoading}
      className="w-full h-14 bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 rounded-2xl font-bold flex items-center justify-center gap-3 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-all active:scale-[0.98] disabled:opacity-30"
    >
      <Smartphone className="w-5 h-5 text-emerald-400" />
      Local Documents ({localDocs.length})
    </button>
  );

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#050505] text-black dark:text-white font-sans selection:bg-emerald-500/30">
      {/* Background Glow */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-emerald-500/10 blur-[120px] rounded-full" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-emerald-500/5 blur-[120px] rounded-full" />
      </div>

      <div className="relative z-10 max-w-md mx-auto px-6 py-12">
        <header className="flex justify-between items-center mb-12">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-white dark:bg-zinc-900 rounded-2xl flex items-center justify-center border border-zinc-200 dark:border-zinc-800 overflow-hidden shadow-sm">
              <img src="/icon-any.png" alt="App Icon" className="w-full h-full object-cover scale-[1.35]" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">Docs Reader</h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-500 uppercase tracking-widest font-medium">for EvenHub</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={syncCloudData}
              disabled={syncLoading || !user}
              className={cn(
                "p-2 bg-white dark:bg-zinc-900/50 rounded-lg transition-all border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-emerald-400",
                syncLoading && "animate-spin"
              )}
            >
              <RefreshCw className="w-5 h-5" />
            </button>
            <button
              onClick={() => setShowSettings(!showSettings)}
              className="p-2 bg-white dark:bg-zinc-900/50 rounded-lg transition-colors border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400"
            >
              <SettingsIcon className="w-5 h-5" />
            </button>
            <button
              onClick={openHelp}
              className="p-2 bg-white dark:bg-zinc-900/50 rounded-lg transition-colors border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400"
            >
              <HelpCircle className="w-5 h-5" />
            </button>
          </div>
        </header>

        <main className="space-y-6">
          {/* Status Badge */}
          <div className="flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-zinc-900/50 rounded-full border border-zinc-200 dark:border-zinc-800 w-fit">
            <div className={cn("w-1.5 h-1.5 rounded-full animate-pulse",
              bridge ? "bg-emerald-500" : "bg-zinc-600"
            )} />
            <span className="text-[10px] uppercase tracking-wider font-semibold text-zinc-600 dark:text-zinc-400">
              {status}
            </span>
          </div>

          <AnimatePresence mode="wait">
            {!user ? (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="bg-white dark:bg-zinc-900/40 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 p-8 rounded-3xl"
              >
                <div className="mb-6">
                  <h2 className="text-2xl font-semibold mb-2">Connect Google</h2>
                  <p className="text-zinc-600 dark:text-zinc-400 text-sm leading-relaxed">
                    Authorize access to your Google Drive to read documents directly on your even G2 glasses.
                  </p>
                </div>

                <div className="space-y-4">
                  <button
                    onClick={loginGoogle}
                    disabled={isLoading}
                    className="w-full h-14 bg-white text-black rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-zinc-200 transition-all active:scale-[0.98] disabled:opacity-50"
                  >
                    <LogIn className="w-5 h-5" />
                    Continue with Google
                  </button>

                  {localDocsButton}

                  {(isConnectable && isEvenHubMode) ? (
                    <button
                      onClick={async () => {
                        if (!bridge) {
                          const b = await connectToBridge();
                          if (b) {
                            setIsLoading(true);
                            setTimeout(async () => {
                              await syncFilesToGlasses();
                              setIsLoading(false);
                            }, 300);
                          }
                        } else if (isGlassesActive) {
                          await closeGlassesApp();
                        } else {
                          await syncFilesToGlasses();
                        }
                      }}
                      disabled={isLoading}
                      className={cn(
                        "w-full h-12 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                        bridge && isGlassesActive
                          ? "bg-red-500/10 text-red-500 border border-red-500/30 hover:bg-red-500/20"
                          : "bg-zinc-100 dark:bg-black/40 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200"
                      )}
                    >
                      <Glasses className="w-4 h-4" />
                      {bridge && isGlassesActive ? "Close Glasses App" : "Sync Glasses"}
                    </button>
                  ) : null}

                  {!clientId && (
                    <button
                      onClick={() => setShowSettings(true)}
                      className="w-full h-12 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 rounded-xl text-xs font-bold uppercase tracking-widest hover:text-black dark:text-white transition-colors"
                    >
                      Update Client ID in Settings
                    </button>
                  )}
                </div>
              </motion.div>
            ) : (
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="space-y-4"
              >
                {/* User Card */}
                <div className="bg-white dark:bg-zinc-900/40 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 p-4 rounded-3xl flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-full border border-zinc-300 dark:border-zinc-700 overflow-hidden bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center">
                      {user.picture ? (
                        <img
                          src={user.picture}
                          className="w-full h-full object-cover"
                          alt="profile"
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display = 'none';
                            (e.target as any).nextSibling.style.display = 'flex';
                          }}
                        />
                      ) : null}
                      <div className={cn("w-full h-full items-center justify-center bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-500", !user.picture ? "flex" : "hidden")}>
                        <LogIn className="w-5 h-5" />
                      </div>
                    </div>
                    <div>
                      <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">{user.name || "User"}</h3>
                      <p className="text-[10px] text-emerald-500 flex items-center gap-1 font-bold uppercase tracking-wider">
                        <CheckCircle2 className="w-3 h-3" /> Authenticated
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={logoutGoogle}
                    className="text-[10px] text-zinc-500 dark:text-zinc-500 hover:text-red-400 uppercase tracking-widest font-bold px-3 py-2"
                  >
                    Logout
                  </button>
                </div>

                {/* Folder Sync Card */}
                <div className="bg-white dark:bg-zinc-900/40 backdrop-blur-xl border border-zinc-200 dark:border-zinc-800 p-6 rounded-3xl space-y-4">

                  <div className="space-y-4">
                    <button
                      onClick={() => openPhoneReader()}
                      disabled={isLoading}
                      className="w-full h-16 bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 rounded-2xl font-bold flex items-center justify-center gap-3 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-all active:scale-[0.98] disabled:opacity-30 shadow-xl"
                    >
                      <Smartphone className="w-6 h-6 text-emerald-400" />
                      Read on Device
                    </button>

                    {localDocsButton}

                    {/* Show glass sync only if probe was successful AND launched from EvenHub/simulator,
                         or if already connected (bridge exists) */}
                    {(isConnectable && isEvenHubMode) ? (
                      <button
                        onClick={async () => {
                          if (!bridge) {
                            const b = await connectToBridge();
                            if (b) {
                              // If connecting succeeded, proceed to sync immediately
                              setIsLoading(true);
                              setTimeout(async () => {
                                await syncFilesToGlasses();
                                setIsLoading(false);
                              }, 300);
                            }
                          } else if (isGlassesActive) {
                            await closeGlassesApp();
                          } else {
                            await syncFilesToGlasses();
                          }
                        }}
                        disabled={isLoading}
                        className={cn(
                          "w-full h-16 rounded-2xl font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.98] shadow-[0_0_20px_rgba(16,185,129,0.2)] disabled:opacity-30 disabled:shadow-none",
                          bridge
                            ? (isGlassesActive ? "bg-red-500 text-white hover:bg-red-400 shadow-[0_0_20px_rgba(239,68,68,0.2)]" : "bg-emerald-500 text-black hover:bg-emerald-400")
                            : "bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-emerald-500 hover:border-emerald-500/50"
                        )}
                      >
                        <Glasses className={cn("w-6 h-6", bridge ? (isGlassesActive ? "text-white" : "text-black") : "text-emerald-500")} />
                        {bridge
                          ? (isGlassesActive ? "Close Glasses App" : "Sync Glasses")
                          : "Detect & Sync Glasses"
                        }
                        <ChevronRight className={cn("w-5 h-5", bridge ? (isGlassesActive ? "text-white/50" : "text-black/50") : "text-emerald-500/50")} />
                      </button>
                    ) : null}

                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {isLoading && (
          <div className="fixed top-0 left-0 w-full h-1 bg-emerald-500 animate-pulse z-[60]" />
        )}
      </div>

      {/* Settings Drawer (Moved outside for better fixed positioning) */}
      <AnimatePresence>
        {showSettings && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowSettings(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[190]"
            />
            <motion.div
              initial={{ opacity: 0, y: "100%" }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: "100%" }}
              className="fixed inset-x-0 bottom-0 z-[200] bg-white dark:bg-[#0a0a0a] border-t border-zinc-200 dark:border-zinc-800 p-8 rounded-t-[32px] shadow-2xl overflow-y-auto max-h-[92vh] safe-bottom no-scrollbar"
            >
              <div className="max-w-md mx-auto">
                <div className="w-12 h-1.5 bg-zinc-100 dark:bg-zinc-800 rounded-full mx-auto mb-8" />
                <div className="flex justify-between items-center mb-6">
                  <h2 className="text-xl font-bold">App Settings</h2>
                  <button onClick={() => setShowSettings(false)} className="text-zinc-600 dark:text-zinc-400 text-sm font-medium">Done</button>
                </div>
                <div className="space-y-4">
                  <div>
                    <label className="text-xs text-zinc-500 dark:text-zinc-500 uppercase tracking-widest font-bold mb-2 block">Google Client ID</label>
                    <input
                      value={clientId}
                      onChange={(e) => setClientId(e.target.value)}
                      placeholder="Enter Client ID from GCP"
                      className="w-full h-12 bg-white dark:bg-black border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 outline-none focus:border-emerald-500/50 transition-all text-black dark:text-white placeholder:text-zinc-700"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-500 dark:text-zinc-500 uppercase tracking-widest font-bold mb-2 block">Google Client Secret</label>
                    <input
                      type="password"
                      value={clientSecret}
                      onChange={(e) => setClientSecret(e.target.value)}
                      placeholder="Enter Client Secret"
                      className="w-full h-12 bg-white dark:bg-black border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 outline-none focus:border-emerald-500/50 transition-all text-black dark:text-white placeholder:text-zinc-700"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-500 dark:text-zinc-500 uppercase tracking-widest font-bold mb-2 block">Google Drive Folder ID</label>
                    <input
                      value={folderId}
                      onChange={(e) => setFolderId(e.target.value)}
                      placeholder="Paste folder ID here"
                      className="w-full h-12 bg-white dark:bg-black border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 outline-none focus:border-emerald-500/50 transition-all text-black dark:text-white placeholder:text-zinc-700"
                    />
                  </div>
                  <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 space-y-4">
                    <div>
                      <label className="text-[10px] text-zinc-500 uppercase tracking-widest font-bold mb-2 block ml-1 italic">
                        My Refresh Token (Copy from here)
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          value={storageGet('g_refresh_token') || ""}
                          readOnly
                          className="w-full h-10 bg-zinc-50 dark:bg-black/40 border border-zinc-200 dark:border-zinc-800 rounded-lg px-4 pr-12 outline-none text-[9px] font-mono text-zinc-400 select-all"
                        />
                        <button
                          onClick={() => {
                            const token = storageGet('g_refresh_token');
                            if (token) {
                              navigator.clipboard.writeText(token);
                              setIsTokenCopied(true);
                              setTimeout(() => setIsTokenCopied(false), 2000);
                              setStatus("Token copied!");
                            }
                          }}
                          className={cn(
                            "absolute right-2 top-1/2 -translate-y-1/2 p-1.5 transition-all duration-200",
                            isTokenCopied ? "text-emerald-500 scale-110" : "text-zinc-400 hover:text-emerald-500"
                          )}
                        >
                          {isTokenCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] text-zinc-500 uppercase tracking-widest font-bold mb-2 block ml-1">
                        Paste Token from another device
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="password"
                          onChange={(e) => {
                            if (e.target.value.length > 20) {
                              storageSet('g_refresh_token', e.target.value);
                              setStatus("Token ready to save");
                            }
                          }}
                          placeholder="Paste here..."
                          className="flex-1 h-12 bg-white dark:bg-black border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 outline-none focus:border-emerald-500/50 transition-all text-[10px] font-mono text-black dark:text-white"
                        />
                        <button
                          onClick={async () => { await flushStorage(); window.location.reload(); }}
                          className="px-4 bg-zinc-100 dark:bg-zinc-800 rounded-xl text-[10px] font-bold uppercase hover:bg-emerald-500 hover:text-black transition-all shadow-sm"
                        >
                          Save & Reload
                        </button>
                      </div>
                    </div>
                    <p className="text-[9px] text-zinc-500 px-1 italic">
                      Note: Useful when standard login is blocked by browser restrictions.
                    </p>
                  </div>
                  <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800">
                    <label className="text-xs text-zinc-500 dark:text-zinc-500 uppercase tracking-widest font-bold mb-3 block mt-2">Cache Mode</label>

                    <button
                      onClick={() => {
                        if (window.confirm('Clear the document cache. \nPerforming this operation may cause the read position in updated documents to no longer point to the correct location. \n\nAre you sure you want to clear it?')) {
                          storageRemove('g_content_cache');
                          setStatus('Cache cleared');
                        }
                      }}
                      className="w-full h-12 bg-white dark:bg-black border border-red-200 dark:border-red-900/50 text-red-500 rounded-xl px-4 font-bold text-[10px] uppercase tracking-widest hover:bg-red-50 dark:hover:bg-red-900/20 transition-all shadow-sm flex items-center justify-center mb-4"
                    >
                      Clear Cache
                    </button>

                    <button
                      onClick={async () => {
                        if (!window.confirm('Clear the dashboard widget text. \nThe widget will show the guide message until you read on your glasses again. \n\nAre you sure you want to clear it?')) return;
                        const b = bridge ?? await connectToBridge();
                        if (!b) {
                          setStatus('Widget text clear needs the Even app bridge');
                          return;
                        }
                        try {
                          // 空にするのではなく案内文を書き戻す
                          await saveWidgetTexts(b, buildWidgetNoticeTexts());
                          setStatus('Widget text cleared');
                        } catch (e) {
                          handleError(e, "Failed to clear widget text");
                        }
                      }}
                      className="w-full h-12 bg-white dark:bg-black border border-red-200 dark:border-red-900/50 text-red-500 rounded-xl px-4 font-bold text-[10px] uppercase tracking-widest hover:bg-red-50 dark:hover:bg-red-900/20 transition-all shadow-sm flex items-center justify-center mb-4"
                    >
                      Clear Widget Text
                    </button>

                    <div className="flex items-center justify-between p-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl">
                      <div className="space-y-0.5">
                        <span className="text-sm font-bold">{isCacheEnabled ? "Cache Documents" : "No Cache Mode"}</span>
                        <p className="text-[10px] text-zinc-500">Enable/Disable Google Docs caching.</p>
                      </div>
                      <button
                        onClick={() => {
                          const next = !isCacheEnabled;
                          setIsCacheEnabled(next);
                          storageSet('g_cache_enabled', next.toString());
                        }}
                        className={cn(
                          "w-12 h-6 rounded-full transition-all relative flex items-center px-1",
                          isCacheEnabled ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-700"
                        )}
                      >
                        <div className={cn(
                          "w-4 h-4 bg-white rounded-full transition-all shadow-sm",
                          isCacheEnabled ? "translate-x-6" : "translate-x-0"
                        )} />
                      </button>
                    </div>
                    {!isCacheEnabled && (
                      <p className="text-[10px] text-red-500/80 mt-2 px-1 leading-relaxed">
                        * If you select "No Cache", it will take more time for communication because you always get the latest state of Google Drive. Also, reading position is saved but by default it starts from the beginning of the file. You can enable the "Resume Reading Prompt" setting below to choose whether to resume from your last position. The file list will also always retrieve the most up-to-date information.
                      </p>
                    )}
                  </div>
                  <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800">
                    <label className="text-xs text-zinc-500 dark:text-zinc-500 uppercase tracking-widest font-bold mb-3 block mt-2">Sort by Recent</label>
                    <div className="flex items-center justify-between p-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl">
                      <div className="space-y-0.5">
                        <span className="text-sm font-bold">{isSortByRecent ? "Most Recently Used" : "File Name"}</span>
                        <p className="text-[10px] text-zinc-500">Sort document list by most recently used.</p>
                      </div>
                      <button
                        onClick={() => {
                          // グラス側一覧・メニューラベルへも連動させる
                          void applySortByRecent(!isSortByRecent);
                        }}
                        className={cn(
                          "w-12 h-6 rounded-full transition-all relative flex items-center px-1",
                          isSortByRecent ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-700"
                        )}
                      >
                        <div className={cn(
                          "w-4 h-4 bg-white rounded-full transition-all shadow-sm",
                          isSortByRecent ? "translate-x-6" : "translate-x-0"
                        )} />
                      </button>
                    </div>
                    {isSortByRecent && (
                      <p className="text-[10px] text-emerald-500/80 mt-2 px-1 leading-relaxed">
                        * Documents are sorted using Google Drive's recency timestamp (most recently used first).
                      </p>
                    )}
                    {!isSortByRecent && (
                      <p className="text-[10px] text-zinc-500/80 mt-2 px-1 leading-relaxed">
                        * Documents are sorted alphabetically by file name.
                      </p>
                    )}
                  </div>
                  <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800">
                    <label className="text-xs text-zinc-500 dark:text-zinc-500 uppercase tracking-widest font-bold mb-3 block mt-2">Resume Reading Prompt</label>
                    <div className="flex items-center justify-between p-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl">
                      <div className="space-y-0.5">
                        <span className="text-sm font-bold">{isResumeReadingEnabled ? "Prompt Enabled" : "Prompt Disabled"}</span>
                        <p className="text-[10px] text-zinc-500">Ask whether to resume from last position.</p>
                      </div>
                      <button
                        onClick={() => {
                          const next = !isResumeReadingEnabled;
                          setIsResumeReadingEnabled(next);
                          storageSet('g_resume_reading', next.toString());
                        }}
                        className={cn(
                          "w-12 h-6 rounded-full transition-all relative flex items-center px-1",
                          isResumeReadingEnabled ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-700"
                        )}
                      >
                        <div className={cn(
                          "w-4 h-4 bg-white rounded-full transition-all shadow-sm",
                          isResumeReadingEnabled ? "translate-x-6" : "translate-x-0"
                        )} />
                      </button>
                    </div>
                    {isResumeReadingEnabled && (
                      <p className="text-[10px] text-emerald-500/80 mt-2 px-1 leading-relaxed">
                        * Before opening a document, you will be asked whether to resume from your last reading position or start from the beginning.
                      </p>
                    )}
                    {!isResumeReadingEnabled && (
                      <p className="text-[10px] text-zinc-500/80 mt-2 px-1 leading-relaxed">
                        * Documents will open using the default behavior (resume in Cache mode, start from beginning in No Cache mode).
                      </p>
                    )}
                  </div>
                  <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800">
                    <label className="text-xs text-zinc-500 dark:text-zinc-500 uppercase tracking-widest font-bold mb-3 block mt-2">Verbatim Mode</label>
                    <div className="flex items-center justify-between p-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl">
                      <div className="space-y-0.5">
                        <span className="text-sm font-bold">{isVerbatimMode ? "Verbatim (Docs API)" : "Standard (Drive API)"}</span>
                        <p className="text-[10px] text-zinc-500">Preserve full-width spaces for grid layout.</p>
                      </div>
                      <button
                        onClick={() => {
                          const next = !isVerbatimMode;
                          setIsVerbatimMode(next);
                          storageSet('g_verbatim_mode', next.toString());
                        }}
                        className={cn(
                          "w-12 h-6 rounded-full transition-all relative flex items-center px-1",
                          isVerbatimMode ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-700"
                        )}
                      >
                        <div className={cn(
                          "w-4 h-4 bg-white rounded-full transition-all shadow-sm",
                          isVerbatimMode ? "translate-x-6" : "translate-x-0"
                        )} />
                      </button>
                    </div>
                    {isVerbatimMode && (
                      <p className="text-[10px] text-emerald-500/80 mt-2 px-1 leading-relaxed">
                        * Verbatim mode uses the Google Docs API to retrieve content without abbreviation. Full-width spaces and line breaks are preserved as-is. Ideal for grid layouts on glasses.
                      </p>
                    )}
                    {!isVerbatimMode && (
                      <p className="text-[10px] text-zinc-500/80 mt-2 px-1 leading-relaxed">
                        * Standard mode uses the Drive API. Some characters (full-width spaces, etc.) may be abbreviated.
                      </p>
                    )}
                  </div>

                  <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800">
                    <label className="text-xs text-zinc-500 dark:text-zinc-500 uppercase tracking-widest font-bold mb-3 block mt-2">Enable Auto Mode</label>
                    <div className="flex items-center justify-between p-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl">
                      <div className="space-y-0.5">
                        <span className="text-sm font-bold">{isAutoAllowed ? "Auto Mode Allowed" : "Manual Mode (Locked)"}</span>
                        <p className="text-[10px] text-zinc-500">Enabling Auto Mode increases battery consumption.</p>
                      </div>
                      <button
                        onClick={() => {
                          const next = !isAutoAllowed;
                          setIsAutoAllowed(next);
                          if (!next) {
                            setIsAutoEnabled(false);
                            storageSet('g_auto_enabled', 'false');
                          }
                        }}
                        className={cn(
                          "w-12 h-6 rounded-full transition-all relative flex items-center px-1",
                          isAutoAllowed ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-700"
                        )}
                      >
                        <div className={cn(
                          "w-4 h-4 bg-white rounded-full transition-all shadow-sm",
                          isAutoAllowed ? "translate-x-6" : "translate-x-0"
                        )} />
                      </button>
                    </div>
                    {isAutoAllowed && (
                      <p className="text-[10px] text-emerald-500/80 mt-2 px-1 leading-relaxed">
                        * Please enable auto-scroll on the glasses while the phone screen is active. It will continue working even if you lock the screen afterward.
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="text-xs text-zinc-500 dark:text-zinc-500 uppercase tracking-widest font-bold mb-3 block">Auto Scroll Speed</label>
                    <div className="grid grid-cols-3 gap-3">
                      {[10, 20, 30].map((s) => (
                        <button
                          key={s}
                          onClick={() => setScrollSpeed(s)}
                          className={cn(
                            "h-12 rounded-xl text-xs font-bold transition-all",
                            scrollSpeed === s
                              ? "bg-emerald-500 text-black shadow-[0_0_15px_rgba(16,185,129,0.3)]"
                              : "bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400"
                          )}
                        >
                          {s}s
                        </button>
                      ))}
                    </div>
                    <p className="text-[10px] text-zinc-500 dark:text-zinc-500 mt-2 px-1">
                      Speed applied next time you open a document.
                    </p>
                  </div>

                  <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800">
                    <label className="text-xs text-zinc-500 dark:text-zinc-500 uppercase tracking-widest font-bold mb-3 block mt-2">Color Theme</label>
                    <div className="grid grid-cols-3 gap-3">
                      {['system', 'light', 'dark'].map((t) => (
                        <button
                          key={t}
                          onClick={() => setTheme(t as any)}
                          className={cn(
                            "h-12 rounded-xl text-xs font-bold uppercase transition-all",
                            theme === t
                              ? "bg-emerald-500 text-black shadow-[0_0_15px_rgba(16,185,129,0.3)]"
                              : "bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400"
                          )}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Help Drawer */}
      <AnimatePresence>
        {showHelp && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowHelp(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[290]"
            />
            <motion.div
              initial={{ opacity: 0, y: "100%" }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: "100%" }}
              onClick={(e) => e.stopPropagation()}
              className="fixed inset-x-0 bottom-0 z-[300] bg-white dark:bg-[#0a0a0a] border-t border-zinc-200 dark:border-zinc-800 p-8 rounded-t-[32px] shadow-2xl overflow-y-auto overflow-x-hidden max-h-[92vh] safe-bottom no-scrollbar"
            >
              <div className="max-w-md mx-auto">
                <div className="w-12 h-1.5 bg-zinc-100 dark:bg-zinc-800 rounded-full mx-auto mb-8" />
                <div className="flex justify-between items-center mb-6">
                  <h2 className="text-xl font-bold">Help & Guide</h2>
                  <button onClick={() => setShowHelp(false)} className="text-zinc-600 dark:text-zinc-400 text-sm font-medium">Close</button>
                </div>
                <div className="readme-content no-scrollbar help-content px-1">
                  {isHelpLoading ? (
                    <div className="flex flex-col items-center justify-center py-20 gap-4 text-zinc-500">
                      <RefreshCw className="w-8 h-8 animate-spin" />
                      <p className="text-[10px] uppercase tracking-widest font-black">Loading README...</p>
                    </div>
                  ) : (
                    <div
                      onClick={handleHelpClick}
                      dangerouslySetInnerHTML={{ __html: helpContent }}
                    />
                  )}
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Phone Reader Overlay */}
      <AnimatePresence>
        {isPhoneReaderOpen && (
          <MobileReader
            files={currentFiles}
            source={docSource}
            initialScrollSpeed={scrollSpeed}
            isAutoEnabled={isAutoEnabled}
            isAutoAllowed={isAutoAllowed}
            isCacheEnabled={isCacheEnabled}
            isResumeReadingEnabled={isResumeReadingEnabled}
            onAutoModeChange={(mode: boolean) => setIsAutoEnabled(mode)}
            onClose={() => setIsPhoneReaderOpen(false)}
            onFetch={fetchDocument}
            onDownloadFetch={fetchDocumentForDownload}
            isEvenApp={!!bridge}
            onToggleSource={toggleDocSource}
            isSortByRecent={isSortByRecent}
            onToggleSort={toggleSortByRecent}
            onAddLocalDoc={async (file: File) => {
              const decoded = await decodeTextFile(file);
              const result = await addLocalDoc(decoded.name, decoded.text);
              const docs = refreshLocalDocs();
              await syncGlassesList(docs, 'local', result.meta.id);
              return result;
            }}
            onCreateLocalDoc={async (name: string, text: string) => {
              const result = await addLocalDoc(name, text);
              const docs = refreshLocalDocs();
              // 新規文書をグラス側でも選択した状態にする（並び順に依らない）
              await syncGlassesList(docs, 'local', result.meta.id);
              return result;
            }}
            onDeleteLocalDoc={async (id: string) => {
              const selectedFileId = glassesListPageRef.current?.getSelectedFileId();
              await deleteLocalDoc(id);
              const docs = refreshLocalDocs();
              // グラスの選択位置はIDで維持する（削除した文書なら最終ファイルへ寄せる）
              await syncGlassesList(docs, 'local',
                selectedFileId && docs.some(d => d.id === selectedFileId) ? selectedFileId : undefined);
            }}
            onUpdateLocalDoc={async (id: string, name: string, text: string) => {
              const selectedFileId = glassesListPageRef.current?.getSelectedFileId();
              const result = await updateLocalDoc(id, name, text);
              const docs = refreshLocalDocs();
              // 編集で最近順の先頭へ跳んでも、グラスの選択位置はIDで維持する
              await syncGlassesList(docs, 'local',
                selectedFileId && docs.some(d => d.id === selectedFileId) ? selectedFileId : id);
              return result;
            }}
            onUpdateProgress={() => setStatus("Updated Progress")}
            handleError={handleError}
            onRefreshFiles={async () => {
              if (docSourceRef.current === 'local') {
                refreshLocalDocs();
              } else if (!isCacheEnabled) {
                await fetchCloudFiles();
              }
            }}
          />
        )}
      </AnimatePresence>

      {/* Footer Branding */}
      <footer className="relative z-10 text-center py-12 opacity-30 select-none grayscale hover:grayscale-0 transition-all">
        <p className="text-[10px] font-bold tracking-[0.3em] uppercase">Docs Reader for EvenHub</p>
      </footer>
    </div >
  );
}

// --- Mobile Reader Component ---
function MobileReader({ files, source, onClose, onFetch, onDownloadFetch, isEvenApp, onToggleSource, isSortByRecent, onToggleSort, onAddLocalDoc, onCreateLocalDoc, onDeleteLocalDoc, onUpdateLocalDoc, initialScrollSpeed, isAutoEnabled, isAutoAllowed, isCacheEnabled, isResumeReadingEnabled, onUpdateProgress, handleError, onRefreshFiles, onAutoModeChange }: any) {
  const [viewMode, setViewMode] = useState<'list' | 'reader'>(() => {
    const lastPageType = storageGet('g_last_page_type');
    const lastId = getLastFileId(source);
    const canRestore = lastPageType === 'reader' && files.some((f: any) => f.id === lastId);
    return canRestore ? 'reader' : 'list';
  });

  const [currentIdx, setCurrentIdx] = useState(() => {
    const lastId = getLastFileId(source);
    const idx = files.findIndex((f: any) => f.id === lastId);
    return idx !== -1 ? idx : 0;
  });
  const [isUploading, setIsUploading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [pendingDownload, setPendingDownload] = useState<{ filename: string; text: string } | null>(null);
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);
  const [editingDoc, setEditingDoc] = useState<{ meta: LocalDocMeta; text: string } | null>(null);
  const [isCreatingLocalDoc, setIsCreatingLocalDoc] = useState(false);
  const pendingSelectIdRef = React.useRef<string | null>(null);
  const pendingDeleteIdxRef = React.useRef<number | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const prevSourceRef = React.useRef(source);
  const expectNewLocalDocRef = React.useRef(false);
  const knownLocalDocIdsRef = React.useRef<Set<string> | null>(null);

  // グラス側で表示対象が切り替わったら、一覧表示へ戻して選択を合わせる
  useEffect(() => {
    if (prevSourceRef.current === source) return;
    prevSourceRef.current = source;
    setOpenSwipeId(null);
    setViewMode('list');
    const lastId = getLastFileId(source);
    const idx = files.findIndex((f: any) => f.id === lastId);
    setCurrentIdx(idx !== -1 ? idx : 0);
  }, [source, files]);

  // アップロード／新規作成直後は新規ドキュメントを選択し、編集後はIDで選択を追従させ、
  // 削除後は同じ位置の次文書（末尾なら1つ前）を選択する
  useEffect(() => {
    if (pendingSelectIdRef.current) {
      const idx = files.findIndex((f: any) => f.id === pendingSelectIdRef.current);
      if (idx !== -1) {
        pendingSelectIdRef.current = null;
        setCurrentIdx(idx);
        setTimeout(() => selectedRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);
        return;
      }
    }
    if (pendingDeleteIdxRef.current !== null && source === 'local') {
      const idx = pendingDeleteIdxRef.current;
      pendingDeleteIdxRef.current = null;
      setCurrentIdx(Math.max(0, Math.min(idx, files.length - 1)));
      return;
    }
    if (knownLocalDocIdsRef.current && source === 'local') {
      const createdIdx = files.findIndex((f: any) => !knownLocalDocIdsRef.current?.has(f.id));
      if (createdIdx !== -1) {
        knownLocalDocIdsRef.current = null;
        setCurrentIdx(createdIdx);
        setTimeout(() => selectedRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);
        return;
      }
    }
    if (expectNewLocalDocRef.current && source === 'local' && files.length > 0) {
      expectNewLocalDocRef.current = false;
      let newestIdx = 0;
      files.forEach((f: any, i: number) => {
        if ((f.updatedAt ?? 0) > (files[newestIdx].updatedAt ?? 0)) newestIdx = i;
      });
      setCurrentIdx(newestIdx);
      setTimeout(() => selectedRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);
    } else if (currentIdx >= files.length) {
      setCurrentIdx(Math.max(0, files.length - 1));
    }
  }, [files, source]);

  const [content, setContent] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isAuto, setIsAuto] = useState(isAutoEnabled && isAutoAllowed);
  const [timeLeft, setTimeLeft] = useState(initialScrollSpeed);
  const [currentRatio, setCurrentRatio] = useState<number | undefined>(undefined);

  // Sync internal state with prop changes (e.g. from glasses)
  useEffect(() => {
    setIsAuto(isAutoEnabled && isAutoAllowed);
  }, [isAutoEnabled, isAutoAllowed]);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const selectedRef = React.useRef<HTMLDivElement>(null);
  const isJumpingRef = React.useRef(false);
  const resumeChoiceRef = React.useRef<boolean | undefined>(undefined);

  // Load content
  const loadFile = async (idx: number, scrollType: 'top' | 'bottom' | 'ratio' = 'ratio') => {
    setIsLoading(true);
    isJumpingRef.current = true;
    try {
      const file = files[idx];
      if (!file) {
        setViewMode('list');
        return;
      }
      const text = await onFetch(file);
      setContent(text);
      setCurrentIdx(idx);
      recordLastFile(file.id);
      storageSet('g_last_page_type', 'reader');
      onUpdateProgress();

      setTimeout(() => {
        if (!scrollRef.current) return;
        // Use rAF to ensure browser has completed layout/paint after content render
        requestAnimationFrame(() => {
          // console.log(`[App] rAF scrollType:${scrollType}, isJumpingRef.current:${isJumpingRef.current}, resumeChoiceRef.current:${resumeChoiceRef.current}`);
          if (!scrollRef.current) return;
          const { scrollHeight, clientHeight } = scrollRef.current;
          if (scrollType === 'top') {
            scrollRef.current.scrollTop = 0;
          } else if (scrollType === 'bottom') {
            scrollRef.current.scrollTop = scrollHeight - clientHeight;
          } else {
            const positions = JSON.parse(storageGet('g_reading_positions') || '{}');
            let ratio: number;
            if (resumeChoiceRef.current === false) {
              ratio = 0; // User chose "No" in resume dialog
            } else if (resumeChoiceRef.current === true || isCacheEnabled || source === 'local') {
              ratio = positions[file.id] || 0;
            } else {
              ratio = 0;
            }
            setCurrentRatio(ratio);
            // Compensate for layout differences: scroll to (ratio * depth) - half screen
            const targetScroll = ratio * (scrollHeight - clientHeight);
            scrollRef.current.scrollTop = Math.max(0, targetScroll - (clientHeight * 0.5));
          }
          // Wait longer for heavy text layouts to finish settling before unlocking the scroll listener
          setTimeout(() => {
            isJumpingRef.current = false;
            resumeChoiceRef.current = undefined; // Reset after use
          }, 800);
        });
      }, 150);
    } catch (err) {
      handleError(err, "Failed to load document");
      isJumpingRef.current = false;
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setSimulatorBannerVisible(false);
    if (viewMode === 'reader' && files.length === 0) {
      setViewMode('list');
    } else if (viewMode === 'reader') {
      // On initial restore from saved reader state, check if resume reading prompt should be shown
      if (isResumeReadingEnabled && resumeChoiceRef.current === undefined) {
        const positions = JSON.parse(storageGet('g_reading_positions') || '{}');
        const file = files[currentIdx];
        const savedRatio = file ? positions[file.id] : undefined;
        if (savedRatio !== undefined && savedRatio > 0.001) {
          const resume = window.confirm("Resume from where you left off?");
          resumeChoiceRef.current = resume;
        }
      }
      loadFile(currentIdx);
    } else {
      // List view: scroll selected into view
      setTimeout(() => {
        selectedRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 300);
    }
    return () => setSimulatorBannerVisible(true);
  }, [viewMode]);

  useEffect(() => {
    if (!isAuto || isLoading || viewMode !== 'reader') return;
    const timer = setInterval(() => {
      setTimeLeft((prev: number) => {
        if (prev <= 1) {
          if (scrollRef.current) {
            const { scrollTop, scrollHeight, clientHeight } = scrollRef.current;
            if (scrollTop + clientHeight < scrollHeight - 5) {
              scrollRef.current.scrollBy({ top: clientHeight * 0.8, behavior: 'smooth' });
              return initialScrollSpeed;
            } else if (files.length > 0) {
              const nextIdx = (currentIdx + 1) % files.length;
              loadFile(nextIdx, 'top');
              return initialScrollSpeed;
            } else {
              return initialScrollSpeed;
            }
          }
          return initialScrollSpeed;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isAuto, isLoading, files.length, initialScrollSpeed, currentIdx, viewMode]);

  const onScroll = () => {
    if (!scrollRef.current || isLoading || viewMode !== 'reader' || isJumpingRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scrollRef.current;
    if (scrollHeight <= clientHeight + 10) return; // Wait for layout to expand
    const file = files[currentIdx];
    if (!file) return;
    const ratio = scrollTop / (scrollHeight - clientHeight || 1);
    setCurrentRatio(ratio);

    // Throttle localStorage writes minimally to save I/O if needed, but for now we write directly
    const pos = JSON.parse(storageGet('g_reading_positions') || '{}');
    pos[file.id] = ratio;
    storageSet('g_reading_positions', JSON.stringify(pos));
    onUpdateProgress();
  };

  const handleNextFile = () => {
    if (isLoading || files.length === 0) return;
    const nextIdx = (currentIdx + 1) % files.length;
    loadFile(nextIdx, 'top');
  };

  const handlePrevFile = () => {
    if (isLoading || files.length === 0) return;
    const prevIdx = (currentIdx - 1 + files.length) % files.length;
    loadFile(prevIdx, 'bottom');
  };

  const handleUploadLocalDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploading(true);
    expectNewLocalDocRef.current = true;
    try {
      const result = await onAddLocalDoc(file);
      if (result?.warning) alert(result.warning);
    } catch (err: any) {
      expectNewLocalDocRef.current = false;
      alert(err?.message || "Failed to add the document. / ドキュメントを追加できませんでした。");
    } finally {
      setIsUploading(false);
    }
  };

  const handleCreateLocalDoc = () => {
    setOpenSwipeId(null);
    setIsCreatingLocalDoc(true);
  };

  const handleToggleSort = async () => {
    setOpenSwipeId(null);
    // 並び替え後も選択中ファイルをIDで維持する（クラウド再取得でも同じ）
    const selectedId = files[currentIdx]?.id as string | undefined;
    pendingSelectIdRef.current = selectedId ?? null;
    try {
      await onToggleSort();
    } finally {
      if (selectedId) {
        // 再取得に失敗して一覧が変わらなかった場合に備え、古い指定を残さない
        setTimeout(() => {
          if (pendingSelectIdRef.current === selectedId) pendingSelectIdRef.current = null;
        }, 1000);
      }
    }
  };

  const handleDeleteLocalDoc = async (file: any, idx: number) => {
    setOpenSwipeId(null);
    // フルスワイプでも常に確認する（端末内だけの唯一のコピーのため）
    if (!window.confirm(`Delete "${file.name}"? This cannot be undone.\n「${file.name}」を削除しますか？この操作は取り消せません。`)) return;
    pendingDeleteIdxRef.current = idx;
    try {
      await onDeleteLocalDoc(file.id);
    } catch (err: any) {
      pendingDeleteIdxRef.current = null;
      alert(err?.message || "Failed to delete the document. / ドキュメントを削除できませんでした。");
    }
  };

  const handleEditLocalDoc = (file: any) => {
    setOpenSwipeId(null);
    const text = getLocalDocContent(file.id);
    if (text === null) {
      // 索引と本文が食い違う場合は、空の編集画面で上書きさせない
      alert("Local document text was not found, so it cannot be edited. / アプリ内ドキュメントの本文が見つからないため編集できません。");
      return;
    }
    setEditingDoc({ meta: file, text });
  };

  // 保存できない環境では本文全体をコピーし、ダイアログで知らせる
  const copyAsFallback = async (text: string) => {
    const copied = await copyTextToClipboard(text);
    if (copied) {
      alert("Download failed in this browser. The full text has been copied to the clipboard instead.\nダウンロードに失敗した。代替として本文全体をコピーしておきました。");
    } else {
      alert("Download failed in this browser, and copying the text also failed. Please open this app in a regular browser or the standalone PWA to save the file.\nダウンロードに失敗し、本文のコピーもできませんでした。通常のブラウザか単体PWAで開いて保存してください。");
    }
  };

  const saveDownloadedText = async (filename: string, text: string) => {
    // Evenアプリ内ブラウザではblobダウンロードが効かない／遷移する可能性があるため、
    // 共有できなければコピーへ落とす
    const result = await saveTextFile(filename, text, { allowBlobDownload: !isEvenApp });
    if (result === 'downloaded' || result === 'shared' || result === 'cancelled') return;
    if (result === 'needs-confirm') {
      // 共有シートはユーザー操作直後でないと開けないため、確認画面で再タップしてもらう
      setPendingDownload({ filename, text });
      return;
    }
    await copyAsFallback(text);
  };

  const handleDownload = async (file: any) => {
    if (downloadingId) return;
    setOpenSwipeId(null);
    setDownloadingId(file.id);
    try {
      let text: string;
      try {
        text = await onDownloadFetch(file);
      } catch (err: any) {
        if (typeof err?.cachedText === 'string') {
          const useCache = window.confirm(
            `${err.message}\n\nThe latest text could not be fetched. Save the cached version instead? It may be out of date.\n最新本文を取得できませんでした。キャッシュ版（古い可能性があります）を保存しますか？`);
          if (!useCache) return;
          text = err.cachedText;
        } else {
          alert(err?.message || "Failed to fetch the document. / ドキュメントを取得できませんでした。");
          return;
        }
      }
      await saveDownloadedText(downloadFileName(file.name), text);
    } finally {
      setDownloadingId(null);
    }
  };

  if (viewMode === 'list') {
    const positions = JSON.parse(storageGet('g_reading_positions') || '{}');
    return (
      <>
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        className="fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-2xl z-[100] bg-zinc-50 dark:bg-[#050505] flex flex-col font-['Noto_Sans_JP'] border-x border-zinc-200 dark:border-zinc-900 shadow-2xl"
        style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="p-4 bg-zinc-100 dark:bg-zinc-800/80 border-b border-zinc-200 dark:border-zinc-700 flex items-center justify-between shadow-sm relative z-10 backdrop-blur-xl">
          <div className="flex items-center gap-4">
            <button
              onClick={async () => {
                onClose();
              }}
              className="p-1 -ml-1 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h2 className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              {source === 'local' ? 'Local Documents' : 'Document List'}
            </h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={handleToggleSort}
              title={isSortByRecent
                ? 'Sort by name / 名前順で並べる'
                : 'Sort by recent / 最近順で並べる'}
              aria-label={isSortByRecent ? 'Sort by name' : 'Sort by recent'}
              className="p-2 text-emerald-500 hover:text-emerald-400 transition-colors"
            >
              {isSortByRecent
                ? <ArrowDownAZ className="w-5 h-5" />
                : <Clock className="w-5 h-5" />}
            </button>
            <button
              onClick={async () => { setOpenSwipeId(null); await onToggleSource(); }}
              title={source === 'local'
                ? 'Show Google Drive documents / Googleドライブのドキュメントを表示'
                : 'Show local documents / アプリ内ドキュメントを表示'}
              aria-label={source === 'local' ? 'Show Google Drive documents' : 'Show local documents'}
              className="p-2 -mr-1 text-emerald-500 hover:text-emerald-400 transition-colors"
            >
              {source === 'local'
                ? <Cloud className="w-5 h-5" />
                : <Smartphone className="w-5 h-5" />}
            </button>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".txt,.md,.markdown,text/plain,text/markdown"
          className="hidden"
          onChange={handleUploadLocalDoc}
        />

        <div className="flex-1 overflow-y-auto p-4 space-y-2 no-scrollbar max-w-2xl mx-auto w-full" onScroll={() => { if (openSwipeId) setOpenSwipeId(null); }}>
          {source === 'local' && (
            <div className="flex gap-2">
              <button
                onClick={handleCreateLocalDoc}
                disabled={isUploading}
                title="Create a new text document / テキストを新規作成"
                aria-label="New text document"
                className="flex-1 min-w-0 p-4 rounded-xl flex items-center justify-center gap-1.5 border border-dashed border-emerald-500/50 text-emerald-500 font-bold whitespace-nowrap transition-all active:scale-[0.98] disabled:opacity-50"
              >
                <Plus className="w-5 h-5 shrink-0" />
                <span className="whitespace-nowrap">New</span>
              </button>
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                title="Upload a text file / テキストファイルをアップロード"
                aria-label="Upload text file"
                className="flex-1 min-w-0 p-4 rounded-xl flex items-center justify-center gap-1.5 border border-dashed border-emerald-500/50 text-emerald-500 font-bold whitespace-nowrap transition-all active:scale-[0.98] disabled:opacity-50"
              >
                {isUploading
                  ? <RefreshCw className="w-5 h-5 shrink-0 animate-spin" />
                  : <Plus className="w-5 h-5 shrink-0" />}
                <span className="whitespace-nowrap">Upload</span>
              </button>
            </div>
          )}

          {source === 'local' && files.length > 0 && (
            <p className="text-center text-[11px] text-zinc-500 dark:text-zinc-400 pb-1">
              Swipe right to edit / left to delete・右スワイプで編集、左スワイプで削除
            </p>
          )}

          {files.length === 0 && (
            <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
              {source === 'local' ? (
                <>
                  No local documents yet.<br />
                  Create one with + New, or add a text file with + Upload above.<br />
                  <span className="text-xs">アプリ内ドキュメントがありません。上の「+ New」で新規作成するか、「+ Upload」でテキストファイルを追加してください。</span>
                </>
              ) : (
                <>No documents in this folder.</>
              )}
            </div>
          )}

          {files.map((file: any, idx: number) => {
            const ratio = positions[file.id];
            const cardContent = (
              <>
                <div className="flex items-center gap-3 overflow-hidden text-left flex-1 min-w-0 pr-4">
                  <FileText className={cn("w-5 h-5 flex-shrink-0", currentIdx === idx ? "text-emerald-400" : "text-zinc-500 dark:text-zinc-500")} />
                  <span className={cn("font-bold truncate", currentIdx === idx ? "text-emerald-400" : "text-zinc-800 dark:text-zinc-300")}>{file.name}</span>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {currentIdx === idx && ratio !== undefined && (source === 'local' || isCacheEnabled || isResumeReadingEnabled) && (
                    <span className="text-[10px] text-zinc-600 dark:text-zinc-300 font-bold tracking-wider bg-zinc-200 dark:bg-zinc-700/80 px-2 py-1 rounded-md border border-zinc-300 dark:border-zinc-600">
                      {(ratio * 100).toFixed(1)}%
                    </span>
                  )}
                  <ChevronRight className="w-4 h-4 text-zinc-700" />
                  <button
                    type="button"
                    disabled={downloadingId === file.id}
                    title={`Download ${file.name} as .txt / .txtでダウンロード`}
                    aria-label={`Download ${file.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDownload(file);
                    }}
                    className="p-1.5 -mr-1.5 text-emerald-500 hover:text-emerald-400 transition-colors disabled:opacity-50"
                  >
                    {downloadingId === file.id
                      ? <RefreshCw className="w-5 h-5 animate-spin" />
                      : <Download className="w-5 h-5" />}
                  </button>
                </div>
              </>
            );
            const openFile = async () => {
              setOpenSwipeId(null);
              // Check if Resume Reading prompt should be shown
              if (isResumeReadingEnabled) {
                const pos = JSON.parse(storageGet('g_reading_positions') || '{}');
                const savedRatio = pos[files[idx].id];
                if (savedRatio !== undefined && savedRatio > 0.001) {
                  const resume = window.confirm("Resume from where you left off?");
                  resumeChoiceRef.current = resume;
                } else {
                  resumeChoiceRef.current = undefined;
                }
              } else {
                resumeChoiceRef.current = undefined;
              }
              setCurrentIdx(idx);
              setViewMode('reader');
            };
            const cardClassName = cn(
              "p-4 rounded-xl flex items-center justify-between transition-all active:scale-[0.98]",
              currentIdx === idx ? "bg-emerald-500/10 border border-emerald-500/30" : "bg-white dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800"
            );

            if (source === 'local') {
              return (
                <LocalDocCard
                  key={file.id}
                  file={file}
                  selected={currentIdx === idx}
                  ratio={currentIdx === idx ? ratio : undefined}
                  isOpen={openSwipeId === file.id}
                  onOpenChange={(open) => setOpenSwipeId(open ? file.id : null)}
                  onOpenFile={openFile}
                  onEdit={() => handleEditLocalDoc(file)}
                  onDelete={() => handleDeleteLocalDoc(file, idx)}
                  onDownload={() => handleDownload(file)}
                  downloading={downloadingId === file.id}
                  selectedRef={currentIdx === idx ? selectedRef : undefined}
                />
              );
            }

            return (
              <div
                key={file.id}
                role="button"
                tabIndex={0}
                aria-label={file.name}
                ref={currentIdx === idx ? selectedRef : null}
                onClick={openFile}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openFile();
                  }
                }}
                className={cn(cardClassName, "w-full cursor-pointer")}
              >
                {cardContent}
              </div>
            );
          })}
        </div>
        <div className="p-4 bg-white dark:bg-zinc-950 border-t border-zinc-200 dark:border-zinc-900 text-center text-[10px] text-zinc-600 font-bold uppercase tracking-widest">
          {files.length} Documents {source === 'local' ? '(Local)' : '(Google Drive)'}
        </div>
      </motion.div>

      <AnimatePresence>
        {isCreatingLocalDoc && (
          <LocalDocEditor
            doc={null}
            initialText=""
            otherTotalChars={files.reduce((sum: number, f: any) => sum + (f.chars ?? 0), 0)}
            onSave={async (name: string, text: string) => {
              knownLocalDocIdsRef.current = new Set(files.map((f: any) => f.id));
              try {
                const result = await onCreateLocalDoc(name, text);
                return result?.warning ?? null;
              } catch (err) {
                knownLocalDocIdsRef.current = null;
                throw err;
              }
            }}
            onClose={() => setIsCreatingLocalDoc(false)}
          />
        )}
        {editingDoc && (
          <LocalDocEditor
            doc={editingDoc.meta}
            initialText={editingDoc.text}
            otherTotalChars={files.reduce((sum: number, f: any) => sum + (f.id === editingDoc.meta.id ? 0 : (f.chars ?? 0)), 0)}
            onSave={async (name: string, text: string) => {
              pendingSelectIdRef.current = editingDoc.meta.id;
              try {
                const result = await onUpdateLocalDoc(editingDoc.meta.id, name, text);
                return result?.warning ?? null;
              } catch (err) {
                pendingSelectIdRef.current = null;
                throw err;
              }
            }}
            onClose={() => setEditingDoc(null)}
          />
        )}
      </AnimatePresence>

      {pendingDownload && (
        <div className="fixed inset-0 z-[200] bg-black/60 flex items-center justify-center p-6">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 shadow-2xl">
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 break-all">{pendingDownload.filename}</h3>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Tap Save to open the share sheet and save the file.<br />
              「Save」をタップすると共有シートが開きます。「ファイルに保存」から保存してください。
            </p>
            <div className="mt-5 flex gap-2">
              <button
                onClick={() => setPendingDownload(null)}
                className="flex-1 p-3 rounded-xl border border-zinc-300 dark:border-zinc-700 font-bold text-zinc-700 dark:text-zinc-300"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  const pending = pendingDownload;
                  setPendingDownload(null);
                  await saveDownloadedText(pending.filename, pending.text);
                }}
                className="flex-1 p-3 rounded-xl bg-emerald-500 font-bold text-white"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
      </>
    );
  }

  return (
    <motion.div
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      className="fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-2xl z-[100] bg-zinc-50 dark:bg-[#050505] flex flex-col font-['Noto_Sans_JP'] border-x border-zinc-200 dark:border-zinc-900 shadow-2xl"
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="p-4 flex items-center justify-between gap-3 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/80 backdrop-blur-md">
        <div className="flex items-center gap-3 overflow-hidden flex-1 min-w-0">
          <button
            onClick={async () => {
              setViewMode('list');
              storageSet('g_last_page_type', 'list');
              if ((source === 'local' || !isCacheEnabled) && onRefreshFiles) {
                await onRefreshFiles();
              }
            }}
            className="p-1 -ml-1 shrink-0 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="overflow-hidden flex-1 min-w-0">
            <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-baseline gap-2 min-w-0">
              <span className="truncate min-w-0">{files[currentIdx]?.name}</span>
              <span className="text-xs font-normal text-zinc-600 dark:text-zinc-400 whitespace-nowrap shrink-0">
                {/* {currentRatio !== undefined && isCacheEnabled ? `[${(currentRatio * 100).toFixed(1)}%]` : ''} */}
                {currentRatio !== undefined ? `[${(currentRatio * 100).toFixed(1)}%]` : ''}
              </span>
            </h2>
            {isAuto && (
              <div className="flex gap-2 mt-0.5">
                <span className="text-[10px] text-emerald-500 font-bold uppercase animate-pulse">Auto Scroll Active</span>
              </div>
            )}
          </div>
        </div>
        <button
          onClick={() => {
            if (!isAutoAllowed) {
              alert("Auto mode is locked in settings.");
              return;
            }
            const nextMode = !isAuto;
            setIsAuto(nextMode);
            storageSet('g_auto_enabled', nextMode.toString());
            if (onAutoModeChange) onAutoModeChange(nextMode);
            if (nextMode) {
              setTimeLeft(initialScrollSpeed);
            }
          }}
          className={cn("px-4 py-2 rounded-full text-[10px] font-black uppercase transition-all outline-none shrink-0 whitespace-nowrap",
            isAuto ? "bg-emerald-500 text-black shadow-lg shadow-emerald-500/20" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400",
            !isAutoAllowed && "opacity-50"
          )}
        >
          {!isAutoAllowed ? "Manual(Locked)" : (isAuto ? `Auto (${timeLeft}s)` : "Manual")}
        </button>
      </div>

      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="flex-1 overflow-y-auto overflow-x-hidden px-6 py-8 text-zinc-800 dark:text-zinc-300 leading-relaxed text-lg scroll-smooth no-scrollbar"
        style={{ fontFamily: "'Noto Sans JP', sans-serif !important" }}
      >
        {isLoading ? (
          <div className="h-full flex flex-col items-center justify-center gap-4 text-zinc-500 dark:text-zinc-500">
            <RefreshCw className="w-8 h-8 animate-spin" />
            <p className="text-xs uppercase tracking-widest font-bold">Synchronizing...</p>
          </div>
        ) : (
          <div className="whitespace-pre-wrap break-words max-w-2xl mx-auto pb-40" style={{ fontFamily: "'Noto Sans JP', sans-serif !important" }}>
            {content}
          </div>
        )}
      </div>

      <div className="p-4 bg-white dark:bg-zinc-950 border-t border-zinc-200 dark:border-zinc-900">
        <div className="max-w-md mx-auto grid grid-cols-2 gap-4">
          <button
            onClick={handlePrevFile}
            className="h-12 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-2 text-zinc-600 dark:text-zinc-400 active:bg-zinc-200 hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Previous
          </button>
          <button
            onClick={handleNextFile}
            className="h-12 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-2 text-zinc-600 dark:text-zinc-400 active:bg-zinc-200 hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors"
          >
            Next <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </motion.div>
  );
}

export default App;
