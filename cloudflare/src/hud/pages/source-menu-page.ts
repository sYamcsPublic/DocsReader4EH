import {
  TextContainerProperty,
  TextContainerUpgrade,
} from "@evenrealities/even_hub_sdk";
import { BasePage, type PageRenderResult } from "../page-manager";
import type { DocSource } from "../../lib/local-docs";
import { storageGet } from "../../lib/storage";

/**
 * SourceMenuPage: 表示対象（Google Drive / アプリ内）と並び順の切替メニュー。
 * ドキュメント一覧で長押しすると開く。スクロールで選択、タップで確定、
 * ダブルタップで一覧へ戻る。長押しはOSメニューと競合しうるため、
 * スマホ側トグルが主経路で、こちらは補助操作。
 */
export class SourceMenuPage extends BasePage {
  private static readonly ID_BG = 1;
  private static readonly ID_DIALOG = 2;

  private listPage: BasePage;
  private currentSource: DocSource;
  private onToggleSource: () => Promise<boolean>;
  private onToggleSort?: () => Promise<void>;
  private selectedOption = 0; // 0 = Source, 1 = Sort (任意), 最後 = Back
  private busy = false;

  constructor(
    listPage: BasePage,
    currentSource: DocSource,
    onToggleSource: () => Promise<boolean>,
    onToggleSort?: () => Promise<void>
  ) {
    super();
    this.listPage = listPage;
    this.currentSource = currentSource;
    this.onToggleSource = onToggleSource;
    this.onToggleSort = onToggleSort;
    this.pageType = "SourceMenuPage";
  }

  private get optionCount(): number {
    return this.onToggleSort ? 3 : 2;
  }

  private getDialogText(): string {
    const prefix = (index: number) => this.selectedOption === index ? "> " : "  ";
    const current = this.currentSource === 'local' ? "Local (L)" : "Google Drive (G)";
    const next = this.currentSource === 'local' ? "Google Drive" : "Local";
    const sortLabel = storageGet('g_sort_by_recent') === 'true' ? "Sort by Name" : "Sort by Recent";
    const backIndex = this.optionCount - 1;

    return [
      "  Document Source",
      `  Current: ${current}`,
      "",
      `  ${prefix(0)}To ${next}`,
      ...(this.onToggleSort ? [`  ${prefix(1)}${sortLabel}`] : []),
      `  ${prefix(backIndex)}Back`,
    ].join("\n");
  }

  render(): PageRenderResult {
    return {
      containerTotalNum: 2,
      textObject: [
        new TextContainerProperty({
          xPosition: 0,
          yPosition: 0,
          width: 576,
          height: 288,
          borderWidth: 0,
          containerID: SourceMenuPage.ID_BG,
          containerName: "source-menu-bg",
          isEventCapture: 0,
          content: "",
        }),
        new TextContainerProperty({
          xPosition: 140,
          yPosition: 46,
          width: 296,
          height: 196,
          borderWidth: 1,
          borderColor: 0xFFFFFFFF,
          borderRadius: 16,
          paddingLength: 4,
          containerID: SourceMenuPage.ID_DIALOG,
          containerName: "source-menu-dialog",
          isEventCapture: 1,
          content: this.getDialogText(),
        }),
      ],
    };
  }

  private async updateDialogDisplay() {
    if (!this.isActive) return;
    await this.bridge.textContainerUpgrade(new TextContainerUpgrade({
      containerID: SourceMenuPage.ID_DIALOG,
      containerName: "source-menu-dialog",
      contentOffset: 0,
      contentLength: 300,
      content: this.getDialogText(),
    }));
  }

  async afterRender() {
    // Initial display is handled by render()
  }

  async onScrollUp() {
    this.selectedOption = (this.selectedOption + this.optionCount - 1) % this.optionCount;
    await this.updateDialogDisplay();
  }

  async onScrollDown() {
    this.selectedOption = (this.selectedOption + 1) % this.optionCount;
    await this.updateDialogDisplay();
  }

  private async backToList() {
    await this.navigate(this.listPage);
    await new Promise(resolve => setTimeout(resolve, 800));
    await this.navigate(this.listPage);
  }

  async onClick() {
    if (this.busy) return;
    if (this.selectedOption === this.optionCount - 1) {
      await this.backToList();
      return;
    }
    this.busy = true;
    try {
      if (this.selectedOption === 1 && this.onToggleSort) {
        await this.onToggleSort();
      } else {
        // 切替先が使えない場合（未ログインでクラウド等）は一覧へ戻るだけ
        await this.onToggleSource();
      }
    } catch (e) {
      console.error("Menu toggle failed", e);
    } finally {
      this.busy = false;
    }
    await this.backToList();
  }

  async onDoubleClick() {
    await this.backToList();
  }
}
