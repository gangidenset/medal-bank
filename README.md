# メダルバンク

「スロットの貯メダルを、自分の資産として管理する」スマートフォン向けアプリ（PWA ／ Android アプリ）。

**Android アプリ（APK）**：https://github.com/gangidenset/medal-bank/releases/latest から `medal-bank.apk` をダウンロードしてインストール（[入れ方](#android-アプリapk)）。

- 開く → 「今日の記録」 → 店舗（前回の店舗が選択済み）→ `+1,000` などをタップ → 保存、の数秒で記録できる
- 総貯メダル・換金価値（店舗ごとの交換枚数で円換算）・今月の増減と収支をホームに大きく表示
- 端末内（IndexedDB）に保存。ホーム画面に追加すれば、電波のない店内でも使える
- **立ち回り診断**（履歴 → 診断）：勝率・平均収支・平均時給と、機種タイプ・機種・曜日・打ち始めの時間帯・店舗ごとの成績、「あなたはスマスロよりAタイプの方が明らかに成績が良いです」などのコメント
- **時給計算**：開始・終了時刻・ゲーム数・期待値を記録し、機種・機種タイプごとの時給まで集計
- **続行・ヤメ判断**（ホーム →「実戦カウンター・ヤメ判断」）：全画面の小役カウンターで数えた BIG・REG（それぞれ単独/チェリー重複に分けられる）・ブドウ・チェリーの回数から、設定1〜6の可能性・「設定4以上の可能性」と、🟢続行推奨 / 🟡様子見 / 🔴ヤメ推奨・推奨ヤメライン・最大追加投資・現在期待値を表示
- **横向き**：スマホを横にすると、薄いナビとボタン1列の小役カウンターに切り替わる。Android は小役カウンターの「横向き」ボタンで横に固定できる（iPhone はウェブから向きを固定できないため、画面の向きのロックを解除して横にする）
- **全画面の小役カウンター**（ホーム →「小役カウンター」、またはアイコン長押しのショートカット）：スクロールせず、数えるボタンだけを画面いっぱいに表示。開いている間は画面が消えない（Screen Wake Lock 対応端末）
- **使い方ガイド**：各画面の右上の「？」で、その画面の使い方を表示（初めて行く店舗＝現金スタートの記録手順も）。設定画面から全ガイドの一覧も開ける
- **使った分のグラフ**（履歴 → グラフ）：月ごとの貯メダルの引き落とし（「貯メダル引き出し」の記録の合計。円換算）と使った現金（現金投資）を積み上げ棒グラフで表示。今月・直近12ヶ月の合計と、月別の表も見られる
- **動き**：数字のカウントアップ・カードが順に出る・グラフが伸びる・保存したときに増えた枚数が浮かぶ・目標達成で紙吹雪（端末の「動きを減らす」設定がオンなら動かさない）
- **月ごとのふり返り**：月が変わるとホームに「○月のふり返り」が出る（履歴からどの月でも開ける）。収支と先月との差・稼働回数・勝率・時給・一番勝った/負けた機種と日・貯メダルの増減・期待値との差
- **電卓**：記録画面の増減枚数・保存後の残高の横の 🧮 で、足し算・引き算・掛け算・割り算をして入力できる（残高では「今の残高」から計算できる）
- **残高で入力**：記録画面で「残高で入力」に切り替え、レシートや台の表示の残高を入れると、今の残高との差を増減として記録
- **小役カウンター → 記録**：「この台の結果を記録する」で、数え始めた時刻・G数・機種・推定した設定（設定4以上の可能性）を記録に引き継ぐ。診断に「実戦カウンターの推定別」の成績
- **再プレイの上限・手数料**：店舗ごとに登録し、店舗カードと続行・ヤメ判断（最大追加投資）に反映
- **遊びすぎ防止**：月の負けの上限（8割で注意・上限でヤメ推奨）と、1週間の稼働時間の目安を設定画面で
- **更新のお知らせ**：新しいバージョンが入ると画面上に「更新」ボタン。アプリに戻ったときにも新しい版を確認する

## 起動

```bash
npm install
npm start
```

http://localhost:8090 を開く。ビルド不要（HTML / CSS / JavaScript の ES Modules）。

## テスト

```bash
npm run test:all
```

`npm run lint`（読み込み忘れの検出）・`npm test`（計算・データ・バックアップ・オフライン）・`npm run test:e2e`（スマホ幅での画面操作。Windows では Edge を使用）を順に実行する。

指示書「完成後の動作確認」のうち、自動テストで確認しているもの：

| 項目 | テスト |
| --- | --- |
| 初期3,000枚 +1,000 -500 +1,500 → 5,000枚、55枚交換で約90,909円 | `tests/calculation.test.mjs`・`e2e/record.spec.mjs` |
| 店舗登録・編集・削除（記録もまとめて削除） | `e2e/stores.spec.mjs` |
| 貯メダル追加・減算・換金・詳細な遊技記録・元に戻す | `e2e/record.spec.mjs` |
| 履歴（日付ごと）・編集・削除・グラフ・目標・将来予測 | `e2e/history.spec.mjs` |
| JSON バックアップ・復元・CSV 出力・壊れたファイルの拒否 | `e2e/backup.spec.mjs`・`tests/data.test.mjs` |
| 320 / 375 / 390 / 414 / 430px で横スクロールなし・タップ領域・ダークモード | `e2e/layout.spec.mjs` |
| オフライン起動（サービスワーカー） | `tests/service-worker.test.mjs` |

実機（Android Chrome / iPhone Safari）でのホーム画面追加・機内モードでの起動は、公開後に手で確認する。

## 構成

```
www/                    アプリ本体（GitHub Pages・Capacitor の公開フォルダ）
  index.html            画面の骨組み・下部ナビ・スプラッシュ
  css/style.css         スタイル（320px〜、ダークモード対応）
  js/app.js             起動・画面の切り替え・操作の振り分け
  js/ui.js              各画面の描画（HTML を返すだけ）
  js/calculation.js     計算（純粋関数）：残高・円換算・集計・推移・目標・将来予測
  js/data.js            Service 層：データ構造・入力チェック・CRUD・JSON/CSV
  js/storage.js         Storage 層：IndexedDB（→ localStorage → メモリの順に代替）
  js/chart.js           グラフ（外部ライブラリなしの SVG）
  js/plan.js            無料版・有料版の機能の切り分け
  js/notify.js          お知らせの判定（将来のプッシュ通知用）
  js/review.js          月ごとのふり返りの集計
  js/calc.js            記録画面の電卓の計算
  js/analysis.js        立ち回り診断（機種タイプの推測・グループ別集計・コメント）
  js/judge.js           設定推測（ベイズ推定）・続行/ヤメ判断
  js/guides.js          使い方ガイドの文章（画面ごと）
  js/machines.js        機種スペック（組み込みは BIG・REG・機械割のみ）
  js/motion.js          画面の動き（カウントアップ・保存の演出・紙吹雪）
  js/dialog.js          確認ダイアログ（削除・復元・リセットの確認）
  manifest.json         PWA の設定（standalone 表示・アイコン）
  service-worker.js     オフライン対応
  icons/                アプリアイコン（assets/icon-source.png から scripts/make_icons.py で生成）
tests/                  単体テスト（node --test）
e2e/                    画面操作テスト（Playwright）
capacitor.config.json   ネイティブアプリ化の設定（webDir: www）
assets/                 Android アプリのアイコン・起動画面の元画像
```

指示書の例ではファイルをリポジトリ直下に置いていたが、Capacitor でネイティブアプリにするときに `node_modules` などを含めずに `www/` だけを取り込めるよう、アプリ本体は `www/` にまとめた。

## データ構造

```
stores        id, name, lendingRate（貸出枚数/千円）, exchangeRate（交換枚数/千円）,
              initialMedals（登録時の枚数）, favorite, memo, createdAt, updatedAt, deletedAt
transactions  id, date, time, storeId, type, medals（±枚）, cash（±円）,
              machine, machineNumber, memo,
              detail { startMedals, endMedals, investment, payout,
                       startTime（開始時刻）, minutes（稼働時間・分）, expectedValue（期待値・円） } | null,
              createdAt, updatedAt, deletedAt
settings      theme, targetMedals, roundingMethod, lastStoreId, recordDetailOpen
```

- **現在の貯メダル** = `initialMedals` + その店舗の記録の `medals` の合計（保存せず毎回計算するので、ずれない）。JSON 出力には `currentMedals` も書き出す。
- **円換算** = 枚数 × 1,000 ÷ 交換枚数。端数は設定で切り捨て（初期値）・四捨五入・切り上げ。合計は店舗ごとの丸める前の値を足してから丸める。
- **現金と貯メダルは別々**に記録する。`cash` は受け取った額（換金額）がプラス、現金投資がマイナス。
- **収支** = 貯メダルの増減（円換算）+ 現金の出入り。換金（-1,100枚・+20,000円）は資産の形が変わるだけなので収支は 0。
- **時給換算** = 記録の収支 ÷ 稼働時間（開始時刻〜終了時刻 `time`。日付をまたいでもよい）。開始・終了時刻を入れた記録だけで集計する。
- **期待値**は記録ごとに円で入力。履歴（月）と「予測・目標」（全期間）に、期待値の合計・期待値の時給・期待値との差（実収支 − 期待値、プラス＝上振れ）を表示する。
- 理由（`type`）：`play` 遊技結果 / `deposit` 貯メダル追加 / `withdraw` 引き出し / `exchange` 換金 / `transfer` 店舗移動 / `other` その他。追加は必ずプラス、引き出し・換金は必ずマイナスに自動でそろえる。

## 将来の拡張

### Android アプリ（APK）

push すると GitHub Actions（`.github/workflows/android.yml`）が Capacitor で APK を作り、Releases の「最新版」に `medal-bank.apk` を置く。

**スマホへの入れ方**

1. スマホのブラウザで https://github.com/gangidenset/medal-bank/releases/latest を開く
2. 「Assets」の `medal-bank.apk` をタップしてダウンロード
3. ダウンロードしたファイルを開く →「この提供元のアプリを許可」をオンにして「インストール」
4. 新しい版は同じ手順で上書きインストールすれば、データはそのまま残る

Actions の画面の「Run workflow」から手動でビルドもできる。

**しくみ**

- `npx cap add android` → `npx capacitor-assets generate --android`（`assets/` のアイコン・起動画面から各解像度を生成）→ `assembleRelease` → `apksigner` で署名。
- `android/` フォルダは毎回 CI で作るのでリポジトリには入れない。`assets/` のアイコン・起動画面は `npm run icons` で `assets/icon-source.png` から作る。
- 署名鍵：Secrets（Settings → Secrets and variables → Actions）の `ANDROID_KEYSTORE_BASE64`（PKCS12 の鍵ファイルを base64 にしたもの・別名 `medalbank`）と `ANDROID_KEYSTORE_PASSWORD` で署名する。未設定ならビルドごとに使い捨ての鍵で署名するので、インストールはできるが次の版を上書きインストールできない（一度アンインストールが必要で、データも消えるので先に JSON バックアップを取る）。鍵は次のように作る：
  ```bash
  keytool -genkeypair -storetype PKCS12 -keystore medalbank.p12 -alias medalbank -keyalg RSA -keysize 2048 -validity 36500 -dname "CN=Medal Bank"
  base64 -w0 medalbank.p12   # これを ANDROID_KEYSTORE_BASE64 に、決めたパスワードを ANDROID_KEYSTORE_PASSWORD に登録
  ```
  鍵ファイルはリポジトリに入れない（`.gitignore` 済み）。なくすと上書きインストールできなくなるので、手元に保管する。
- `versionCode` は Actions の実行番号、`versionName` は `package.json` の `version`。
- アプリの中ではダウンロードが使えないので、JSON / CSV の保存は `@capacitor/filesystem` で一時保存して `@capacitor/share` の共有シート（Google ドライブ・ファイル など）に渡す（`app.js` の `download`）。
- ネイティブ版ではサービスワーカーを登録しない（`app.js`）。データは WebView の IndexedDB に保存される（ブラウザ版とは別の保存場所なので、移すときは JSON バックアップ → 復元）。

iOS は `npm install @capacitor/ios && npx cap add ios` で Xcode プロジェクトを作れる（ビルドには Mac が必要）。保存先を SQLite などにしたい場合は `storage.js` に同じインターフェースのアダプタを追加する。

### クラウド同期（Firebase / Supabase）

- 保存先は `getAll / putMany / replaceAll` だけのアダプタ（`storage.js`）なので、クラウド用のアダプタを追加して `createDataService` に渡せばよい。
- すべてのレコードが UUID・`updatedAt` を持ち、削除は `deletedAt` を入れる論理削除。同期時は「`updatedAt` が新しい方を採用」「削除も相手に伝える」という一般的な方式がそのまま使える。
- Supabase なら `stores` / `transactions` テーブルに同じ列と `user_id` を足し、行レベルセキュリティで本人のデータだけ読めるようにする。

### 設定推測・ヤメ判断の考え方

- 設定ごとの可能性は、数えた回数とゲーム数から多項分布の尤度で計算し、「店の状況」（通常営業・イベント日・わからない）を事前の見込みとして掛け合わせる。
- 期待値 = 可能性で重み付けした機械割。推奨ヤメラインは「ボーナスを引けないままここまで来たら期待値がマイナスになる G数」「負けの上限に届く G数」「閉店」のうち早いもの。1時間 750G・ボーナスなしで 1G あたり 1.5枚の目安で計算する。
- 組み込み機種：SアイムジャグラーEX・マイジャグラーV・ファンキージャグラー2・ハッピージャグラーVⅢ・ミスタージャグラー・ゴーゴージャグラー3・ウルトラミラクルジャグラー・ジャグラーガールズSS。
  - BIG・REG・機械割は解析サイト（ナナプレス・パチセブン・P-WORLD 等）で一致している掲載値。
  - ブドウ・単独/チェリー重複の BIG・REG は、シミュレーターアプリでの実戦値が掲載されている機種だけ（アイム・マイジャグV・ファンキー2・ハッピーV3 のブドウ）。チェリー重複BIG の値がない機種は「全体 − 単独」で求める。
  - チェリーは数え方（ボーナス重複を含むか）がサイトによって違うため組み込んでいない。利用者が「スペック」画面で入力でき、入力した項目だけが推測に使われる。
- ブドウは、数えた回数が 1/10 より多いときだけ推測に使う（数え忘れの 0回で推測が狂わないように）。機種を組み込みで増やすときは `machines.js` に追加する。

### 通知

`notify.js` の `pendingNotices()` が「目標達成」「1週間記録なし」「月末」を判定している。今はホーム画面に表示するだけ。Web Push か Capacitor の Local Notifications にこの結果を渡せば通知になる。

### 有料版

`plan.js` の `can('charts')` / `limit('maxStores')` で画面と処理を切り替える作りになっている。決済を実装するまでは `currentPlan = 'pro'`（すべて開放）。購入状態を確認する処理を入れて `setPlan('free' | 'pro')` を呼べば、無料版は店舗3つまで・グラフ/予測/CSV なし、になる。

## 公開（GitHub Pages）

GitHub にリポジトリを作って `main` に push すると、`.github/workflows/pages.yml` がテストを実行し、通ったら `www/` を公開する（リポジトリの Settings → Pages → Source を「GitHub Actions」にする）。

アイコンを変えるときは `assets/icon-source.png`（1024×1024・背景は端まで塗る）を差し替えて `npm run icons`（Pillow が必要）。PWA と Android アプリの両方のアイコン・起動画面が作り直される。アプリのファイルを追加・削除したら `www/service-worker.js` の `SHELL` を更新し、`CACHE` の番号を上げる。
