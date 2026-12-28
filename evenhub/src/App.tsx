import { useEffect } from 'react';
import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk';

// Dashboard widget (saved方式): 未投入なら英日案内文をSDK localStorageへ保存する。
// 本文保存はPWA側（cloudflare/src/hud/pages/reader-page.ts）が行う。
// ここでは既存の本文を上書きしないよう、空のときだけ案内文を入れる。
// Card案内文: 英語の前に空行、英語と日本語の間に空行
// （cloudflare側widget-text.tsのWIDGET_NOTICEと同じ）
const WIDGET_NOTICE =
  '\nThe last text shown on your glasses will appear here. No text yet.\n\n' +
  'ここには最後にグラスに表示したテキストを表示します。現在は表示するテキストがありません。';

async function ensureWidgetNoticeIfEmpty(): Promise<void> {
  try {
    const bridge = await Promise.race([
      waitForEvenAppBridge(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    if (!bridge) return;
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

    const redirect = () => {
      console.log(`[evenhub.App.tsx]isLocalPort:${isLocalPort}`);
      if (isLocalPort) {
        const newUrl = new URL(window.location.href);
        const newPort = '5174';
        newUrl.port = newPort;
        newUrl.searchParams.set('mode', 'evenhub');
        window.location.href = newUrl.toString();
        return;
      }

      console.log(`[evenhub.App.tsx]isTargetDomain:${isTargetDomain}`);
      if (!isTargetDomain) {
        const additionalParam = 'mode=evenhub';
        const separator = window.location.search ? '&' : '?';
        window.location.href = pwaURL + window.location.search + separator + additionalParam;
        return;
      }

      console.log(`[evenhub.App.tsx]useEffect end`);
    };

    // ウィジェット未投入時の案内文保存を試してから遷移する
    void ensureWidgetNoticeIfEmpty().then(redirect);
  }, []);
  return <></>
}

export default App;
