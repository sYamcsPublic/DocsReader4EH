import {
  MenuContainerProperty,
  MenuItemProperty,
  TextContainerProperty,
  TextContainerUpgrade,
} from "@evenrealities/even_hub_sdk";
import { BasePage, type PageRenderResult, GlassViewMode } from "../page-manager";
import { ReaderPage } from "./reader-page";
import { LoadingPage } from "./loading-page";
import { ResumePromptPage } from "./resume-prompt-page";
import { SourceMenuPage } from "./source-menu-page";
import { storageGet, storageSet } from "../../lib/storage";
import type { DocSource } from "../../lib/local-docs";

export interface GoogleFile {
  id: string;
  name: string;
  type?: string;
}

export interface FileListPageOptions {
  source?: DocSource;
  /** 長押しメニューからの表示対象切替。切替できたら true。 */
  onToggleSource?: () => Promise<boolean>;
  /** メニューからの並び順切替。PWA側設定も連動させる。 */
  onToggleSort?: () => Promise<void>;
}

export class FileListPage extends BasePage {
  private files: GoogleFile[];
  /** 取得順（クラウドはrecency順／名前順の取得結果）を保持し、再ソートに使う */
  private baseFiles: GoogleFile[];
  private onFileSelected: (file: GoogleFile) => Promise<string>;
  private onRefreshFiles?: () => Promise<GoogleFile[]>;
  private onToggleSource?: () => Promise<boolean>;
  private onToggleSort?: () => Promise<void>;
  private source: DocSource;
  private selectedIndex: number = 0;
  private cachedPositions: Record<string, number> = {};

  // Use ID 2 for header to overlap with Reader's Status (ID 2) instead of Reader's Header (ID 1).
  // This forces a different name and content to be pushed to the same physical slot, 
  // which often helps reset "sticky" buffers on hardware.
  private static readonly ID_HEADER_DATE = 1;
  private static readonly ID_HEADER_BATT = 2;
  private static readonly ID_BODY = 3;
  private static readonly ID_HEADER_MODE = 4;
  // OSコンテキストメニュー項目ID（表示対象切替／並び順切替／表示モード切替）
  private static readonly MENU_ITEM_TOGGLE_SOURCE = 1;
  private static readonly MENU_ITEM_TOGGLE_SORT = 2;
  private static readonly MENU_ITEM_TO_LIST = 3;
  private static readonly MENU_ITEM_TO_1LINE = 4;


  constructor(files: GoogleFile[], onFileSelected: (file: GoogleFile) => Promise<string>, initialFileId?: string, onRefreshFiles?: () => Promise<GoogleFile[]>, options?: FileListPageOptions) {
    super();
    this.baseFiles = [...files];
    this.files = FileListPage.sortFiles(files);
    this.onFileSelected = onFileSelected;
    this.onRefreshFiles = onRefreshFiles;
    this.source = options?.source ?? 'cloud';
    this.onToggleSource = options?.onToggleSource;
    this.onToggleSort = options?.onToggleSort;

    if (initialFileId) {
      const idx = this.files.findIndex(f => f.id === initialFileId);
      if (idx !== -1) {
        this.selectedIndex = idx;
      }
    }

    // Initial cache of positions to avoid expensive localStorage lookups during scroll
    this.refreshCache();
    this.pageType = "FileListPage";
    storageSet('g_last_page_type', 'list');
  }

  private refreshCache() {
    try {
      this.cachedPositions = JSON.parse(storageGet('g_reading_positions') || '{}');
    } catch (e) {
      this.cachedPositions = {};
    }
  }

  /** 現在の並び順設定。true = 最近使った順、false = ファイル名順。 */
  public static isSortByRecent(): boolean {
    return storageGet('g_sort_by_recent') === 'true';
  }

  private static sortFiles(files: GoogleFile[]): GoogleFile[] {
    return FileListPage.isSortByRecent()
      ? [...files]
      : [...files].sort((a, b) => a.name.localeCompare(b.name));
  }

  public getSelectedFileId(): string | undefined {
    return this.files[this.selectedIndex]?.id;
  }

  /** 取得順を保持したまま現在の並び順設定で並べ替える（選択ファイルは維持） */
  public resortPreservingSelection() {
    const selectedId = this.getSelectedFileId();
    this.files = FileListPage.sortFiles(this.baseFiles);
    const idx = selectedId ? this.files.findIndex(f => f.id === selectedId) : -1;
    this.selectedIndex = idx !== -1 ? idx : Math.min(this.selectedIndex, Math.max(0, this.files.length - 1));
  }

  public setSelectedIndex(index: number) {
    if (index >= 0 && index < this.files.length) {
      this.selectedIndex = index;
    }
  }

  public getSource(): DocSource {
    return this.source;
  }

  /**
   * 表示対象切替・スマホ側の追加/削除を反映して一覧を差し替える。
   * 閲覧中でも呼んでよく、ダブルタップで戻る一覧が新しい対象になる。
   */
  public setFiles(files: GoogleFile[], source: DocSource, initialFileId?: string) {
    this.baseFiles = [...files];
    this.files = FileListPage.sortFiles(files);
    this.source = source;
    const idx = initialFileId ? this.files.findIndex(f => f.id === initialFileId) : -1;
    this.selectedIndex = idx !== -1 ? idx : Math.min(this.selectedIndex, Math.max(0, this.files.length - 1));
    this.refreshCache();
  }

  /** 閲覧から戻るとき、同じファイルが一覧にあれば選択位置を合わせる */
  public setSelectedIndexForFile(fileId: string, fallbackIndex: number) {
    const idx = this.files.findIndex(f => f.id === fileId);
    if (idx !== -1) {
      this.selectedIndex = idx;
    } else if (this.selectedIndex >= this.files.length) {
      this.selectedIndex = Math.min(fallbackIndex, Math.max(0, this.files.length - 1));
    }
  }

  private truncateName(name: string, maxWidth: number): string {
    const SUFFIX_LEN = 8;

    // Check if total width fits
    let totalWidth = 0;
    for (const char of name) totalWidth += this.getCharWidth(char);
    if (totalWidth <= maxWidth) return name;

    const suffix = name.substring(Math.max(0, name.length - SUFFIX_LEN));
    let suffixWidth = 0;
    for (const char of suffix) suffixWidth += this.getCharWidth(char);

    const ellipsisWidth = this.getCharWidth('.') * 3;
    const availablePrefixWidth = maxWidth - ellipsisWidth - suffixWidth;

    let currentWidth = 0;
    let prefix = "";
    for (let i = 0; i < name.length - SUFFIX_LEN; i++) {
      const char = name[i];
      const w = this.getCharWidth(char);
      if (currentWidth + w > availablePrefixWidth) break;
      prefix += char;
      currentWidth += w;
    }

    return prefix + "..." + suffix;
  }

  private getFormattedDate(): string {
    const now = new Date();
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    const d = now.getDate();
    const day = days[now.getDay()];
    const hh = now.getHours();
    const mm = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    return `${y}/${m}/${d}(${day})${hh}:${mm}:${ss}`;
  }

  private getBatteryIcon(): string {
    return `${this.batteryLevel}%`;
  }

  private getModeText(): string {
    // g_auto_allowed: phone-level permission ("Enable Auto Mode" setting)
    // g_auto_enabled: current glasses auto state (toggled by glasses scroll)
    const isAutoAllowed = storageGet('g_auto_allowed') === 'true';
    const isAutoActive = storageGet('g_auto_enabled') === 'true';

    const mode = !isAutoAllowed ? "M:lck" : (isAutoActive ? "A" : "M");
    // 表示対象: G = Google Drive / L = Local（アプリ内）。
    // 既存のモードA/M・キャッシュC/NCと同文字にならない形。
    const sourceMark = this.source === 'local' ? "L" : "G";
    return `${sourceMark} ${mode}`;
  }

  private getCacheText(): string {
    return this.isCacheEnabled ? "C" : "NC";
  }

  private getCacheBattText(): string {
    const cache = this.getCacheText();
    const batt = this.getBatteryIcon();
    const pad = cache === "C" ? "       " : "     ";
    return `${cache}${pad}${batt}`;
  }


  private getListText(): string {
    if (this.files.length === 0) {
      return this.source === 'local'
        ? "(No local documents)\nAdd a text file on your phone.\n\n(アプリ内ドキュメントがありません)\nスマホでテキストファイルを追加してください。"
        : "(No documents)";
    }
    const DISPLAY_COUNT = 9;
    const LINE_MAX_WIDTH = 56; // Max units for full line width in 572-wide container
    let start = Math.max(0, this.selectedIndex - Math.floor(DISPLAY_COUNT / 2));
    if (start + DISPLAY_COUNT > this.files.length) start = Math.max(0, this.files.length - DISPLAY_COUNT);

    const lines = [];
    for (let i = start; i < Math.min(start + DISPLAY_COUNT, this.files.length); i++) {
      const file = this.files[i];
      const ratio = this.cachedPositions[file.id];
      const showRatio = (this.source === 'local' || this.isCacheEnabled || this.isResumeReadingEnabled) && i === this.selectedIndex && ratio !== undefined;
      const ratioStr = showRatio ? ` [${(ratio * 100).toFixed(1)}%]` : "";
      const prefixStr = i === this.selectedIndex ? "> " : "  ";

      // Calculate widths of prefix and ratio to find available space for filename
      let extraWidth = 0;
      for (const char of prefixStr) extraWidth += this.getCharWidth(char);
      for (const char of ratioStr) extraWidth += this.getCharWidth(char);

      const truncatedName = this.truncateName(file.name, LINE_MAX_WIDTH - extraWidth);
      lines.push(prefixStr + truncatedName + ratioStr);
    }
    return lines.join("\n");
  }

  render(): PageRenderResult {
    return {
      containerTotalNum: 4,
      // 長押しで開くOSコンテキストメニュー。ラベルは32バイト上限のため英語のみで、
      // すべて切り替え先を表示する。通常表示では表示モード/表示対象/並び順切替、
      // 1行表示では表示モード切替だけを出す（ダブルタップは終了確認のため）。
      // 画面オフはOSメニューの項目を使うため、アプリ側の消灯モードは持たない。
      menuObject: new MenuContainerProperty({
        menuItems: this.viewMode === GlassViewMode.NORMAL ? [
          new MenuItemProperty({
            itemName: "To 1Line",
            itemID: FileListPage.MENU_ITEM_TO_1LINE,
          }),
          new MenuItemProperty({
            itemName: this.source === 'local' ? "To Google Drive" : "To Local",
            itemID: FileListPage.MENU_ITEM_TOGGLE_SOURCE,
          }),
          new MenuItemProperty({
            itemName: FileListPage.isSortByRecent() ? "Sort by Name" : "Sort by Recent",
            itemID: FileListPage.MENU_ITEM_TOGGLE_SORT,
          }),
        ] : [
          new MenuItemProperty({
            itemName: "To List",
            itemID: FileListPage.MENU_ITEM_TO_LIST,
          }),
        ],
      }),
      textObject: [
        new TextContainerProperty({
          xPosition: 4,
          yPosition: 2,
          width: 380,
          height: 28,
          borderWidth: 0,
          containerID: FileListPage.ID_HEADER_DATE,
          containerName: "list-hdr-date",
          isEventCapture: 0,
          content: this.getFormattedDate(),
        }),
        new TextContainerProperty({
          xPosition: 390,
          yPosition: 2,
          width: 83,
          height: 28,
          borderWidth: 0,
          containerID: FileListPage.ID_HEADER_MODE,
          containerName: "list-hdr-mode",
          isEventCapture: 0,
          content: this.getModeText(),
        }),
        new TextContainerProperty({
          xPosition: 474,
          yPosition: 2,
          width: 98,
          height: 28,
          borderWidth: 0,
          containerID: FileListPage.ID_HEADER_BATT,
          containerName: "list-hdr-batt",
          isEventCapture: 0,
          content: this.getCacheBattText(),
        }),
        new TextContainerProperty({
          xPosition: 4,
          yPosition: 30,
          width: 572,
          height: 256,
          borderWidth: 1,
          borderColor: 0xFFFFFFFF,
          borderRadius: 8,
          paddingLength: 2,
          containerID: FileListPage.ID_BODY,
          containerName: "list-body",
          isEventCapture: 1,
          content: this.getListText(),
        }),
      ],
    };
  }

  // Optimized update for scrolling
  async updateBodyOnly() {
    if (!this.isActive || this.viewMode !== GlassViewMode.NORMAL) return;

    await this.bridge.textContainerUpgrade(new TextContainerUpgrade({
      containerID: FileListPage.ID_BODY,
      containerName: "list-body",
      contentOffset: 0,
      contentLength: 800,
      content: this.getListText(),
    }));
  }

  // Full update for page entry or periodic refresh
  async updateDisplay(forceBattery: boolean = false) {

    if (!this.isActive) return;

    // Refresh battery whenever the time/display is updated
    await this.refreshBattery(forceBattery);

    // Both Normal and AR show the header (timestamp & battery)
    if (this.viewMode === GlassViewMode.NORMAL || this.viewMode === GlassViewMode.AR) {
      await this.bridge.textContainerUpgrade(new TextContainerUpgrade({
        containerID: FileListPage.ID_HEADER_DATE,
        containerName: "list-hdr-date",
        contentOffset: 0,
        contentLength: 100,
        content: this.getFormattedDate(),
      }));

      if (!this.isActive) return;

      await this.bridge.textContainerUpgrade(new TextContainerUpgrade({
        containerID: FileListPage.ID_HEADER_MODE,
        containerName: "list-hdr-mode",
        contentOffset: 0,
        contentLength: 10,
        content: this.getModeText(),
      }));

      if (!this.isActive) return;

      await this.bridge.textContainerUpgrade(new TextContainerUpgrade({
        containerID: FileListPage.ID_HEADER_BATT,
        containerName: "list-hdr-batt",
        contentOffset: 0,
        contentLength: 30,
        content: this.getCacheBattText(),
      }));
    }

    if (!this.isActive || this.viewMode !== GlassViewMode.NORMAL) return;

    // Update body only in Normal mode
    await this.updateBodyOnly();
  }

  async onBatteryUpdate(_level: number): Promise<void> {
    if (!this.isActive) return;
    await this.updateDisplay();
  }

  async afterRender() {
    this.refreshCache(); // Sync latest progress before showing

    if ((this.source === 'local' || !this.isCacheEnabled) && this.onRefreshFiles) {
      try {
        const oldId = this.files[this.selectedIndex]?.id;
        const newFiles = await this.onRefreshFiles();
        this.baseFiles = [...newFiles];
        this.files = FileListPage.sortFiles(newFiles);
        if (oldId) {
          const idx = this.files.findIndex(f => f.id === oldId);
          this.selectedIndex = idx !== -1 ? idx : 0;
        }
      } catch (e) {
        console.error("Refresh failed", e);
      }
    }

    await new Promise(resolve => setTimeout(resolve, 300));
    await this.updateDisplay();
  }

  async onAutoTick() {
    if (!this.isActive) return;
    await this.updateDisplay();
  }


  async onScrollDown() {

    // In AR mode, scroll toggles the auto mode (only if phone allows it)
    if (this.viewMode === GlassViewMode.AR) {
      const isAutoAllowed = storageGet('g_auto_allowed') === 'true';
      if (!isAutoAllowed) {
        // M:lck - cannot toggle; just refresh the display to confirm state
        await this.updateDisplay(true);
        return;
      }
      const isAutoActive = storageGet('g_auto_enabled') === 'true';
      const next = !isAutoActive;
      storageSet('g_auto_enabled', next.toString());
      this.notifySettingsChanged('g_auto_enabled', next.toString());
      await this.updateDisplay(true);
      return;
    }

    if (this.files.length === 0) {
      await this.updateDisplay();
      return;
    }
    if (this.selectedIndex < this.files.length - 1) {
      this.selectedIndex++;
    } else {
      this.selectedIndex = 0;
    }
    // Update display (includes header/timestamp in both NORMAL and AR mode)
    await this.updateDisplay();
  }

  async onScrollUp() {
    // In AR mode, scroll toggles the auto mode (only if phone allows it)
    if (this.viewMode === GlassViewMode.AR) {
      const isAutoAllowed = storageGet('g_auto_allowed') === 'true';
      if (!isAutoAllowed) {
        // M:lck - cannot toggle; just refresh the display to confirm state
        await this.updateDisplay(true);
        return;
      }
      const isAutoActive = storageGet('g_auto_enabled') === 'true';
      const next = !isAutoActive;
      storageSet('g_auto_enabled', next.toString());
      this.notifySettingsChanged('g_auto_enabled', next.toString());
      await this.updateDisplay(true);
      return;
    }

    if (this.files.length === 0) {
      await this.updateDisplay();
      return;
    }
    if (this.selectedIndex > 0) {
      this.selectedIndex--;
    } else {
      this.selectedIndex = this.files.length - 1;
    }
    await this.updateDisplay();
  }

  // openSelectedFile: shared logic for file open (called from both onClick and onListSelect)
  private async openSelectedFile() {
    const file = this.files[this.selectedIndex];
    if (!file) return; // 空一覧では何もしない

    // Check if Resume Reading prompt should be shown
    if (this.isResumeReadingEnabled) {
      const positions = this.cachedPositions;
      const savedRatio = positions[file.id];
      if (savedRatio !== undefined && savedRatio > 0.001) {
        // Show the resume prompt dialog on glasses
        const promptPage = new ResumePromptPage(
          this.files,
          this.selectedIndex,
          this.onFileSelected,
          this
        );
        await this.navigate(promptPage);
        await new Promise(resolve => setTimeout(resolve, 800));
        await this.navigate(promptPage);
        return; // ResumePromptPage handles the rest
      }
    }

    // Default flow: Loading -> ReaderPage
    await this.navigate(new LoadingPage(`Loading:\n${this.truncateName(file.name, 47)}`));

    const content = await this.onFileSelected(file);
    storageSet('g_last_page_type', 'reader');

    const readerPage = new ReaderPage(
      this.files,
      this.selectedIndex,
      content,
      this,
      this.onFileSelected
    );
    // Case 1: First navigate
    await this.navigate(readerPage);

    // Give the bridge some time to settle
    await new Promise(resolve => setTimeout(resolve, 800));

    // Case 2: Second navigate (the "magic" render that makes it visible on hardware)
    await this.navigate(readerPage);
  }

  // OSコンテキストメニューの項目選択（表示対象切替／並び順切替／表示モード切替）
  async onMenuItemClick(itemID: number) {
    // 表示モード切替は通常/1行のどちらの表示からでも受け付ける
    if (itemID === FileListPage.MENU_ITEM_TO_LIST) {
      await this.requestViewMode(GlassViewMode.NORMAL);
      return;
    } else if (itemID === FileListPage.MENU_ITEM_TO_1LINE) {
      await this.requestViewMode(GlassViewMode.AR);
      return;
    }
    if (this.viewMode !== GlassViewMode.NORMAL) return;
    if (itemID === FileListPage.MENU_ITEM_TOGGLE_SOURCE) {
      if (!this.onToggleSource) return;
      await this.onToggleSource();
    } else if (itemID === FileListPage.MENU_ITEM_TOGGLE_SORT) {
      if (this.onToggleSort) {
        // App側で設定保存・PWA連動・一覧再描画（メニューラベル更新）まで行う
        await this.onToggleSort();
      } else {
        const next = !FileListPage.isSortByRecent();
        storageSet('g_sort_by_recent', next.toString());
        this.notifySettingsChanged('g_sort_by_recent', next.toString());
        this.resortPreservingSelection();
        await this.updateDisplay();
      }
    }
  }

  // 長押し: 表示対象切替メニューを開く（OSメニューが使えない環境向けの補助）
  async onLongPress() {
    if (this.viewMode !== GlassViewMode.NORMAL || !this.onToggleSource) return;
    const menuPage = new SourceMenuPage(this, this.source, this.onToggleSource, this.onToggleSort);
    await this.navigate(menuPage);
    await new Promise(resolve => setTimeout(resolve, 800));
    await this.navigate(menuPage);
  }

  // onClick: called via textEvent (TextContainer tap) in NORMAL mode
  async onClick() {
    if (this.viewMode !== GlassViewMode.NORMAL) return;
    await this.openSelectedFile();
  }

  // onListSelect: called via listEvent (ListContainer tap) in NORMAL mode
  async onListSelect() {
    if (this.viewMode !== GlassViewMode.NORMAL) return;
    await this.openSelectedFile();
  }
}
