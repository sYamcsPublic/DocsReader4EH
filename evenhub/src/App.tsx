import { useEffect } from 'react';
import {
  CreateStartUpPageContainer,
  OsEventTypeList,
  StartUpPageCreateResult,
  TextContainerProperty,
  waitForEvenAppBridge,
  type EvenAppBridge,
} from '@evenrealities/even_hub_sdk';

// Dashboard widget (saved方式): 未投入なら英日案内文をSDK localStorageへ保存する。
// 本文保存はPWA側（cloudflare/src/hud/pages/reader-page.ts）が行う。
// ここでは既存の本文を上書きしないよう、空のときだけ案内文を入れる。
// Card案内文: 英語の前に空行、英語と日本語の間に空行
// （cloudflare側widget-text.tsのWIDGET_NOTICEと同じ）
const WIDGET_NOTICE =
  '\nThe last text shown on your glasses will appear here. No text yet.\n\n' +
  'ここには最後にグラスに表示したテキストを表示します。現在は表示するテキストがありません。';

// 起動直後の開始表示。PWA遷移やGoogleサインインより前にグラスへ出す。
// （cloudflare側hud/startup-page.tsのSTARTUP_MESSAGEと同じ文言）
const STARTUP_MESSAGE =
  'Docs Reader started.\nPlease continue on phone.\n\n' +
  'Docs Readerを開始しました。\nスマホで続けてください。';

async function getBridgeWithTimeout(): Promise<EvenAppBridge | null> {
  try {
    return await Promise.race([
      waitForEvenAppBridge(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
  } catch (e) {
    console.log(`[evenhub.App.tsx]bridge wait failed: ${e}`);
    return null;
  }
}

// グラスへ開始表示を描画する。成功したらtrue。
// createStartUpPageContainerは起動時に一度だけ呼ぶため、
// PWA側へはstartup=1で作成済みを伝え、PWA側はrebuildで描き直す。
async function renderStartupPage(bridge: EvenAppBridge): Promise<boolean> {
  try {
    const result = await bridge.createStartUpPageContainer(
      new CreateStartUpPageContainer({
        containerTotalNum: 1,
        textObject: [
          new TextContainerProperty({
            xPosition: 8,
            yPosition: 0,
            width: 560,
            height: 288,
            borderWidth: 0,
            containerID: 1,
            containerName: 'startup-text',
            isEventCapture: 1,
            content: STARTUP_MESSAGE,
          }),
        ],
      }),
    );
    return result === StartUpPageCreateResult.success;
  } catch (e) {
    console.log(`[evenhub.App.tsx]startup render failed: ${e}`);
    return false;
  }
}

async function ensureWidgetNoticeIfEmpty(bridge: EvenAppBridge): Promise<void> {
  try {
    const current = await bridge.getLocalStorage('g_widget_card_text');
    if (current && current.trim()) return;
    await bridge.setLocalStorage('g_widget_card_text', WIDGET_NOTICE);
    // Expandedは英語の前に空行、英日の間に空行、「.」「。」で改行
    // （cloudflare側widget-text.tsのbuildWidgetNoticeTextsと同じ配分）
    await bridge.setLocalStorage(
      'g_widget_expanded_1',
      '\nThe last text shown on your glasses will appear here.\nNo text yet.',
    );
    await bridge.setLocalStorage(
      'g_widget_expanded_2',
      '\nここには最後にグラスに表示したテキストを表示します。\n現在は表示するテキストがありません。',
    );
    await bridge.setLocalStorage('g_widget_expanded_3', '');
  } catch (e) {
    console.log(`[evenhub.App.tsx]widget notice save failed: ${e}`);
  }
}

function App() {
  useEffect(() => {
    console.log(`[evenhub.App.tsx]useEffect start`);
    console.log(`[evenhub.App.tsx]window.location:${JSON.stringify(window.location)}`);

    // const pwaURL = 'https://docsreader4eh.syamcspublic.workers.dev';
    const pwaURL = 'https://docsreader4eh.syamcspublic.workers.dev/';

    const isLocalPort = window.location.port === '5173';
    const isTargetDomain = window.location.href.startsWith(pwaURL);

    const redirect = (startupCreated: boolean) => {
      console.log(`[evenhub.App.tsx]isLocalPort:${isLocalPort}`);
      if (isLocalPort) {
        const newUrl = new URL(window.location.href);
        const newPort = '5174';
        newUrl.port = newPort;
        newUrl.searchParams.set('mode', 'evenhub');
        if (startupCreated) newUrl.searchParams.set('startup', '1');
        window.location.href = newUrl.toString();
        return;
      }

      console.log(`[evenhub.App.tsx]isTargetDomain:${isTargetDomain}`);
      if (!isTargetDomain) {
        const params = new URLSearchParams(window.location.search);
        params.set('mode', 'evenhub');
        if (startupCreated) params.set('startup', '1');
        window.location.href = pwaURL + '?' + params.toString();
        return;
      }

      console.log(`[evenhub.App.tsx]useEffect end`);
    };

    // まずグラスへ開始表示を出し、ウィジェット案内文を試してから遷移する。
    // bridgeが取れない環境（通常ブラウザ等）ではそのまま遷移する。
    void (async () => {
      const bridge = await getBridgeWithTimeout();
      if (!bridge) {
        redirect(false);
        return;
      }
      // 開始表示中のダブルタップはOS終了確認を出す（ルート画面の審査要件）。
      // PWA遷移後はPWA側が同じ処理を引き継ぐ。
      bridge.onEvenHubEvent((event) => {
        const ev: any = (event as any).sysEvent ?? (event as any).textEvent ?? (event as any).listEvent;
        const eventType = ev
          ? (OsEventTypeList.fromJson(ev.eventType)
            ?? (typeof ev.eventType === 'number' ? ev.eventType : undefined))
          : undefined;
        if (eventType === OsEventTypeList.DOUBLE_CLICK_EVENT) {
          void bridge.shutDownPageContainer(1);
        }
      });
      const startupCreated = await renderStartupPage(bridge);
      await ensureWidgetNoticeIfEmpty(bridge);
      redirect(startupCreated);
    })();
  }, []);
  return <></>
}

export default App;
