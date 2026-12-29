import {
  CreateStartUpPageContainer,
  RebuildPageContainer,
  StartUpPageCreateResult,
  TextContainerProperty,
  type EvenAppBridge,
} from "@evenrealities/even_hub_sdk";

// 起動直後の開始表示。Googleサインインやログイン判定より前にグラスへ出す。
// レビュー指摘（起動時にグラスが空白）への対応で、OS描画を最初に行う。
export const STARTUP_MESSAGE =
  "Docs Reader started.\nPlease continue on phone.\n\n" +
  "Docs Readerを開始しました。\nスマホで続けてください。";

function startupContainer() {
  return {
    containerTotalNum: 1,
    textObject: [
      new TextContainerProperty({
        xPosition: 8,
        yPosition: 0,
        width: 560,
        height: 288,
        borderWidth: 0,
        containerID: 1,
        containerName: "startup-text",
        isEventCapture: 1,
        content: STARTUP_MESSAGE,
      }),
    ],
  };
}

/**
 * 開始表示をグラスへ描画する。
 * createStartUpPageContainerは起動時に一度だけ呼ぶ想定のため、
 * evenhub側で作成済みならrebuildで描き直す。どちらかが失敗したら
 * もう一方を試し、空白のままにしない。
 * 戻り値は「起動コンテナが作成済みになったか」。
 */
export async function renderStartupPage(
  bridge: EvenAppBridge,
  alreadyCreated: boolean,
): Promise<boolean> {
  try {
    if (alreadyCreated) {
      const rebuilt = await bridge.rebuildPageContainer(
        new RebuildPageContainer(startupContainer()),
      );
      if (rebuilt) return true;
    }
    const result = await bridge.createStartUpPageContainer(
      new CreateStartUpPageContainer(startupContainer()),
    );
    if (result === StartUpPageCreateResult.success) return true;
    // 作成済みだった等の理由でcreateが通らない場合はrebuildで描く
    const rebuilt = await bridge.rebuildPageContainer(
      new RebuildPageContainer(startupContainer()),
    );
    return rebuilt;
  } catch (e) {
    console.log(`[startup-page] render failed: ${e}`);
    return alreadyCreated;
  }
}
