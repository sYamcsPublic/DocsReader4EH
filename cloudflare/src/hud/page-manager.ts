import {
  CreateStartUpPageContainer,
  type EvenAppBridge,
  MenuContainerProperty,
  MenuItemProperty,
  OsEventTypeList,
  StartUpPageCreateResult,
  RebuildPageContainer,
} from "@evenrealities/even_hub_sdk";
import { storageGet, storageSet } from "../lib/storage";

export interface PageRenderResult {
  containerTotalNum: number;
  textObject?: any[];
  listObject?: any[];
  imageObject?: any[];
  // OSコンテキストメニュー（長押しで表示）。rebuildで省略すると
  // ホスト側でカスタムメニューがクリアされる。
  menuObject?: any;
}

export abstract class BasePage {
  public isActive: boolean = true;
  public viewMode: GlassViewMode = GlassViewMode.NORMAL;
  public batteryLevel: number = 100; // Default to 100
  public get isCacheEnabled(): boolean { return storageGet('g_cache_enabled') !== 'false'; }
  public get isResumeReadingEnabled(): boolean { return storageGet('g_resume_reading') === 'true'; }
  public pageType: string = "BasePage";
  protected bridge!: EvenAppBridge;
  protected navigate!: (page: BasePage) => Promise<boolean>;
  protected refreshBattery!: (force?: boolean) => Promise<number>;
  protected notifySettingsChanged!: (key: string, value: string) => void;
  protected requestViewMode!: (mode: GlassViewMode) => Promise<void>;
  // 現在のページを再描画する（メニューラベル等を最新状態へ追従させる）
  protected requestRerender!: () => Promise<void>;
  public get isAutoMode(): boolean { return storageGet('g_auto_enabled') === 'true'; }


  init(
    navigate: (page: BasePage) => Promise<boolean>,
    bridge: EvenAppBridge,
    refreshBattery: (force?: boolean) => Promise<number>,
    notifySettingsChanged: (key: string, value: string) => void,
    requestViewMode: (mode: GlassViewMode) => Promise<void>,
    requestRerender: () => Promise<void>
  ) {
    this.navigate = navigate;
    this.bridge = bridge;
    this.refreshBattery = refreshBattery;
    this.notifySettingsChanged = notifySettingsChanged;
    this.requestViewMode = requestViewMode;
    this.requestRerender = requestRerender;
  }

  onDeactivate() {
    this.isActive = false;
  }

  abstract render(): PageRenderResult;

  async afterRender(): Promise<void> { }

  // Event handlers
  onListSelect(_event: any) { }
  onScrollUp(_event: any) { }
  onScrollDown(_event: any) { }
  onClick(_event: any) { }
  onDoubleClick(_event: any) { }
  onLongPress(_event: any) { }
  onMenuItemClick(_itemID: number) { }
  // 自動スクロール切替（メニュー／1行表示スクロール）後のページ固有処理（カウントダウン再設定等）
  onAutoScrollToggled(_enabled: boolean) { }

  // New: specific update for battery
  async onBatteryUpdate(_level: number): Promise<void> { }
  async onAutoTick(): Promise<void> { }
  async updateDisplay(_forceBattery?: boolean): Promise<void> { }


  protected getCharWidth(char: string): number {
    // 1. Zenkaku (Full-width)
    if (/[^\x00-\xff]/.test(char)) {
      return 2.0;
    }

    // 2. Alphanumeric & Symbols lookup table based on hardware measurement
    const CHAR_WIDTHS: Record<string, number> = {
      // Half-width digits
      '1': 0.75,
      '0': 1.15, '2': 1.15, '3': 1.15, '4': 1.15, '5': 1.15,
      '6': 1.15, '7': 1.15, '8': 1.15, '9': 1.15,

      // Half-width lowercase letters
      'i': 0.5, 'l': 0.5, 'j': 0.5,
      'f': 0.8, 't': 0.8, 'r': 0.8,
      'c': 0.9, 's': 0.9, 'x': 0.9, 'z': 0.9,
      'm': 1.5, 'w': 1.3,
      'a': 1.1, 'b': 1.1, 'd': 1.1, 'e': 1.1, 'g': 1.1, 'h': 1.1,
      'k': 1.1, 'n': 1.1, 'o': 1.1, 'p': 1.1, 'q': 1.1, 'u': 1.1,
      'v': 1.1, 'y': 1.1,

      // Half-width uppercase letters
      'I': 0.7,
      'M': 1.6, 'W': 1.8,
      'A': 1.3, 'B': 1.3, 'C': 1.3, 'D': 1.3, 'E': 1.3, 'F': 1.3,
      'G': 1.3, 'H': 1.3, 'J': 1.1, 'K': 1.3, 'L': 1.3, 'N': 1.3,
      'O': 1.3, 'P': 1.3, 'Q': 1.3, 'R': 1.3, 'S': 1.3, 'T': 1.3,
      'U': 1.3, 'V': 1.3, 'X': 1.3, 'Y': 1.3, 'Z': 1.3,

      // Symbols & Spaces
      ' ': 0.8,
      '!': 0.5, '"': 0.8, '#': 1.5, '$': 1.2, '%': 2.0, '&': 1.6, "'": 0.5,
      '(': 0.6, ')': 0.6, '*': 0.8, '+': 1.2, ',': 0.5, '-': 0.8, '.': 0.5,
      '/': 0.7, ':': 0.4, ';': 0.4, '<': 1.2, '=': 1.2, '>': 1.2, '?': 1.1,
      '@': 2.0, '[': 0.6, '\\': 0.8, ']': 0.6, '^': 1.0, '_': 1.1, '`': 0.6,
      '{': 0.6, '|': 0.5, '}': 0.6, '~': 1.2
    };

    if (char in CHAR_WIDTHS) {
      return CHAR_WIDTHS[char];
    }

    // Default fallback for any unmapped ASCII
    return 1.0;
  }
}

export enum GlassViewMode {
  NORMAL = "NORMAL", // Based on current page (Reader or FileList)
  AR = "AR"          // AR mode (First line only)
}

export class PageManager {
  private currentPage?: BasePage;
  private bridge: EvenAppBridge;
  private onStatusUpdate?: (status: string) => void;
  private onSettingsChanged?: (key: string, value: string) => void;
  private viewMode: GlassViewMode = GlassViewMode.NORMAL;
  private batteryLevel: number = 100;
  private lastRefreshTime: number = 0;
  private autoUpdateTimer: any = null;
  private silentAudio: HTMLAudioElement | null = null;
  private lastTickTime: number = 0;
  // Track all setTimeout IDs for cleanup on destroy
  private pendingTimeouts: ReturnType<typeof setTimeout>[] = [];


  private startupAlreadyCreated: boolean;

  // 全画面共通メニュー項目ID（各ページの項目ID 1〜4と重ならない値）
  private static readonly MENU_ITEM_TOGGLE_AUTO_SCROLL = 10;

  /**
   * 自動スクロール切替をメニュー先頭へ足す。
   * 文言は切り替え先を示す。スマホ側でAuto Mode未許可（M:lck）の間は
   * 切り替えられないことを文言で示し、選択しても状態は変えない。
   */
  private withAutoScrollMenu(rendered: PageRenderResult): PageRenderResult {
    const isAutoAllowed = storageGet('g_auto_allowed') === 'true';
    const isAutoActive = storageGet('g_auto_enabled') === 'true';
    const itemName = !isAutoAllowed
      ? "Auto Scroll: Locked"
      : (isAutoActive ? "To Manual Scroll" : "To Auto Scroll");
    const existingItems = rendered.menuObject?.menuItems ?? [];
    rendered.menuObject = new MenuContainerProperty({
      menuItems: [
        new MenuItemProperty({
          itemName,
          itemID: PageManager.MENU_ITEM_TOGGLE_AUTO_SCROLL,
        }),
        ...existingItems,
      ],
    });
    return rendered;
  }

  /** メニューからの自動/手動スクロール切替（全画面共通） */
  private async toggleAutoScrollFromMenu() {
    const isAutoAllowed = storageGet('g_auto_allowed') === 'true';
    if (!isAutoAllowed) {
      // M:lck: 状態は変えず、表示だけ更新してロック中であることを確認できるようにする
      await this.currentPage?.updateDisplay(true);
      return;
    }
    const next = storageGet('g_auto_enabled') !== 'true';
    storageSet('g_auto_enabled', next.toString());
    this.currentPage?.onAutoScrollToggled(next);
    if (this.onSettingsChanged) {
      this.onSettingsChanged('g_auto_enabled', next.toString());
    }
    await this.refreshAutoUpdate();
    // メニューラベル（切り替え先）とヘッダーのM/A表示を更新する
    await this.renderCurrentMode();
  }

  constructor(bridge: EvenAppBridge, onStatusUpdate?: (status: string) => void, onSettingsChanged?: (key: string, value: string) => void, startupAlreadyCreated: boolean = false) {
    this.bridge = bridge;
    this.onStatusUpdate = onStatusUpdate;
    this.onSettingsChanged = onSettingsChanged;
    // 起動直後の開始表示でcreateStartUpPageContainer済みなら、
    // 初回ページはrebuildで描く（createは起動時に一度だけ）。
    this.startupAlreadyCreated = startupAlreadyCreated;
  }

  async refreshBattery(force: boolean = false): Promise<number> {
    const now = Date.now();
    // Throttle if refreshing too frequently (e.g. on every auto-scroll tick)
    // Default throttle 30s unless force is true (e.g. on manual interactions)
    if (!force && now - this.lastRefreshTime < 30000) return this.batteryLevel;
    this.lastRefreshTime = now;

    try {
      const info = await this.bridge.getDeviceInfo();
      if (info && info.status && typeof info.status.batteryLevel === 'number') {
        const actualLevel = info.status.batteryLevel;
        console.log(`🔋 Refreshed battery level: ${actualLevel}%`);
        this.batteryLevel = actualLevel;
        if (this.currentPage) {
          this.currentPage.batteryLevel = this.batteryLevel;
        }
      }
    } catch (e) {
      console.warn("Failed to refresh battery info:", e);
    }
    return this.batteryLevel;
  }

  async init(initialPage: BasePage): Promise<boolean> {
    // Attempt to get initial battery level from device info
    try {
      const info = await this.bridge.getDeviceInfo();
      if (info && info.status && typeof info.status.batteryLevel === 'number') {
        this.batteryLevel = info.status.batteryLevel;
      }
    } catch (e) {
      console.warn("Failed to get initial device info:", e);
    }

    // Restore saved view mode
    // 旧版の消灯モード(HIDDEN)が保存されている場合は一覧表示へ戻す
    // （画面オフはOSメニューの項目を使うため、アプリ側の消灯モードは廃止）。
    const savedMode = storageGet('g_glass_view_mode');
    if (savedMode === 'HIDDEN') {
      this.viewMode = GlassViewMode.NORMAL;
      storageSet('g_glass_view_mode', this.viewMode);
      console.log('[PageManager] Saved HIDDEN mode found; falling back to list view');
    } else if (savedMode && Object.values(GlassViewMode).includes(savedMode as GlassViewMode)) {
      this.viewMode = savedMode as GlassViewMode;
      console.log(`[PageManager] Restored viewMode: ${this.viewMode}`);
    }

    this.bridge.onDeviceStatusChanged(async (status: any) => {
      console.log(`📱 Device status changed: ${JSON.stringify(status)}`);

      if (!status) return;

      // Handle disconnection
      const isDisconnected = status.connectType === 'disconnected' || status.connectType === 'connectionFailed' || status === 0;
      if (isDisconnected) {
        if (this.currentPage) {
          this.currentPage.onDeactivate();
        }
        return;
      }

      // Update battery ONLY when connected to avoid "0%" during initialization
      if (status.connectType === 'connected') {
        const actualLevel = status.batteryLevel ?? status.battery_level;

        if (typeof actualLevel === 'number') {
          console.log(`🔋 Battery level confirmed: ${actualLevel}%`);
          this.batteryLevel = actualLevel;
          if (this.currentPage) {
            this.currentPage.batteryLevel = this.batteryLevel;
            await this.currentPage.onBatteryUpdate(this.batteryLevel);
          }
        }
      }
    });

    this.bridge.onEvenHubEvent(async (event) => {
      console.log(`🎯 Bridge received event:${JSON.stringify(event)}`);

      const handleEvent = async (ev: any, isList = false) => {
        // console.log(`[page-manager.ts]handleEvent ev:${JSON.stringify(ev)}`);

        const eventType = OsEventTypeList.fromJson(ev.eventType)
          ?? (typeof ev.eventType === 'number' ? ev.eventType : undefined);
        // CLICK省略（eventTypeなし）の既存挙動はタップ扱いのまま。
        // 未知の数値イベントをタップ扱いしない（長押しでファイルが開く事故防止）。
        const isClick = eventType === OsEventTypeList.CLICK_EVENT || ev.eventType === undefined;
        const isDoubleClick = eventType === OsEventTypeList.DOUBLE_CLICK_EVENT;
        const isLongPress = eventType === OsEventTypeList.LONG_PRESS_EVENT;

        if (isDoubleClick) {
          await this.handleGlobalDoubleClick();
          return;
        }

        if (isLongPress) {
          if (this.viewMode === GlassViewMode.NORMAL) {
            await this.currentPage?.onLongPress(ev);
          }
          return;
        }
        // 長押し離上など、その他のイベントは無視する
        if (!isClick
          && eventType !== OsEventTypeList.SCROLL_TOP_EVENT
          && eventType !== OsEventTypeList.SCROLL_BOTTOM_EVENT) {
          return;
        }

        if (isList) {
          if (isClick) {
            if (this.viewMode === GlassViewMode.AR) {
              await this.currentPage?.updateDisplay(true); // Single tap in AR: update time/battery
            } else if (this.viewMode === GlassViewMode.NORMAL) {
              await this.currentPage?.onListSelect(ev);
            }
          }
        } else {
          if (eventType === OsEventTypeList.SCROLL_TOP_EVENT) {
            await this.currentPage?.onScrollUp(ev);
          } else if (eventType === OsEventTypeList.SCROLL_BOTTOM_EVENT) {
            await this.currentPage?.onScrollDown(ev);
          } else if (isClick) {
            if (this.viewMode === GlassViewMode.AR) {
              await this.currentPage?.updateDisplay(true); // Single tap in AR: update time/battery
            } else if (this.viewMode === GlassViewMode.NORMAL) {
              await this.currentPage?.onClick(ev);
            }
          }
        }
      };


      // OSコンテキストメニューの項目選択（menuObjectで登録した項目）
      const menuItemID = (event as any).menuItemClickEvent?.itemID
        ?? (event as any).menuItemClickEvent?.Item_ID
        ?? (event as any).jsonData?.menuItemClickEvent?.itemID;
      if (typeof menuItemID === 'number') {
        // 自動スクロール切替は全画面共通でPageManagerが処理する。
        if (menuItemID === PageManager.MENU_ITEM_TOGGLE_AUTO_SCROLL) {
          await this.toggleAutoScrollFromMenu();
          return;
        }
        // 1行モードでも表示切替メニューを受け付ける。
        // 項目ごとの可否は各ページ側で判定する。
        await this.currentPage?.onMenuItemClick(menuItemID);
        return;
      }

      if (event.listEvent) {
        await handleEvent(event.listEvent, true);
      } else if (event.textEvent) {
        await handleEvent(event.textEvent);
      } else if (event.sysEvent) {
        await handleEvent(event.sysEvent);
      }
    });

    return this.load(initialPage, true);
  }

  // ダブルタップの設計（Even Hub審査要件に合わせた形）:
  // - 本文表示: ファイル一覧へ戻る
  // - ダイアログ（続き確認/表示対象メニュー）: 一覧へ戻る
  // - ファイル一覧（通常/1行）・読み込み中などルート画面:
  //   OSの終了確認を出す。表示モード切替はOSメニュー側で行う。
  private async handleGlobalDoubleClick() {
    if (!this.currentPage) {
      await this.bridge.shutDownPageContainer(1);
      return;
    }

    if (this.currentPage.pageType === "ReaderPage") {
      // From ReaderPage, always go back to list (Normal mode)
      this.viewMode = GlassViewMode.NORMAL;
      await this.currentPage.onDoubleClick({}); // This usually triggers navigation back to list
    } else if (this.currentPage.pageType === "ResumePromptPage"
      || this.currentPage.pageType === "SourceMenuPage") {
      // From dialog pages, handle double click to go back to list
      await this.currentPage.onDoubleClick({});
    } else {
      // ルート画面ではOS終了確認を出す（黙って終わらない/何もしないは審査で不可）
      await this.bridge.shutDownPageContainer(1);
      return;
    }

    this.updateStatus();
    await this.refreshAutoUpdate();
  }

  /** OSメニューからの表示モード切替（通常/1行） */
  private async applyViewMode(mode: GlassViewMode) {
    this.viewMode = mode;
    storageSet('g_glass_view_mode', this.viewMode);
    await this.renderCurrentMode();
    this.updateStatus();
    await this.refreshAutoUpdate();
  }


  private updateStatus() {
    if (!this.onStatusUpdate || !this.currentPage) return;

    let status = "Glasses: ";
    if (this.currentPage.pageType === "ReaderPage") {
      status += "Reading";
    } else {
      status += "File List";
    }

    if (this.viewMode === GlassViewMode.AR) {
      status += " (1Line)";
    }

    this.onStatusUpdate(status);
  }

  private applyViewModeFilter(rendered: PageRenderResult): PageRenderResult {
    if (this.viewMode === GlassViewMode.NORMAL) return rendered;

    // ARでも表示切替メニューは残す（To Listで戻れるように）

    if (this.viewMode === GlassViewMode.AR) {
      // Keep ONLY the header containers (Main header, Battery, Mode, Cache)
      if (rendered.textObject) {
        rendered.textObject = rendered.textObject.filter(o =>
          o.containerName && (
            o.containerName.includes("hdr") ||
            o.containerName.includes("header") ||
            o.containerName.includes("battery") ||
            o.containerName.includes("mode") ||
            o.containerName.includes("cache")
          )
        );
        // CRITICAL: Exactly ONE container must have isEventCapture: 1.
        let captureIdx = rendered.textObject.findIndex(o => o.containerName && o.containerName.includes("mode"));
        if (captureIdx === -1) captureIdx = 0;

        rendered.textObject.forEach((o, index) => {
          o.isEventCapture = (index === captureIdx) ? 1 : 0;
        });
      }

      rendered.listObject = [];
      rendered.imageObject = [];
      rendered.containerTotalNum = rendered.textObject?.length || 0;
    }
    return rendered;
  }

  private async renderCurrentMode() {
    if (!this.currentPage) return;
    this.currentPage.viewMode = this.viewMode;
    const rendered = this.withAutoScrollMenu(
      this.applyViewModeFilter(this.currentPage.render()));

    await this.bridge.rebuildPageContainer(new RebuildPageContainer(rendered));
    await new Promise<void>(resolve => {
      const tid = setTimeout(() => { resolve(); }, 200);
      this.pendingTimeouts.push(tid);
    });
    await this.currentPage.afterRender();
  }

  async load(page: BasePage, isInitial = false) {
    console.log(`[page-manager.ts]load start, isInitial:${isInitial}`);
    if (this.currentPage) {
      this.currentPage.onDeactivate();
    }
    this.currentPage = page;
    page.isActive = true;
    page.viewMode = this.viewMode;
    page.batteryLevel = this.batteryLevel; // Sync battery level to new page
    page.init(
      this.load.bind(this),
      this.bridge,
      this.refreshBattery.bind(this),
      (key, value) => {
        if (key === 'g_auto_enabled') {
          this.refreshAutoUpdate();
        }
        if (this.onSettingsChanged) {
          this.onSettingsChanged(key, value);
        }
      },
      (mode) => this.applyViewMode(mode),
      () => this.rerenderCurrent()
    );

    this.updateStatus();

    const rendered = this.withAutoScrollMenu(
      this.applyViewModeFilter(page.render()));

    if (isInitial) {
      // 開始表示で起動コンテナ作成済みならrebuildで初回ページを描く。
      // 未作成ならcreateし、作成済み等の理由で失敗したらrebuildへ落とす。
      let success = false;
      if (this.startupAlreadyCreated) {
        success = await this.bridge.rebuildPageContainer(new RebuildPageContainer(rendered));
      } else {
        const result = await this.bridge.createStartUpPageContainer(
          new CreateStartUpPageContainer(rendered)
        );
        success = result === StartUpPageCreateResult.success;
        if (!success) {
          success = await this.bridge.rebuildPageContainer(new RebuildPageContainer(rendered));
        }
      }
      if (success) {
        this.startupAlreadyCreated = true;
        await new Promise(resolve => setTimeout(() => { resolve(undefined); }, 200));
        await page.afterRender();
        await this.refreshAutoUpdate();
      }
      return success;

    } else {
      await this.bridge.rebuildPageContainer(new RebuildPageContainer(rendered));
      await new Promise(resolve => setTimeout(() => { resolve(undefined); }, 200));
      await page.afterRender();
      await this.refreshAutoUpdate();
      return true;
    }
  }


  /** 現在表示中のページ（スマホ側切替の反映判定用） */
  getCurrentPage(): BasePage | undefined {
    return this.currentPage;
  }

  /** 現在のページを再描画する（スマホ側で一覧が差し替わったとき等） */
  async rerenderCurrent(): Promise<void> {
    await this.renderCurrentMode();
  }

  private async refreshAutoUpdate() {
    if (storageGet('g_auto_enabled') !== 'true') {
      this.stopAutoUpdate();
    } else {
      this.startAutoUpdate();
    }
  }


  private startAutoUpdate() {
    if (!this.currentPage) return;
    if (this.autoUpdateTimer) return;

    console.log("⏱️ Starting shared auto-update timer");
    this.lastTickTime = Date.now();
    this.startBackgroundMode();

    this.autoUpdateTimer = setInterval(async () => {
      if (!this.currentPage || storageGet('g_auto_enabled') !== 'true') {
        this.stopAutoUpdate();
        return;
      }

      const now = Date.now();
      if (now - this.lastTickTime >= 400) {
        this.lastTickTime = now;
        // Each page's onAutoTick() handles its own display update.
        await this.currentPage.onAutoTick();
      }
    }, 400);
  }


  private stopAutoUpdate() {
    if (this.autoUpdateTimer) {
      console.log("⏱️ Stopping shared auto-update timer (id:" + this.autoUpdateTimer + ")");
      clearInterval(this.autoUpdateTimer);
      this.autoUpdateTimer = null;
    }
    this.stopBackgroundMode();
  }

  private startBackgroundMode() {
    if (!this.silentAudio) {
      this.silentAudio = new Audio('/silent.wav');
      this.silentAudio.loop = true;
    }
    if (this.silentAudio.paused) {
      this.silentAudio.play().catch(e => console.warn("Audio play failed (user interaction may be required)", e));
    }
  }

  private stopBackgroundMode() {
    if (this.silentAudio) {
      this.silentAudio.pause();
    }
  }

  destroy() {
    this.stopAutoUpdate();
    // destroy時も全setTimeoutをクリア
    console.log("[PageManager] destroy: clearing " + this.pendingTimeouts.length + " pending timeouts. ids:" + JSON.stringify(this.pendingTimeouts));
    for (const id of this.pendingTimeouts) {
      clearTimeout(id);
    }
    this.pendingTimeouts = [];
    if (this.currentPage) {
      this.currentPage.onDeactivate();
      this.currentPage = undefined;
    }
  }
}

