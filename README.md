
# Docs Reader for EvenHub

Text reader application for Even Realities G2 glasses. Read Google Docs from your Google Drive, or create, upload, edit, and download local text documents without Google login.  
Even Realities G2 グラス向けテキストリーダーアプリです。GoogleドライブのGoogleドキュメントに加え、Googleログインなしでアプリ内テキストの新規作成・アップロード・編集・ダウンロードができます。

- [English](#english)
- [日本語](#japanese)

---

<a name="english"></a>

# English

> [!IMPORTANT]
> **Behavior During PWA App Updates**  
> Immediately after an update, the app may fail to launch (e.g., the screen may go blank or the app may behave erratically). If this happens, please **relaunch the app**. The update will complete automatically when you restart the app.

## 1. Features
- **Local Documents (no Google login required)**: Create text documents in the app, upload .txt/.md files, edit or delete them by swiping, and download them back as .txt files. Local documents are stored on your device and can be read on your phone and glasses.
- **Google Drive Integration**: Set a specific folder in your Google Drive to display only the plain text information of Google Docs directly on Even G2. This feature requires a Google account and your own GCP Client ID/Secret.
- **Dashboard Widget**: The last text shown on your glasses is also shown in the Even dashboard widget (Card and Expanded views), so you can glance at where you left off. Before any text has been shown, guidance text is displayed instead.
- **Document Source and Sort Switching**: Switch the document list between Google Drive (`G`) and Local Documents (`L`), and toggle the sort order between recently used and file name from the phone list header, settings, or glasses list menu. The icons and menu items show the destination you will switch to.
- **Persistent Settings**: Settings, reading positions, the document cache, and local documents are persisted on the device. Google account login is also persisted once configured.
- **Versatile Use Cases**: Usage depends on the user's imagination.
  - **Example 1: Long-form reading (Papers, Novels, etc.)**  
    By keeping the **"Content Cache" enabled**, you can store long texts that rarely change in Google Drive and enjoy reading them across your glasses, smartphone, and PC. This is the primary recommended use case.
  - **Example 2: Automatic updates of short text or personal notes (used as a simple dashboard that can be easily customized)**  
    With the update on April 18, 2026, you can now set the option to “**Disable Cache**,” making it possible to use GAS or similar tools to automatically update information periodically, or to view your personal notes in Glass in real time. As an example of how to use GAS, sample code is available at `https://github.com/sYamcsPublic/DocsReader4EH/blob/main/gas/code.gs`. Please make good use of it.
- **Auto-scroll / Auto-update**: Includes automatic scrolling and update functions (with some limitations).
- **Multilingual Character Support**: Supports both Japanese and English text using full-width characters (kanji, hiragana, katakana), half-width alphanumerics, and half-width special characters. *Note: Currently, only Japanese and English are supported.*

## 2. Regarding Certain Limitations
**Prerequisite: Do not close the Even app on your smartphone (it is okay to lock your phone).**
Additionally, behavior may become unstable due to power-saving modes on the Even G2, Even R1, or your smartphone. If this occurs, please try the following:
- Switch to another app, such as the Dashboard, from the home screen, then return to this app (you may need to make the Even app on your smartphone active at this time)
- Reactivate or reload the Even app or this app on your smartphone
- Restart the Even app on your smartphone, or restart the smartphone itself

## 3. Initial Setup for General Users

> [!IMPORTANT]
> **Local Documents require no initial setup.** Install/open the app and use **Local Documents** to create, upload, edit, download, and read text without Google login. Sections 3.1-3.5 below are only for Google Drive integration, which requires your own GCP Client ID/Secret, a Google account, and a Drive Folder ID.

### 3.1 Note the Google Drive Folder ID
Access the Google Drive folder you want to read. The Folder ID is the part of the URL shown below:
`https://drive.google.com/drive/folders/[FOLDER_ID]`
Example: If the URL is `https://drive.google.com/drive/folders/1abc2def3ghi`, the Folder ID is `1abc2def3ghi`.

### 3.2 GCP Setup (Obtaining Client ID and Client Secret)
Configure Google Cloud Platform (GCP) so that the app can access Drive. (You must configure this yourself.)
- We recommend creating a project named “DocsReader.”
- This app handles only the information necessary for login. It does not transmit any personal information to external sources.
- Setup procedure:
  1. Access the [Google Cloud Console](https://console.cloud.google.com/) and create a new project named “DocsReader” (or use an existing project).
  2. Under **API and Services > Enabled APIs and Services**, enable the `Google Drive API` and `Google Docs API`.
  3. Configure **OAuth consent screen > Overview**.
    - Enter “DocsReader” as the app name and your own Gmail address.
    - Select “External”.
  4. Create a **OAuth consent screen > Client**.
    - **Application type**: Web application.
    - **Authorized JavaScript origins**: `https://docsreader4eh.syamcspublic.workers.dev`
    - **Authorized Redirect URIs**: `https://docsreader4eh.syamcspublic.workers.dev/` (the trailing `/` is important).
  5. Make a note of the displayed **Client ID** and **Client Secret**.
  6. Configure **OAuth Consent Screen > Audience**.
    - Set the test user’s own Google account
  7. Configure **OAuth Consent Screen > Data Access**.
    - Add `.../auth/drive` and `.../auth/documents.readonly` to the scopes. (You should be able to find them by entering `drive` and `documents` in the filter.)

### 3.3 Install PWA on PC or Smartphone
Open `https://docsreader4eh.syamcspublic.workers.dev/` in your browser.
- **PC (Chrome/Edge)**: Click the "Install" icon in the address bar.
- **Smartphone (iOS/Safari)**: Tap the "Share" button and select "Add to Home Screen".
- **Smartphone (Android/Chrome)**: Tap the menu (three dots) and select "Install app".

### 3.4 Operations in PWA App
The following steps are for Google Drive integration. To use Local Documents only, launch the app and tap **Local Documents**; no Google login or GCP setup is required.
1. Launch the app installed in 3.3 above.
2. Enter the **Google Client ID** obtained in 3.2 into the settings field.
3. Enter the **Google Client Secret** obtained in 3.2 into the settings field.
4. Enter the **Folder ID** noted in 3.1 into the "Google Drive Folder ID" settings field.
5. Tap the `Continue with Google` button.
6. Enter your Google account and password.
7. If you see the message “This app has not been verified by Google,” tap ‘Details’ or “Continue” in the lower-left corner. (Please proceed on the assumption that you trust this app.)
8. Tap "Go to DocsReader (unsafe)".
9. When "You are trying to sign in to DocsReader" appears, tap "Next".
10. When "DocsReader wants to access your Google Account" appears, allow all access and tap "Continue".
11. You will automatically return to the app screen in a logged-in state. Next time you launch the app, steps 2-10 are no longer necessary.
12. When you click the “Read on Device” button, a list of documents will appear on the device.


### 3.5 Operations in Even App (Smartphone)
The following steps are for Google Drive integration. To use Local Documents only, install/open the app and use **Local Documents**; no Google login or GCP setup is required.
1. Install this app via EvenHub.
2. Repeat steps 3.4.2 to 3.4.4 within the settings screen of the Even app.
3. In the **PWA app** (from 3.4), tap the copy icon in "My Refresh Token (Copy from here)".
4. In the **Even app**, paste the copied token into "Paste Token from another device" and tap "SAVE & RELOAD".
5. The app will reload in a logged-in state. Next time you launch the app, steps 1-4 part of this setup are no longer necessary.
6. When you press the “Sync Glasses” button, a list of documents will appear on the glasses. (The Even app on your smartphone must be running in the background, but it will work even if the screen is locked.)
7. When you press the “Close Glasses App” button, the app on the glasses will close.

> [!IMPORTANT]
> **Regarding Token Expiration**  
> After a certain period (about a few days to a week), the token may expire, causing automatic login to fail. If this happens, please repeat steps 3.5.3 and 3.5.4 (copying and pasting the token).

## 4. How to Use

### 4.1 Top Screen
- **Gear Icon (Top Right)**: Opens the "App Settings" screen.
- **Refresh Icon (Top Right)**: Syncs read progress across devices using your Google Drive (Uploads/Downloads the latest state).
- **Status Bar (Top Left)**: Displays app status.
- **Log-in Info**: Displays the logged-in user icon and name. Use the "LOGOUT" button to sign out.
- **"Read on Device" Button**: Transitions to either the "Document List" or "Content View" (most recent state).
- **"Sync Glasses" Button (Even App only)**: Displays the "Document List" on the glasses.
- **"Local Documents" Button**: Opens documents stored in the app itself. Text documents can be created in the app or added by uploading text files (.txt/.md) from the local document list (**+ New** / **+ Upload**), and read on the phone and glasses without Google login. Swipe a local document right to edit its name and text, or left to delete it (deletion always asks for confirmation). The document list can be switched between Google Drive and local documents with the icon at the top right (long-press on the glasses list also opens the switch menu). The sort order (recently used / file name) can also be toggled with the icon to its left, and stays in sync with the setting and the glasses list menu. Each document in the list (Google Drive and local) has a download icon at the right end of its card; tapping it saves the document text as a .txt file (UTF-8). On iPhone/iPad the share sheet opens so you can save it to Files, and in browsers where file saving is not available (such as the Even app browser) the full text is copied to the clipboard instead, with a dialog letting you know.
- **"Close Glasses App" Button (Even App only)**: Exits the app on the glasses HUD.

### 4.2 App Settings Screen
- **Google Client ID**: Input field for your GCP Client ID.
- **Google Client Secret**: Input field for your GCP Client Secret.
- **Google Drive Folder ID**: Input field for the folder ID containing your Google Docs.
- **My Refresh Token (Copy from here)**: Copies the refresh token to enable login in restricted environments (like the Even app browser).
- **Paste Token from another device**: Paste a refresh token here to log in without direct authentication.
- **Cache Mode**: 
  - **Clear Cache**: Clears the locally stored document cache. Use this if updates from Google Drive are not being reflected. 
  - **Cache Documents (Toggle)**: Enable or disable the document cache.
  > [!IMPORTANT] **Important Notes Regarding “No Cache Mode”**
  > - Your reading position is saved but by default it starts from the beginning of the file. You can enable the "Resume Reading Prompt" setting to choose whether to resume from your last position.
  > - The app always fetches the latest data from Google Drive when you navigate to the file list screen.
  > - Since the app accesses Google Drive every time you view a document, loading may take some time.
  > - Due to frequent access to Google Drive, data retrieval may occasionally fail. If this happens, double-tap to return to the previous screen and try accessing it again.
  > - Google login may become unstable due to token refresh. If this happens, please close and restart the app on Glass, or relaunch this app from the Even app on your smartphone.
- **Sort by Recent**:
  - When enabled, the document list will be sorted by "Last Used Time" in descending order.
  - The default setting is disabled (if disabled, the documents are sorted by name).
  - It can also be toggled from the document list header. The icon shows the destination: tap the clock icon to sort by recent, or the A-Z icon to sort by name.
- **Resume Reading Prompt**: 
  - When enabled, you will be asked whether to resume from your last reading position or start from the beginning each time you open a document.
  - On the PWA/smartphone, a standard confirmation dialog is displayed. On glasses, a custom dialog with Yes/No options (selectable by scrolling) is shown.
  - This setting is disabled by default. When the reading position prompt is enabled, the read percentage is also shown in the file list.
- **Verbatim Mode**: 
  - Uses the Google Docs API to retrieve content without abbreviation. Full-width spaces and line breaks are preserved as-is. Ideal for grid layouts on glasses.
- **Enable Auto Mode**: Specify whether to enable Auto Mode. (Enabling Auto Mode will increase battery consumption.)
- **Auto Scroll Speed**: Sets the interval for automatic scrolling in the "Content View".
- **Color Theme**: Sets the color theme for PC/Smartphone screens.

### 4.3 Document List Screen
- Displays either Google Docs in the specified Drive folder or Local Documents stored in the app. Use the icon at the top right to switch the source; the icon shows the destination.
- In Local Documents, **+ New** creates a document and **+ Upload** adds a .txt/.md file. Swipe right to edit a local document, or left to delete it (deletion always asks for confirmation).
- Use the sort icon to the left of the source icon to toggle between recently used and file name order. The icon shows the destination (clock for recent, A-Z for name), and the setting stays in sync with App Settings and the glasses list menu.
- Each card has a download icon at its right end. It saves the document text as a UTF-8 .txt file; where file saving is unavailable, the full text is copied to the clipboard with a dialog.
- Shows the read percentage for each document (when Cache mode is enabled, or when the Resume Reading Prompt is enabled).
- Tap a document to transition to the "Content View".
- **On Glasses**: Double-tap on the document list (including One-Line display) or on the startup prompt shows the OS exit confirmation. Switch display modes from the glasses menu instead:
  - **To 1Line**: Shows only the top line of the screen (*1).
  - **To List**: Returns to the document list (*1).
  - To turn the screen off, use the screen-off item in the OS menu (tap, then long-press). The app has no screen-off mode of its own.

### 4.4 Document List (Glasses HUD Display)
- (*1) In these modes, the top line shows the document source (`G` for Google Drive / `L` for Local Documents), current time, status (M/A/M:lck), cache status (C:On / NC:Off), and glasses battery level.
- The glasses menu is available on every screen (document list, One-Line display, content view, and dialogs). Its first item switches auto/manual scrolling with **To Auto Scroll** / **To Manual Scroll**; if Auto Mode is not allowed on the phone it shows **Auto Scroll: Locked** and cannot be switched ("M:lck"). From the document list you can also switch the display mode with **To 1Line** / **To List**, the source with **To Google Drive** / **To Local**, and the sort order with **Sort by Name** / **Sort by Recent**. Each item shows the destination and stays in sync with the phone list and settings. In One-Line display the menu also offers **To List** so you can return to the list.
- **One-Line Mode actions**:
  - **Single Tap**: Refreshes the display (Time, Battery). (Auto-updates periodically in Auto mode; only on interaction in Manual mode).
  - **Scroll Up/Down**: Toggles between Manual and Auto mode (only if "Allow Auto Mode" is enabled on the smartphone). If "M:lck" is displayed, the mode is locked to Manual. You can also switch from the first item of the glasses menu (**To Auto Scroll** / **To Manual Scroll**).

### 4.5 Content View Screen
- Scrolls to a point near where you last finished reading.
- **"MANUAL" / "AUTO" Buttons (PWA only)**: Switches between scroll modes.
- **Auto Scroll**: Displays a countdown until the next scroll. On glasses, switch auto/manual scrolling from the first item of the glasses menu (**To Auto Scroll** / **To Manual Scroll**), or by scrolling up/down in One-Line display.
- **"PREVIOUS" / "NEXT" Buttons (PWA only)**: Navigates between files. "PREVIOUS" scrolls to the bottom of the previous file; "NEXT" scrolls to the top of the next file.
- **Scroll Up (Glasses)**: Move to the previous page.
- **Scroll Down (Glasses)**: Move to the next page.
- **Single Tap (Glasses)**: Toggles the top line between filename info and current date/time.
- **Double-Tap (Glasses)**: Return to the "Document List" screen.

## 5. Privacy Policy & Disclaimer
- This app is highly experimental. Use it at your own risk.
- No income is generated from this application.
- Irreversible updates or service suspension may occur.
- This app handles only the information necessary for login. We do not collect or transmit personal information to external parties. (In other words, even if you contact us, we likely cannot provide personalized support as we cannot identify individual users.)
- Local Documents, settings, reading positions, the document cache, and widget text are stored on your device (Even Hub SDK storage and/or browser storage) and are not sent to a developer server. The app connects to Google only when you use Google Drive integration.
- GCP Client ID/Secret are obtained and managed by each user for Google Drive integration. They are not required for Local Documents.
- The app loads the developer's ConsoleJS debug console script from `https://syamcspublic.github.io`. It is hidden by default and is used only for on-device troubleshooting. This domain is declared in the `network` permission whitelist in `evenhub/app.json`.
- To sync read progress across various devices, two files (`DocsReader4EH.datetime.txt`, `DocsReader4EH.data.json`) will be created/updated in the root of your own Google Drive. Please allow these files to exist. Modify or delete them at your own risk.
- Keep your GCP Client ID and Client Secret secure.

## 6. Developer Notes

### 6.1 Architecture
All origins the WebView connects to (the hosted web app, Google APIs, Google Fonts, GitHub for in-app help, and `https://syamcspublic.github.io` for the ConsoleJS debug console) are declared in the `network` permission `whitelist` in `evenhub/app.json`. When copying to the public repository, replace the beta `workers.dev` origin in the whitelist with the public one as well. Adding a new external origin without declaring it can cause Even Hub review rejection. The in-app help always shows its source URL (`https://github.com/sYamcsPublic/DocsReader4EH/blob/main/README.md`), including when loading fails, so users can copy it and read the help in a browser when the help service is busy. The widget `defaultData` in `evenhub/public/widget/manifest.json` uses the same guidance text shown before any text has been read, so the store preview matches the actual widget; when copying to the public repository, also copy this manifest and replace the beta `workers.dev` endpoint in it with the public one.

The `evenhub` package primarily handles redirection to the main application hosted on `cloudflare`. The core logic resides in the `cloudflare` directory.

Settings, GCP credentials, reading positions, the document cache, and local documents are stored through a storage layer (`cloudflare/src/lib/storage.ts`). When running inside the Even app, values are also saved to the Even Hub SDK storage (`setLocalStorage`), which survives app restarts and updates; the browser `localStorage` copy is kept as a fallback and for standalone PWA use. On startup the two copies are reconciled, so existing settings are carried over automatically. Note that changes made in the standalone PWA are imported the next time the app is opened via the Even app, while changes made via the Even app do not automatically flow back to the standalone PWA (use the Google Drive sync for reading positions).

### 6.2 side: Cloudflare
#### 6.2.1 Installation
```bash
cd cloudflare
npm install
```
#### 6.2.2 Local Testing
Start dev server for Cloudflare side:
```bash
cd cloudflare
npm run dev
```

Test as a PWA by accessing:  
http://localhost:5174

#### 6.2.3 Build for Production
```bash
cd cloudflare
npm run build
```

#### 6.2.4 Deployment
Deploy the `dist` folder contents to Cloudflare Pages (or similar static hosts).

#### 6.2.5 [Reference] Deployment Example
https://dash.cloudflare.com/login  

#### 6.2.6 [Reference] QR Code Creation
Run the following in a terminal with a black background:
```
npx evenhub qr --url "https://docsreader4eh.syamcspublic.workers.dev/"
```

### 6.3 side: EvenHub
#### 6.3.1 Installation
```bash
cd evenhub
npm install
```
#### 6.3.2 Local Testing
**Start the Cloudflare dev server (port 5174) before proceeding.**

Start dev server for EvenHub side (port 5173):
```bash
cd evenhub
npm run dev
```

Glasses test method a: Start the simulator in a separate terminal.
```bash
cd evenhub
npm run simulator
```

Glasses test method b: Display the QR code on another terminal (scan it with the EvenHub app on your smartphone)
```bash
cd evenhub
npm run qr
```

#### 6.3.3 Build Package for Production
```bash
cd evenhub
npm install
npm run pack
```
This generates the `.ehpk` file named in `evenhub/package.json`. Do not add `-c` to `evenhub pack` for this already-registered app; it fails with "Package ID is already taken".

#### 6.3.4 Deployment
Deploy the Cloudflare PWA first, verify it with the currently published EvenHub build, and then upload the new `.ehpk` through the [EvenHub Portal](https://hub.evenrealities.com) for review. If you use the EvenHub CLI, log in first (`npx evenhub login`) and confirm the signed-in account with `npx evenhub self-check` before uploading. Keep the PWA unchanged while review is pending except for urgent fixes.

## 7. Version History
- **2026/04/16**: Initial official release on Evenhub.
- **2026/04/18**: Added help button, persisted 1-line mode state on glasses, improved error display on glasses launch, added toggle for content cache, added demo mode to experience features without initial setup, persisted auto-update mode ON/OFF state on glasses, and fixed display bugs.
- **2026/04/19**: Corrected the readme file and revised some character widths.
- **2026/04/23**: Readme update (introduction of use cases), placement of GAS code for use cases.
- **2026/04/25**: Major revision of the GAS code in the usage examples, Display the read percentage even when “Cache Off” is selected on the PWA app's content view screen.
- **2026/05/02**: Added a feature that allows you to toggle between displaying the filename on the first line and the current date and time with a single tap on the document view screen.  Added support for the Google Docs API (Verbatim mode), enabling the display of full-width characters and layout without any omissions. Added a feature to the GAS sample code that automatically generates a calendar using a monospaced font for full-width characters.
- **2026/05/17**: Added the "Resume Reading Prompt" feature that asks whether to resume from the last reading position before opening a document. Reading percentage is now also displayed in the file list when this feature is enabled. Updated the Cache Mode description.
- **2026/05/19**: Analyzed the character width in detail and fixed it. Fixed an issue related to line breaks in English.
- **2026/05/23**: Added a feature that displays the name of the file being loaded in the background of the “Resume Reading Prompt” dialog. Added a feature to close the dialog with a double-tap.
- **2026/05/31**: Added notes regarding token expiration to the README.
- **2026/08/05**: Added an option to sort the document list by "Last Used Time" in descending order. The default setting is disabled (if disabled, the documents are sorted by name).
- **2026/12/29**: The glasses now show a startup prompt ("Docs Reader started. Please continue on phone." / Japanese) immediately on launch, before Google sign-in, so the glasses are never blank on startup. Double-tap behavior was also aligned with the Even Hub review requirement: double-tap in the content view returns to the document list, while double-tap on the document list (including One-Line display) or the startup prompt shows the OS exit confirmation. Display-mode switching moved to the glasses menu (**To 1Line** / **To List**), and the app's own screen-off mode was removed in favor of the OS menu's screen-off item. Auto/manual scrolling can now also be switched from the first item of the glasses menu on every screen (**To Auto Scroll** / **To Manual Scroll**; **Auto Scroll: Locked** while Auto Mode is not allowed on the phone), in addition to the existing scroll up/down toggle in One-Line display. The dashboard widget's expanded (full-screen) layout was also shifted down (then fine-tuned by 2 px after measuring a device screenshot) so its top and bottom margins match visually.
- **2026/12/28**: Added Local Documents that work without Google login (create, upload, swipe to edit/delete, and download as .txt), Google Drive/Local source switching, sort-order switching from the phone list and glasses menu, and a dashboard widget showing the last text read on glasses. Settings, reading positions, cache, and local documents now persist through Even Hub SDK storage with browser storage as a fallback. Updated the Even Hub SDK.

---

<a name="japanese"></a>

# 日本語

> [!IMPORTANT]
> **PWAアプリのバージョンアップ時の挙動について**  
> バージョンアップ直後はアプリの起動に失敗する可能性があります（画面が真っ白になる、挙動が不安定になるなど）。その際は、**再度アプリを起動**してください。再起動等を行うことで自動的にバージョンアップが完了します。

## 1. 本アプリの特色
- **アプリ内ドキュメント（Googleログイン不要）**: アプリ内でテキストを新規作成したり、.txt/.mdファイルをアップロードしたり、スワイプで編集・削除したり、.txtファイルとしてダウンロードしたりできます。アプリ内ドキュメントは端末内に保存され、スマホとグラスの両方で読めます。
- **Google ドライブ連携**: 自身のGoogleドライブの特定フォルダを設定し、フォルダ直下のGoogleドキュメントのプレーンなテキスト情報のみをEven G2に表示します。この機能にはGoogleアカウントと、ご自身のGCP Client ID／Secretが必要です。
- **ダッシュボードウィジェット**: 最後にグラスで表示したテキストをEvenのダッシュボードウィジェット（Card／Expanded）にも表示し、続きをちらっと確認できます。まだテキストを表示していない場合は案内文を表示します。
- **表示対象と並び順の切替**: ドキュメント一覧をGoogleドライブ（`G`）とアプリ内ドキュメント（`L`）で切り替えたり、並び順を最近順／名前順で切り替えたりできます。スマホ一覧ヘッダー、設定、グラス一覧メニューが連動し、アイコンとメニュー項目は切り替え先を示します。
- **設定の永続化**: 設定、既読位置、本文キャッシュ、アプリ内ドキュメントは端末内に保存されます。Googleアカウントのログインも一度設定すれば永続化されます。
- **多種多様な使い方**: ユーザのアイデア次第で使い方は多種多様です。
  - **活用例1：長文の読書（論文や小説など）**  
    「**キャッシュを有効**」にした状態で、更新頻度が低く比較的長文のテキストをGoogleドライブに入れておき、グラス・スマホ・PCを跨いでシームレスに読書を楽しむ。（本アプリの最も想定している利用シーンです）
  - **活用例2：短文の自動更新や自分専用メモ（カスタマイズが容易な簡易ダッシュボードとして利用）**  
    2026/04/18のアップデートで「**キャッシュを無効**」に設定できるようになったため、GASなどを利用して定期的に自動更新される情報や、自身のメモを逐次グラスで確認するといった使い方も可能です。GASの活用例として `https://github.com/sYamcsPublic/DocsReader4EH/blob/main/gas/code.gs` にサンプルコードを配置しています。ぜひ有効活用してください。
- **自動機能**: 一定の制限はありますが、自動スクロール/自動更新機能があります。
- **多言語文字対応**: 全角文字（漢字・ひらがな・カタカナ等）・半角英数字・半角特殊文字を使用した日本語と英語のテキスト表示に対応しています。※現在、当アプリでサポートしている言語は日本語と英語のみです。

## 2. 一定の制限について
**前提条件：スマホ内のEvenアプリのタスクは削除しないでください（スマホのロックはOKです）。**
また、Even G2 / Even R1 / スマホそれぞれの省電力モードが起因して挙動が不安定になることがあります。この際は以下を試みてください。
- グラスメニューからダッシュボードなど別のアプリに一度切り替えてから、再度本アプリにアクセスする（このときにスマホ側のEvenアプリをアクティブにする必要があるかもしれません）
- スマホ側でEvenアプリまたは本アプリを再度アクティブ、または再読み込みを行う
- スマホのEvenアプリ自体の再起動、スマホ自体の再起動

## 3. 一般ユーザ向けの当アプリの初期設定方法

> [!IMPORTANT]
> **アプリ内ドキュメントだけなら初期設定は不要です。** アプリをインストール／起動して **Local Documents** を使えば、Googleログインなしでテキストの新規作成・アップロード・編集・ダウンロード・閲覧ができます。以下の3.1〜3.5はGoogleドライブ連携を使う場合のみ必要で、ご自身のGCP Client ID／Secret、Googleアカウント、DriveフォルダIDが必要です。

### 3.1 Googleドライブの特定フォルダのフォルダIDをメモ
目的のGoogleドライブフォルダを開きます。URLの以下の部分がフォルダIDです。
`https://drive.google.com/drive/folders/[フォルダID]`
例：URLが `https://drive.google.com/drive/folders/1abc2def3ghi` の場合、IDは `1abc2def3ghi` です。

### 3.2 GCP設定（クライアントIDとクライアントシークレットの取得）
アプリがドライブにアクセスできるようにGoogle Cloud Platform (GCP) を設定します。（ユーザー自身で設定する必要があります）
- プロジェクト名は「DocsReader」として作成することを推奨します。
- 本アプリではログインに必要な情報のみを扱っています。個人情報を外部に送信することは一切実施していません。
- 設定手順:
  1. [Google Cloud Console](https://console.cloud.google.com/) にアクセスして、新規プロジェクト「DocsReader」を作成。（もしくは既存のプロジェクトを使用）
  2. **API とサービス > 有効な API とサービス** から、`Google Drive API` と `Google Docs API` を有効化。
  3. **OAuth 同意画面 > 概要** を設定。
    - アプリ名「DocsReader」メールアドレスはユーザー自身のGmailアドレスを入力。
    - 「外部」を選択。
  4. **OAuth 同意画面 > クライアント** を作成。
    - **アプリケーションの種類**: ウェブ アプリケーション。
    - **承認済みの JavaScript 生成元**: `https://docsreader4eh.syamcspublic.workers.dev`
    - **承認済みのリダイレクト URI**: `https://docsreader4eh.syamcspublic.workers.dev/` （末尾の `/` が重要）。
  5. 表示された **クライアント ID** と **クライアント シークレット** を控えておきます。
  6. **OAuth 同意画面 > 対象** を設定。
    - テストユーザーにユーザー自身のGoogleアカウントを設定
  7. **OAuth 同意画面 > データアクセス** を設定。
    - スコープに `.../auth/drive` および `.../auth/documents.readonly` を追加。（フィルタに`drive`,`documents`と入力すると表示されると思います）

### 3.3 PCもしくはスマホにPWAをインストール
`https://docsreader4eh.syamcspublic.workers.dev/` をブラウザで開きます。
- **PC (Chrome/Edge)**: アドレスバーの「インストール」アイコンをクリック。
- **スマホ (iOS/Safari)**: 「共有」ボタンを押し、「ホーム画面に追加」を選択。
- **スマホ (Android/Chrome)**: メニュー（三点リーダー）から「アプリをインストール」を選択。

### 3.4 PWAアプリでの操作
以下はGoogleドライブ連携の手順です。アプリ内ドキュメントだけを使う場合は、アプリを起動して **Local Documents** をタップしてください。GoogleログインやGCP設定は不要です。
1. 上記3.3でインストールしたアプリを起動します。
2. 設定画面の「Google Client ID」に 3.2 で取得したIDを入力（コピペ推奨）。
3. 設定画面の「Google Client Secret」に 3.2 で取得したシークレットを入力（コピペ推奨）。
4. 設定画面の「Google Drive Folder ID」に 3.1 でメモしたフォルダIDを入力（コピペ推奨）。
5. `Continue with Google` ボタンを押下。
6. Googleアカウントとパスワードを入力。
7. 「このアプリは Google で確認されていません」と表示されたら、左下の「詳細」や「続行」をタップ。(以降、本アプリを信頼している前提で進めてください)
8. 「DocsReader（安全ではないページ）に移動」をタップ。
9. 「DocsReader に再ログインしようとしています」が表示されたら「次へ」をタップ。
10. 「DocsReader が Google アカウントへのアクセスを求めています」が表示されたら、すべてのアクセスを許可して「続行」をタップ。
11. ログイン状態でアプリ画面に自動的に戻ります。次回以降の起動時は 2～10 の操作は不要です。
12. 「Read on Device」ボタンを押下すると、デバイス上でドキュメントリストが表示されます。


### 3.5 Evenアプリでの操作
以下はGoogleドライブ連携の手順です。アプリ内ドキュメントだけを使う場合は、アプリをインストール／起動して **Local Documents** を使ってください。GoogleログインやGCP設定は不要です。
1. EvenHubで本アプリをインストールします。
2. Evenアプリ内の設定画面でも、3.4.2～3.4.4と同様の操作を実施します。
3. **PWAアプリ**（3.4）の設定内にある「My Refresh Token (Copy from here)」のコピーアイコンをタップしてトークンをコピーします。
4. **Evenアプリ**の設定内にある「Paste Token from another device」にコピーしたトークンをペーストし、「SAVE & RELOAD」を押下します。
5. ログイン状態で再読み込みされます。次回以降の起動時は 3.5.1～3.5.4 の操作は不要です。
6. 「Sync Glasses」ボタンを押下すると、グラスにドキュメントリストが表示されます。（スマホのEvenアプリがバックグラウンドで動作している必要がありますが、画面をロックしても動作します）
7. 「Close Glasses App」ボタンを押下すると、グラスのアプリが終了します。

> [!IMPORTANT]
> **トークン有効期限について**  
> 一定期間（数日～1週間程度）が経過すると、トークンの有効期限切れにより自動ログインに失敗することがあります。その場合は、3.5.3および3.5.4の操作（トークンの再コピーと貼り付け）を再度行ってください。

## 4. 本アプリの使い方

### 4.1 トップ画面
- **右上の歯車アイコン**: 「App Settings」画面を開きます。
- **右上の更新アイコン**: ユーザ自身のGoogleドライブを利用して既読状況を同期します（最後に保存した状態をアップロードまたはダウンロード）。
- **左上のアプリ表示欄**: アプリの様々な状況を表示します。
- **ログインユーザ表示欄**: ログイン中のアイコンとユーザ名を表示。「LOGOUT」ボタンからログアウトも可能です。
- **「Read on Device」ボタン**: 「Document List」画面、もしくは「本文表示」画面（直近の状態）を表示します。
- **「Sync Glasses」ボタン (Evenアプリのみ)**: グラスに「Document List」画面を表示します。
- **「Local Documents / アプリ内ドキュメント」ボタン**: アプリ内に保存したドキュメントを開きます。アプリ内一覧からテキストを新規作成したり、テキストファイル（.txt/.md）をアップロードしたりでき（**+ New** / **+ Upload**）、Googleログインなしでスマホとグラスの両方で読めます。アプリ内ドキュメントは右スワイプで名前・本文を編集、左スワイプで削除できます（削除時は常に確認ダイアログが出ます）。ドキュメント一覧は右上のアイコンでGoogleドライブとアプリ内を切り替えられます（グラスの一覧で長押ししても切替メニューが開きます）。その左のアイコンで並び順（最近順／名前順）も切り替えられ、設定やグラス側一覧メニューと連動します。一覧の各ドキュメント（Googleドライブ／アプリ内とも）にはカード右端にダウンロードアイコンがあり、タップすると本文を.txtファイル（UTF-8）として保存できます。iPhone／iPadでは共有シートが開くので「ファイルに保存」から保存してください。Evenアプリ内ブラウザなどファイル保存ができない環境では、代替として本文全体をクリップボードへコピーし、ダイアログでお知らせします。
- **「Close Glasses App」ボタン (Evenアプリのみ)**: グラス側のアプリを終了します。

### 4.2 「App Settings」画面
- **Google Client ID**: GCPで取得したクライアントIDの入力欄。
- **Google Client Secret**: GCPで取得したクライアントシークレットの入力欄。
- **Google Drive Folder ID**: 表示したいドキュメントが格納されているフォルダのID入力欄。
- **My Refresh Token (Copy from here)**: 自動ログインできない環境（Evenアプリ内ブラウザ等）に認証情報を渡すための、リフレッシュコピー用。
- **Paste Token from another device**: 別のデバイスで取得したリフレッシュトークンを入力する欄。
- **Cache Mode**: 
  - **Clear Cache**: ローカルに保存されたドキュメントのキャッシュをクリアします。Googleドライブ側の更新状態が反映されない場合に利用してください。
  - **Cache Documents (Toggle)**: ドキュメントキャッシュの有効/無効を切り替えます。
  > [!IMPORTANT] **「No Cache Mode」（キャッシュ無効状態）における注意点**
  > - 既読位置は保存されますが、デフォルトでは最初から表示されるようになっています。「Resume Reading Prompt」設定を有効にすることで、前回の既読位置から再開するかどうかを選択できます。
  > - ファイル一覧画面に遷移した際にも、常に最新のGoogleドライブの状況を取得します。
  > - 本文を表示するたびにGoogleドライブにアクセスするため、表示に時間がかかる場合があります。
  > - Googleドライブへのアクセスを頻繁に行うため、データ取得に失敗することがあります。その際は、ダブルタップで前画面に戻って再度アクセスし直してください。
  > - トークンリフレッシュの影響でGoogleログインが不安定になることがあります。その際は、グラス上で一度アプリを終了して再起動するか、スマホのEvenアプリから本アプリを再度起動し直してください。
- **Sort by Recent**:
  - 有効にすると、ドキュメントリストの表示順が「最終使用日時」の降順になります。
  - この設定はデフォルトで無効です（無効の場合はドキュメント名順）。
  - ドキュメント一覧ヘッダーのアイコンからも切り替えられます。アイコンは切り替え先を示し、時計をタップすると最近順、A-Zをタップすると名前順になります。
- **Resume Reading Prompt**: 
  - 有効にすると、ドキュメントを開くたびに前回の既読位置から再開するか、最初から読むかを確認するダイアログが表示されます。
  - PWA/スマホではブラウザ標準の確認ダイアログが表示されます。グラス側では、上下スクロールでYes/Noを選択する独自ダイアログが表示されます。
  - この設定はデフォルトで無効です。有効にすると、ファイルリスト画面にも既読割合が表示されるようになります。
- **Verbatim Mode**: 
  - Google Docs APIを使用して、全角空白や改行を省略せずにコンテンツを取得します。グラスでのグリッド表示に最適です。
- **Enable Auto Mode**: Auto Mode を許可するかどうかを指定。（Auto Mode を許可すると、バッテリー消費量が増加します）
- **Auto Scroll Speed**: 本文表示時の自動スクロール間隔を指定。
- **Color Theme**: PC/スマホ側のカラーテーマ。

### 4.3 「Document List」画面
- 指定フォルダ直下のGoogleドキュメント一覧、またはアプリ内に保存したドキュメント一覧を表示します。右上のアイコンで表示対象を切り替えられ、アイコンは切り替え先を示します。
- アプリ内一覧では **+ New** で新規作成、**+ Upload** で.txt/.mdファイルを追加できます。右スワイプで編集、左スワイプで削除でき、削除時は常に確認ダイアログが出ます。
- 表示対象アイコンの左にある並び順アイコンで、最近順／名前順を切り替えられます。アイコンは切り替え先を示し（時計は最近順、A-Zは名前順）、設定やグラス側一覧メニューと連動します。
- 各カード右端のダウンロードアイコンで、本文をUTF-8の.txtファイルとして保存できます。ファイル保存ができない環境では、代替として本文全体をクリップボードへコピーし、ダイアログでお知らせします。
- 既読割合（%）が表示されます（キャッシュモード有効時、または「Resume Reading Prompt」有効時）。
- ドキュメントをタップすると「本文表示」画面へ遷移します。
- **グラス側操作**: ドキュメント一覧（1行モード含む）や開始表示でダブルタップすると、OSの終了確認が表示されます。表示モードの切り替えはグラスメニューから行います。
  - **To 1Line**: 画面上部1行のみを表示 (*1)
  - **To List**: ドキュメント一覧へ戻る (*1)
  - 画面オフはOSメニュー（タップ＆ロングタップ）の画面オフ項目を使ってください。アプリ側の消灯モードはありません。

### 4.4 「Document List」画面のグラス表示
- (*1) では1行目に表示対象（Googleドライブは `G`、アプリ内ドキュメントは `L`）、現在日時、モード(M/A/M:lck)、キャッシュ状態(C:ON / NC:OFF)、グラスバッテリー残量が表示されます。
- グラスメニューは全画面（一覧・1行モード・本文表示・ダイアログ）で開けます。先頭項目で自動／手動スクロールを **To Auto Scroll**／**To Manual Scroll** で切り替えられます。スマホ側でAuto Modeが未許可の間は **Auto Scroll: Locked** と表示され、切り替えできません（「M:lck」）。ドキュメント一覧ではあわせて、**To 1Line**／**To List** で表示モードを、**To Google Drive**／**To Local** で表示対象を、**Sort by Name**／**Sort by Recent** で並び順を切り替えられます。各項目は切り替え先を示し、スマホ一覧や設定と連動します。1行モードでは **To List** も出るため、一覧へ戻れます。
- **1行モードでのアクション**:
  - **シングルタップ**: 画面更新（日時・バッテリー）。自動モードでは定期更新されます。
  - **上下スクロール**: 手動(M)と自動(A)モードの切替（スマホ側で Auto Mode が許可されている場合のみ）。「M:lck」と表示されている場合は、手動から切り替えることはできません。グラスメニュー先頭の **To Auto Scroll**／**To Manual Scroll** からも切り替えられます。

### 4.5 「本文表示」画面
- 最後に読み終えた箇所付近までスクロールします。
- **「MANUAL」「AUTO」ボタン (PWAのみ)**: 手動と自動スクロールを切り替えます。
- **自動スクロール時**: 次のスクロールまでの秒数をカウントダウン表示します。グラスでは、グラスメニュー先頭の **To Auto Scroll**／**To Manual Scroll**、または1行モードでの上下スクロールで自動／手動を切り替えられます。
- **「PREVIOUS」「NEXT」ボタン (PWAのみ)**: 前後のファイルへ移動。前ファイルは最下部、次ファイルは最上段へ移動します。
- **上スクロール (グラス)**: 前ページへ遷移。
- **下スクロール (グラス)**: 次ページへ遷移。
- **シングルタップ (グラス)**: 1行目のファイル名表示と日時表示を切り替えます。
- **ダブルタップ (グラス)**: 「Document List」画面へ戻る。

## 5. プライバシーポリシーと免責事項
- 本アプリは実験的な側面が強いです。自己責任の下での利用をお願いします。
- 本アプリに関連した収入は一切発生していません。
- 不可逆的なバージョンアップ、もしくはサービス停止の可能性があります。
- ログインに必要な情報のみを扱っています。個人情報の収集や外部への送信は行っていません。（逆に言えばお問い合わせをいただいても、個人情報が特定できないため対応できない可能性が高いです。）
- アプリ内ドキュメント、設定、既読位置、本文キャッシュ、ウィジェット用テキストは端末内（Even Hub SDK保存および／またはブラウザ保存）に置き、開発者サーバへ送信しません。Googleへ接続するのはGoogleドライブ連携を使う場合のみです。
- GCP Client ID／SecretはGoogleドライブ連携用に利用者自身で取得・管理するもので、アプリ内ドキュメントだけなら不要です。
- 本アプリは開発者のデバッグ用コンソールスクリプト（ConsoleJS）を `https://syamcspublic.github.io` から読み込みます。通常は非表示で、端末上での不具合調査にのみ使います。このドメインは `evenhub/app.json` の `network` 権限の whitelist に宣言しています。
- デバイス間で既読状況を共有するため、ユーザー自身のGoogleドライブのマイドライブ直下に `DocsReader4EH.datetime.txt` および `DocsReader4EH.data.json` が作成・更新されます。これらのファイルの存在を許容してください。変更・削除は自己責任となります。
- GCPのクライアントIDやクライアントシークレットは、漏洩しないようユーザ自身で厳重に管理してください。

## 6. 開発者向け情報

### 6.1 アプリ構成
WebViewが接続する全origin（ホスト先Webアプリ、Google API、Google Fonts、アプリ内ヘルプ用のGitHub、ConsoleJSデバッグコンソール用の `https://syamcspublic.github.io`）は、`evenhub/app.json` の `network` 権限の `whitelist` に宣言しています。公開版リポジトリへコピーする際は、whitelist内のベータ用 `workers.dev` originも公開用へ置き換えてください。外部originを追加して宣言し忘れると、Even Hub審査でRejectされる場合があります。アプリ内ヘルプは、読み込みに失敗したときも含めて常に出典URL（`https://github.com/sYamcsPublic/DocsReader4EH/blob/main/README.md`）を表示します。混み合ってアプリ内で読めないときは、そのURLをコピーしてブラウザでヘルプを読めます。`evenhub/public/widget/manifest.json` のウィジェット `defaultData` には、本文未投入時に実際に表示される案内文と同じ文面を入れているため、ストアのプレビューと実表示が一致します。公開版リポジトリへコピーする際は、このmanifestもコピーし、中のベータ用 `workers.dev` endpointを公開用へ置き換えてください。

`evenhub` フォルダの内容はCloudflareへのリダイレクトを主な役割としています。アプリ本体のロジックは `cloudflare` フォルダに集約されています。

設定・GCP情報・既読位置・本文キャッシュ・アプリ内ドキュメントは保存層（`cloudflare/src/lib/storage.ts`）を通して保存されます。Evenアプリ内で開いた場合は、アプリの再起動やアップデートでも残るEven Hub SDK保存（`setLocalStorage`）へも保存し、ブラウザの `localStorage` 側はフォールバックと単体PWA用に残します。起動時に両者を照合するため、既存の設定は自動で引き継がれます。なお、単体PWAで変更した設定は次にEvenアプリ経由で開いたときに取り込まれますが、Evenアプリ経由で変更した設定が単体PWAへ自動で戻ることはありません（既読位置はGoogle Drive同期を利用してください）。

### 6.2 side: Cloudflare

#### 6.2.1 インストール
```bash
cd cloudflare
npm install
```

#### 6.2.2 ローカルテスト

cloudflare相当の開発サーバを起動
```bash
cd cloudflare
npm run dev
```

以下URLにアクセスすることでPWA相当のテストが可能  
http://localhost:5174

#### 6.2.3 本番ビルド
```bash
cd cloudflare
npm run build
```

#### 6.2.4 デプロイ
`dist` フォルダを Cloudflare Pages 等にデプロイしてください。

#### 6.2.5 [参考]デプロイ例
https://dash.cloudflare.com/login  

#### 6.2.6 [参考]QRコードの作成方法

以下を背景が黒いターミナルで実行
```
npx evenhub qr --url "https://docsreader4eh.syamcspublic.workers.dev/"
```


### 6.3 side: EvenHub

#### 6.3.1 インストール
```bash
cd evenhub
npm install
```

#### 6.3.2 ローカルテスト

**以下を実施する前にcloudflareに相当する開発サーバを起動しておくこと(ポート番号:5174)**

以下でevenhubに相当する開発サーバを起動(ポート番号:5173)
```bash
cd evenhub
npm run dev
```

グラステスト方法a:以下別のターミナルでシミュレータを起動
```bash
cd evenhub
npm run simulator
```

グラステスト方法b:以下別のターミナルでQRコード表示(スマホのEvenHubアプリで読み取る)
```bash
cd evenhub
npm run qr
```

#### 6.3.3 本番パッケージビルド
```bash
cd evenhub
npm install
npm run pack
```
`evenhub/package.json` で指定した名前の `.ehpk` ファイルが生成されます。登録済みアプリのため `evenhub pack` に `-c` は付けないでください（「Package ID is already taken」になります）。

#### 6.3.4 デプロイ
まずCloudflare PWAをデプロイし、現在公開中のEvenHubビルドで動作確認してから、新しい `.ehpk` を [EvenHub Portal](https://hub.evenrealities.com) へアップロードして審査提出します。EvenHub CLIを使う場合は、先にログインし（`npx evenhub login`）、アップロード前に `npx evenhub self-check` でログイン中のアカウントを確認してください。審査中は緊急修正を除きPWAを変更しないでください。

## 7. バージョン履歴
- **2026/04/16**: Evenhubへの正式リリース。
- **2026/04/18**: ヘルプボタンの追加、グラス側1行モードの状態維持対応、グラス側起動時のエラー時表示の改善、本文キャッシュのON/OFF選択機能の追加、初期設定を行わない状態でも一部機能を体験できるデモ機能の追加、グラス側における自動更新モードのON/OFF状態の維持、表示不具合の修正。
- **2026/04/19**: readme是正、一部文字幅見直し。
- **2026/04/23**: readmeの更新（活用例の紹介）、活用例のGASコード配置。
- **2026/04/25**: 活用例のGASコード大幅見直し、PWAアプリ本文表示画面において本文キャッシュOFF選択時も既読割合を表示。
- **2026/05/02**: 本文表示時にシングルタップすることで表示内容を切り替えられる機能（ファイル名 or 現在日時）を追加。Google Docs API（Verbatimモード）に対応し、全角文字やレイアウトを省略せずに表示可能に。GASサンプルコードに全角文字の等角フォントを活かしたカレンダー自動生成機能を追加。
- **2026/05/17**: ドキュメントを開く際に前回の既読位置から再開するかを確認する「Resume Reading Prompt」機能を追加。本機能の有効時はファイルリスト画面にも既読割合を表示。Cache Modeの説明文を更新。
- **2026/05/19**: 文字幅の詳細解析と修正、英語の改行に関する問題を修正。
- **2026/05/23**: 「Resume Reading Prompt」のダイアログ背景に読み込み中ファイル名を表示。ダブルタップでダイアログを閉じる機能を追加。
- **2026/05/31**: READMEにトークン有効期限に関する注意書きを追加。
- **2026/08/05**: ドキュメントリストの表示順を「最終使用日時」順にするオプションを追加。デフォルトはドキュメント名順。
- **2026/12/29**: 起動直後、Googleサインインより前にグラスへ開始表示（「Docs Reader started. Please continue on phone.」／日本語）を出すようにし、起動時にグラスが空白にならないようにしました。あわせてダブルタップの挙動をEven Hub審査要件に合わせ、本文表示ではドキュメント一覧へ戻り、ドキュメント一覧（1行モード含む）や開始表示ではOSの終了確認を表示するようにしました。表示モード切替はグラスメニュー（**To 1Line**／**To List**）へ移し、アプリ側の消灯モードはOSメニューの画面オフ項目に任せる形で廃止しました。自動／手動スクロールの切替は、従来の1行モードでの上下スクロールに加えて、全画面のグラスメニュー先頭（**To Auto Scroll**／**To Manual Scroll**、スマホ側でAuto Mode未許可の間は **Auto Scroll: Locked**）からもできるようにしました。ダッシュボードウィジェットのタップ時全画面表示も、上下マージンがそろうよう全体を少し下げ、実機スクリーンショットの実測をもとにさらに2px微調整しました。
- **2026/12/28**: Googleログインなしで使えるアプリ内ドキュメント（新規作成・アップロード・スワイプ編集／削除・.txtダウンロード）、Googleドライブ／アプリ内の表示対象切替、スマホ一覧とグラスメニューからの並び順切替、最後にグラスで読んだテキストを表示するダッシュボードウィジェットを追加。設定・既読位置・キャッシュ・アプリ内ドキュメントをEven Hub SDK保存へ永続化し、ブラウザ保存をフォールバックとして残す形に移行。Even Hub SDKを更新。

---

## License
MIT License

Developed by **sYamcs**

---

## Developer's Other Projects / 開発者のその他の公開プロジェクト

Docs Reader for EvenHub is one of my personal development projects. You can find my other projects and developer tools here.

Docs Reader for EvenHubは個人開発プロジェクトのひとつです。その他の公開プロジェクトや開発支援ツールについては、以下をご覧ください。

- [sYamcs Portfolio](https://github.com/sYamcsPublic/Portfolio) — 個人開発プロジェクト・技術活動の一覧
- [Pekemalu Works（BOOTH）](https://pekemalu.booth.pm/) — 開発支援ツール・デジタルコンテンツ

