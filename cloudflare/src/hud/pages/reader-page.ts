import {
  TextContainerProperty,
  TextContainerUpgrade,
} from "@evenrealities/even_hub_sdk";
import { BasePage, type PageRenderResult, GlassViewMode } from "../page-manager";
import { LoadingPage } from "./loading-page";
import { buildWidgetTexts, saveWidgetTexts } from "../widget-text";
import { storageGet, storageSet } from "../../lib/storage";
import { isLocalDocId, localDocExists, recordLastFile } from "../../lib/local-docs";

const VISIBLE_LINES_LIMIT = 9; // Lines 2 to 10 (Header takes 1)
const MAX_LINE_WIDTH = 56;     // Keep at 56 to prevent body text overflow and hardware auto-wrap conflicts

function getReadingPositions(): Record<string, number> {
  try {
    const data = storageGet('g_reading_positions');
    return data ? JSON.parse(data) : {};
  } catch (e) {
    console.error("Failed to parse g_reading_positions", e);
    return {};
  }
}

/** グラス閲覧中にスマホ側で削除されたアプリ内ドキュメントか。 */
function isDeletedLocalDoc(file: { id: string } | undefined): boolean {
  return !!file && isLocalDocId(file.id) && !localDocExists(file.id);
}

export interface GoogleFileShort {
  id: string;
  name: string;
}

export class ReaderPage extends BasePage {
  private static readonly ID_HEADER_DATE = 1;
  private static readonly ID_HEADER_BATT = 2;
  private static readonly ID_BODY = 3;
  private static readonly ID_HEADER_MODE = 4;

  // Static config for auto-scroll speed (seconds)
  public static autoScrollSpeed: number = 20;

  private allFiles: GoogleFileShort[];
  private currentFileIndex: number;
  private pages: string[];
  private currentPageIndex: number;
  private listPage: BasePage;
  private onFileSelected: (file: any) => Promise<string>;

  private static isAutoMode: boolean = false;
  private remainingSeconds: number = 0;
  private lastTickTime: number = 0;
  private userHasScrolled: boolean = false;
  private showDateTime: boolean = false;
  private lastWidgetBodyText: string | null = null;


  constructor(
    allFiles: GoogleFileShort[],
    currentIndex: number,
    content: string,
    listPage: BasePage,
    onFileSelected: (file: any) => Promise<string>,
    resumeFromPosition?: boolean // true = resume, false = start from beginning, undefined = default cache-based logic
  ) {
    super();
    this.allFiles = allFiles;
    this.currentFileIndex = currentIndex;
    this.listPage = listPage;
    this.onFileSelected = onFileSelected;

    const file = allFiles[currentIndex];
    this.pages = this.paginate(content || "No content found.");

    const positions = getReadingPositions();
    const storedVal = positions[file.id] || 0;

    if (resumeFromPosition === false) {
      // User explicitly chose "No" in resume reading dialog
      this.currentPageIndex = 0;
      this.userHasScrolled = false;
    } else if (storedVal > 1.1) {
      // Old format (page index). Use as is.
      this.currentPageIndex = Math.min(Math.round(storedVal), this.pages.length - 1);
      this.userHasScrolled = true; // Mark as scrolled to allow overwriting old page index with ratio later
    } else {
      // New format (ratio)
      // アプリ内ドキュメントは常時手元にあるのでキャッシュ設定に関わらず復元する
      const shouldResume = resumeFromPosition === true || this.isCacheEnabled || isLocalDocId(file.id);
      const ratio = (shouldResume && storedVal <= 1.1) ? storedVal : 0;
      this.currentPageIndex = Math.round(ratio * (this.pages.length - 1));
      this.userHasScrolled = false;
    }
    // Determine initial mode from settings
    const isAutoEnabled = storageGet('g_auto_enabled') === 'true';
    ReaderPage.isAutoMode = isAutoEnabled;
    this.remainingSeconds = ReaderPage.autoScrollSpeed;
    this.lastTickTime = Date.now();

    if (this.currentPageIndex >= this.pages.length) this.currentPageIndex = Math.max(0, this.pages.length - 1);
    this.pageType = "ReaderPage";
    storageSet('g_last_page_type', 'reader');
  }


  private wrapLine(text: string): string[] {
    if (!text) return [""];
    const lines: string[] = [];
    let currentLine = "";
    let currentWidth = 0;

    const isHalfWidthAlphaSym = (char: string) => {
      // Check for half-width alphanumeric and symbols (ASCII 33-126)
      return char >= '\u0021' && char <= '\u007e';
    };

    for (const char of text) {
      const w = this.getCharWidth(char);
      if (currentWidth + w > MAX_LINE_WIDTH + 0.01) {
        let splitPos = currentLine.length;

        // If current character and last character of currentLine are both alpha-sym,
        // backtrack to the last non-alpha-sym character to avoid breaking words.
        if (currentLine.length > 0 && isHalfWidthAlphaSym(currentLine[currentLine.length - 1]) && isHalfWidthAlphaSym(char)) {
          for (let j = currentLine.length - 1; j >= 0; j--) {
            if (!isHalfWidthAlphaSym(currentLine[j])) {
              splitPos = j + 1;
              break;
            }
          }
        }

        if (splitPos > 0 && splitPos < currentLine.length) {
          const finishedLine = currentLine.substring(0, splitPos);
          const remaining = currentLine.substring(splitPos);
          
          lines.push(finishedLine.replace(/ +$/, ""));
          currentLine = (remaining + char).replace(/^ +/, "");
          
          // Recalculate width for the new line starting with backtracked text
          currentWidth = 0;
          for (const c of currentLine) {
            currentWidth += this.getCharWidth(c);
          }
        } else {
          // Standard break if no suitable split point is found
          lines.push(currentLine.replace(/ +$/, ""));
          
          if (char === ' ') {
            currentLine = "";
            currentWidth = 0;
          } else {
            currentLine = char;
            currentWidth = w;
          }
        }
      } else {
        currentLine += char;
        currentWidth += w;
      }
    }
    
    if (currentLine) {
      const finalLine = currentLine.replace(/^ +/, "").replace(/ +$/, "");
      if (finalLine) {
        lines.push(finalLine);
      }
    }
    return lines;
  }

  private paginate(text: string): string[] {
    const isVerbatimMode = storageGet('g_verbatim_mode') === 'true';
    // Normalize text: 2+ empty lines -> 1 empty line
    const MONO_SPACE = '\u3000';
    const normalizedText = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/　/g, MONO_SPACE);

    // In verbatim mode, we only normalize line endings but keep all empty lines as-is
    const verbatimText = text.replace(/\r\n/g, "\n");
    const rawLines = isVerbatimMode ? verbatimText.split("\n") : normalizedText.split("\n");

    // Convert to visual lines using width-based wrapping
    let allVisualLines: string[] = [];
    for (const line of rawLines) {
      if (line === "") {
        allVisualLines.push("");
      } else {
        allVisualLines = allVisualLines.concat(this.wrapLine(line));
      }
    }

    const pages: string[] = [];
    let currentPage: string[] = [];

    for (const line of allVisualLines) {
      // Avoid empty line at very top of a page (only in normal mode)
      if (!isVerbatimMode && currentPage.length === 0 && line.trim() === "") continue;

      currentPage.push(line);

      if (currentPage.length === VISIBLE_LINES_LIMIT) {
        pages.push(currentPage.join("\n"));
        currentPage = [];
      }
    }

    if (currentPage.length > 0) {
      while (currentPage.length > 0 && currentPage[currentPage.length - 1].trim() === "") {
        currentPage.pop();
      }
      if (currentPage.length > 0) {
        pages.push(currentPage.join("\n"));
      }
    }

    return pages.length > 0 ? pages : ["(No content)"];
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

  private getHeaderText(): string {
    // Toggle: show formatted date/time instead of filename
    if (this.showDateTime) {
      return this.getFormattedDate();
    }

    const MAX_HEADER_WIDTH = 32; // Standard width limit for 380-wide header (approx units)
    const file = this.allFiles[this.currentFileIndex];
    const pageInfo = ` (${this.currentPageIndex + 1}/${this.pages.length})`;
    const ratio = this.pages.length > 1 ? this.currentPageIndex / (this.pages.length - 1) : 1;
    const ratioStr = ` [${(ratio * 100).toFixed(1)}%]`;
    const suffix = `${ratioStr}${pageInfo}`;

    // Calculate suffix width to find available space for name
    let suffixWidth = 0;
    for (const char of suffix) suffixWidth += this.getCharWidth(char);

    const ellipsisWidth = this.getCharWidth('.') * 3;
    const availableNameWidth = MAX_HEADER_WIDTH - suffixWidth;

    // Fast return if everything fits
    let totalNameWidth = 0;
    for (const char of file.name) totalNameWidth += this.getCharWidth(char);
    if (totalNameWidth + suffixWidth <= MAX_HEADER_WIDTH) return `${file.name}${suffix}`;

    // Truncate name
    let currentWidth = 0;
    let name = "";
    for (const char of file.name) {
      const w = this.getCharWidth(char);
      if (currentWidth + w > availableNameWidth - ellipsisWidth) break;
      name += char;
      currentWidth += w;
    }

    return `${name}...${suffix}`;
  }

  private getBodyText(): string {
    return this.pages[this.currentPageIndex] || "";
  }

  private getModeText(): string {
    // M:lck when phone has not allowed Auto Mode
    const isAutoAllowed = storageGet('g_auto_allowed') === 'true';
    if (!isAutoAllowed) return "M:lck";
    // メニュー／1行表示スクロール切替は保存値を直接変えるため、表示も保存値で判定する
    if (storageGet('g_auto_enabled') !== 'true') return "M";
    return `A:${this.remainingSeconds}s`;
  }

  private getCacheText(): string {
    return this.isCacheEnabled ? "C" : "NC";
  }

  private getCacheBattText(): string {
    const cache = this.getCacheText();
    const batt = this.getBatteryText();
    const pad = cache === "C" ? "       " : "     ";
    return `${cache}${pad}${batt}`;
  }

  private getBatteryText(): string {
    return `${this.batteryLevel}%`;
  }

  render(): PageRenderResult {
    return {
      containerTotalNum: 4,
      textObject: [
        new TextContainerProperty({
          xPosition: 4,
          yPosition: 2,
          width: 380,
          height: 28,
          borderWidth: 0,
          containerID: ReaderPage.ID_HEADER_DATE,
          containerName: "reader-hdr-main",
          isEventCapture: 0,
          content: this.getHeaderText(),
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
          containerID: ReaderPage.ID_BODY,
          containerName: "reader-body",
          isEventCapture: 1,
          content: this.getBodyText(),
        }),
        new TextContainerProperty({
          xPosition: 390,
          yPosition: 2,
          width: 83,
          height: 28,
          borderWidth: 0,
          containerID: ReaderPage.ID_HEADER_MODE,
          containerName: "reader-hdr-mode",
          isEventCapture: 0,
          content: this.getModeText(),
        }),
        new TextContainerProperty({
          xPosition: 474,
          yPosition: 2,
          width: 98,
          height: 28,
          borderWidth: 0,
          containerID: ReaderPage.ID_HEADER_BATT,
          containerName: "reader-hdr-batt",
          isEventCapture: 0,
          content: this.getCacheBattText(),
        }),
      ],
    };
  }

  async updateDisplay(forceBattery: boolean = false) {
    if (!this.isActive) return;

    if (forceBattery) {
      await this.refreshBattery(true);
    }

    // Upgrade header
    await this.bridge.textContainerUpgrade(new TextContainerUpgrade({
      containerID: ReaderPage.ID_HEADER_DATE,
      containerName: "reader-hdr-main",
      contentOffset: 0,
      contentLength: 100,
      content: this.getHeaderText(),
    }));

    if (!this.isActive) return;

    // Upgrade body
    await this.bridge.textContainerUpgrade(new TextContainerUpgrade({
      containerID: ReaderPage.ID_BODY,
      containerName: "reader-body",
      contentOffset: 0,
      contentLength: 1000,
      content: this.getBodyText(),
    }));

    if (!this.isActive) return;

    // Upgrade mode
    await this.bridge.textContainerUpgrade(new TextContainerUpgrade({
      containerID: ReaderPage.ID_HEADER_MODE,
      containerName: "reader-hdr-mode",
      contentOffset: 0,
      contentLength: 40,
      content: this.getModeText(),
    }));

    if (!this.isActive) return;

    // Upgrade batt
    await this.bridge.textContainerUpgrade(new TextContainerUpgrade({
      containerID: ReaderPage.ID_HEADER_BATT,
      containerName: "reader-hdr-batt",
      contentOffset: 0,
      contentLength: 30,
      content: this.getCacheBattText(),
    }));

    const file = this.allFiles[this.currentFileIndex];
    // 削除済みのアプリ内ドキュメントは読み続けられるが、
    // 最終ファイル・既読位置・ウィジェット本文は再記録しない
    if (isDeletedLocalDoc(file)) return;
    const ratio = this.pages.length > 1 ? this.currentPageIndex / (this.pages.length - 1) : 1;

    const positions = getReadingPositions();
    positions[file.id] = ratio;

    recordLastFile(file.id);
    storageSet('g_reading_positions', JSON.stringify(positions));
    if (!isLocalDocId(file.id)) {
      storageSet('g_last_updated', new Date().toLocaleString());
    }

    await this.saveWidgetText();
  }

  // ダッシュボードウィジェット用に、今グラスで見ている本文そのものを
  // SDK localStorageへ保存する。updateDisplayはカウントダウンで毎秒呼ばれるため、
  // 本文が変わったときだけ書き込む（手動ページ送り・自動スクロール・
  // ファイル切替・初期表示をここ1か所で拾う）。失敗しても読書は止めない。
  private async saveWidgetText(): Promise<void> {
    const body = this.getBodyText();
    if (body === this.lastWidgetBodyText) return;
    this.lastWidgetBodyText = body;
    try {
      await saveWidgetTexts(this.bridge, buildWidgetTexts(body));
    } catch (e) {
      console.log(`[reader-page] widget text save failed: ${e}`);
    }
  }

  async onBatteryUpdate(_level: number): Promise<void> {
    if (!this.isActive) return;
    await this.updateDisplay();
  }

  async afterRender() {
    await this.updateDisplay();
  }


  async onScrollUp() {
    // 1行表示での上下スクロールでも自動/手動を切り替える（メニュー先頭と併用）。
    if (this.viewMode === GlassViewMode.AR) {
      await this.toggleModeAndRefresh();
      return;
    }

    if (this.currentPageIndex > 0) {
      this.currentPageIndex--;
      this.userHasScrolled = true;
      this.remainingSeconds = ReaderPage.autoScrollSpeed; // Reset timer
      await this.updateDisplay();
      await this.savePosition();
    } else {
      // Jump to previous file (circular)
      let prevIndex = (this.currentFileIndex - 1 + this.allFiles.length) % this.allFiles.length;
      this.remainingSeconds = ReaderPage.autoScrollSpeed;
      await this.loadNewFile(prevIndex, true);
    }
  }

  async onScrollDown() {
    // 1行表示での上下スクロールでも自動/手動を切り替える（メニュー先頭と併用）。
    if (this.viewMode === GlassViewMode.AR) {
      await this.toggleModeAndRefresh();
      return;
    }

    if (this.currentPageIndex < this.pages.length - 1) {
      this.currentPageIndex++;
      this.userHasScrolled = true;
      this.remainingSeconds = ReaderPage.autoScrollSpeed; // Reset timer
      await this.updateDisplay();
      await this.savePosition();
    } else {
      // Jump to next file (circular)
      let nextIndex = (this.currentFileIndex + 1) % this.allFiles.length;
      this.remainingSeconds = ReaderPage.autoScrollSpeed;
      await this.loadNewFile(nextIndex, false);
    }
  }


  private async loadNewFile(index: number, startAtEnd: boolean) {

    const file = this.allFiles[index];
    if (!isDeletedLocalDoc(file)) recordLastFile(file.id);
    await this.navigate(new LoadingPage(`Loading:\n${file.name}`));

    try {
      const content = await this.onFileSelected(file);
      // Removed isActive check here because navigate(LoadingPage) deactivates this instance.
      // We want to proceed and reactivate via navigate(this) below.

      this.currentFileIndex = index;
      this.pages = this.paginate(content || "No content found.");
      this.currentPageIndex = startAtEnd ? this.pages.length - 1 : 0;

      // Save initial position for the new file (ratio-only)
      const ratio = this.pages.length > 1 ? this.currentPageIndex / (this.pages.length - 1) : 1;
      const positions = getReadingPositions();
      positions[file.id] = ratio;
      recordLastFile(file.id);
      storageSet('g_reading_positions', JSON.stringify(positions));

      storageSet('g_last_page_type', 'reader');
      if (!isLocalDocId(file.id)) {
        storageSet('g_last_updated', new Date().toLocaleString());
      }

      // Case 1: First navigate
      await this.navigate(this);

      // Give the bridge some time to settle
      await new Promise(resolve => setTimeout(resolve, 800));

      // Case 2: Second navigate (the "magic" render that makes it visible on hardware)
      await this.navigate(this);
    } catch (err) {

      console.error("Failed to load file", err);
      storageSet('g_last_page_type', 'list');
      await this.navigate(this.listPage);
    }
  }

  async onClick() {
    // Single tap in AR mode: update display (handled by PageManager calling updateDisplay)
    if (this.viewMode === GlassViewMode.AR) {
      return;
    }
    // Toggle header between filename info and current date/time
    this.showDateTime = !this.showDateTime;
    await this.updateDisplay();
  }


  // 1行表示での上下スクロールによる自動/手動切替。
  // スマホ側でAuto Mode未許可（M:lck）の間は切り替えず、表示更新だけ行う。
  private async toggleModeAndRefresh() {
    const isAutoAllowed = storageGet('g_auto_allowed') === 'true';
    if (!isAutoAllowed) {
      await this.updateDisplay();
      return;
    }
    // メニュー切替と食い違わないよう、保存値を正として反転する
    const nextMode = storageGet('g_auto_enabled') !== 'true';
    storageSet('g_auto_enabled', nextMode.toString());
    this.notifySettingsChanged('g_auto_enabled', nextMode.toString());
    this.onAutoScrollToggled(nextMode);
    await this.updateDisplay();
    // メニューラベル（切り替え先）を追従させるため再描画する
    await this.requestRerender();
  }

  // 自動スクロールへ切り替えた直後は、カウントダウンを最初から数える
  onAutoScrollToggled(enabled: boolean) {
    ReaderPage.isAutoMode = enabled;
    if (enabled) {
      this.remainingSeconds = ReaderPage.autoScrollSpeed;
      this.lastTickTime = Date.now();
    }
  }


  async onAutoTick() {
    if (!this.isActive || !ReaderPage.isAutoMode) {
      return;
    }

    // Special check for Global Settings (e.g. if disabled from Smartphone UI)
    const isAutoAllowed = storageGet('g_auto_allowed') === 'true';
    const isAutoEnabled = storageGet('g_auto_enabled') === 'true';
    if (!isAutoAllowed || !isAutoEnabled) {
      ReaderPage.isAutoMode = false;
      await this.updateDisplay();
      return;
    }

    const now = Date.now();
    const elapsed = Math.floor((now - this.lastTickTime) / 1000);

    if (elapsed >= 1) {
      this.remainingSeconds -= elapsed;
      this.lastTickTime += elapsed * 1000;

      if (this.remainingSeconds <= 0) {
        // Time to move!
        if (this.currentPageIndex < this.pages.length - 1) {
          this.currentPageIndex++;
          this.userHasScrolled = true;
          this.remainingSeconds = ReaderPage.autoScrollSpeed;
          await this.updateDisplay();
          await this.savePosition();
        } else {
          // Next file in auto mode
          let nextIndex = (this.currentFileIndex + 1) % this.allFiles.length;
          this.remainingSeconds = ReaderPage.autoScrollSpeed;
          await this.loadNewFile(nextIndex, false);
        }
      } else {
        // Just update the countdown
        await this.updateDisplay();
      }
    } else if (this.viewMode === GlassViewMode.AR) {
      // Periodic update for AR Mode specifically to keep time/battery current
      await this.updateDisplay();
    }
  }

  async onDoubleClick() {
    // console.log(`[render-page.ts]onDoubleClick start`);
    ReaderPage.isAutoMode = false; // Ensure auto mode is cleared to avoid CLICK sequence conflict
    storageSet('g_auto_mode_active', 'false');
    // Sync selected index back to list (表示対象が切り替わっていたら合わせない)
    const currentFile = this.allFiles[this.currentFileIndex];
    if (currentFile && (this.listPage as any).setSelectedIndexForFile) {
      (this.listPage as any).setSelectedIndexForFile(currentFile.id, this.currentFileIndex);
    } else if ((this.listPage as any).setSelectedIndex) {
      (this.listPage as any).setSelectedIndex(this.currentFileIndex);
    }
    storageSet('g_last_page_type', 'list');

    console.log(`[render-page.ts]onDoubleClick navigate(listPage) before`);

    // Case 1: First navigate
    await this.navigate(this.listPage);

    // Give the bridge some time to settle
    await new Promise(resolve => setTimeout(resolve, 800));

    // Case 2: Second navigate (the "magic" render that makes it visible on hardware)
    await this.navigate(this.listPage);

    console.log(`[render-page.ts]onDoubleClick navigate(listPage) after`);
  }

  onDeactivate() {
    console.log(`[ReaderPage] Deactivating instance.`);
    this.savePosition();
    super.onDeactivate();
  }

  private async savePosition() {
    if (!this.isActive) return;
    const file = this.allFiles[this.currentFileIndex];
    if (!file || !file.id) return;
    if (isDeletedLocalDoc(file)) return;
    // In NC mode, only save if explicitly scrolled/moved (アプリ内は常時保存)
    if (!isLocalDocId(file.id) && !this.isCacheEnabled && !this.userHasScrolled) return;
    const ratio = this.pages.length > 1 ? this.currentPageIndex / (this.pages.length - 1) : 0;
    const positions = getReadingPositions();
    positions[file.id] = ratio;
    storageSet('g_reading_positions', JSON.stringify(positions));
  }
}
