<p align="center"><img src="branding/banner.png" alt="ALDY — Algorithm Daily" width="100%"></p>

<p align="center"><a href="README.md">한국어</a> · <a href="README.en.md">English</a> · <b>日本語</b></p>

<p align="center">
  <a href="https://github.com/Hun-Bot2/ALDY/releases"><img src="docs/assets/download-macos-ja.png" alt="macOS版ダウンロード (Apple Silicon)" width="360"></a>
  &nbsp;
  <a href="https://github.com/Hun-Bot2/ALDY/releases"><img src="docs/assets/download-windows-ja.png" alt="Windows版ダウンロード (x64)" width="360"></a>
</p>
<p align="center">
  <a href="https://aldy.hun-bot.dev/ja/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/home-ja-dark.svg"><img src="docs/assets/home-ja-light.svg" alt="ホームページ: aldy.hun-bot.dev/ja" width="360"></picture></a>
  &nbsp;
  <a href="https://github.com/Hun-Bot2/ALDY/releases"><picture><source media="(prefers-color-scheme: dark)" srcset="https://aldy.hun-bot.dev/badge/downloads-ja-dark.svg"><img src="https://aldy.hun-bot.dev/badge/downloads-ja-light.svg" alt="インストーラーの累計ダウンロード数" width="360"></picture></a>
</p>

ALDY は、毎日解いたアルゴリズム問題を Markdown で記録し、その記録だけをもとに次に解く Codeforces・AtCoder・Baekjoon(백준)の問題をおすすめするデスクトップアプリです。

[使い方](docs/guide/ja.md) · [推薦の仕組み](research/evidence/MECHANISM.md) · [構成](docs/architecture.md) · [開発環境](CONTRIBUTING.md)

## インストール

**macOS (Apple Silicon)**: ALDY は Apple の公証を受けていないため、初回だけ macOS が起動をブロックします。

1. `.dmg` を開き、ALDY を「アプリケーション」フォルダに移動します。
2. ALDY を起動し、警告が表示されたら「完了」を押して閉じます。
3. システム設定 › プライバシーとセキュリティ を開き、下の「セキュリティ」にある **このまま開く** を押します。
4. パスワードを入力して、もう一度「開く」を押します。次回からはそのまま起動します。

**Windows (x64)**: `ALDY_<バージョン>_x64-setup.exe` を実行します。署名のないインストーラーのため、SmartScreen が表示されたら **詳細情報 › 実行** を押します。

## 動画

アプリの紹介は2倍速です。アプリは韓国語の画面で表示されています。

### アプリの紹介 · v0.1.8

ダッシュボードでおすすめの理由を見て、コードワークスペースで Baekjoon の問題を開き、タイマーをつけます。続いて学習カレンダー、コンテスト日程、問題探索、学習管理（復習と制限時間）を順に見せます。

<p align="center"><img src="docs/assets/demo-tour.gif" alt="ALDY v0.1.8 のダッシュボード、コードワークスペース、学習カレンダー、コンテスト日程、問題探索、学習管理を順に見せる画面の録画（2倍速）" width="88%"></p>

## 画面

<p align="center">
  <img src="docs/assets/screens/survey.jpg" alt="初期アンケート: 目的、レベル、レーティング、目標日、1日の学習時間" width="48%">
  <img src="docs/assets/screens/dashboard.jpg" alt="ダッシュボード: 今日のおすすめとその理由" width="48%">
</p>
<p align="center">
  <img src="docs/assets/screens/record.jpg" alt="コードワークスペース: タイマーをつけて解いた Baekjoon の問題の記録とコード" width="48%">
  <img src="docs/assets/screens/calendar.jpg" alt="学習カレンダー: 曜日ごとの学習計画、解いた問題、今日の復習" width="48%">
</p>
<p align="center">
  <img src="docs/assets/screens/analytics.jpg" alt="学習管理: 解いた問題、年間アクティビティ、最近の解答" width="48%">
  <img src="docs/assets/screens/settings.jpg" alt="設定: アカウントと solved.ac 接続（ALDYでログインまたは自分のキー）" width="48%">
</p>
<p align="center">初期アンケート · ダッシュボード · コードワークスペース · 学習カレンダー · 学習管理 · 設定<br>7週間 Baekjoon の問題を解いた、架空の学習者の画面です。</p>

## 使い方の流れ

<p align="center"><img src="docs/assets/flow-ja.png" alt="学習者がアンケートに答えると推薦エンジンが今日のおすすめを作り、問題を解いて記録しコミットすると学習記録DBが更新され、次のおすすめにつながる" width="100%"></p>

1. **初期アンケート**: 学習の目的(コーディングテスト、コンテストのレーティング、基礎)、解く場所、レベル、目標日、1日の学習時間に答えます。目標のレーティングやティアも書けます。必須は目的だけで、回答はこのPCにだけ保存されます。
2. **推薦エンジン**: アンケートと学習記録から、概念ごとの習熟度と問題ごとの解ける確率を計算します。
3. **今日のおすすめ**: ダッシュボードに今日解く問題とおすすめの理由が表示されます。
4. **問題を開く**: コードワークスペースで問題を開くか URL を貼り付け、解き始めるときに**タイマー開始**を押します。おすすめの問題が難しすぎるときは**難しいので見送る**を押すと、次の問題が出ます。
5. **解法を書く**: Markdown の記録にコードを貼り付け、その上に解き方を書きます。
6. **概念を選ぶ**: アプリが提案した概念チップから合うものを選びます。複数選んでもかまいません。
7. **コミット**: Ctrl+Enter でコミットすると、記録が自分の Git リポジトリに残ります。
8. **学習記録DB**: コミットした記録(解いた問題、時間、概念)がこのPCの SQLite データベースに入ります。
9. **次のおすすめ**: 記録が増えると、次のおすすめが計算し直されます。同じ記録は学習カレンダー、学習管理、問題探索、コンテストの画面でも見られます。

<!-- evidence:start -->
## おすすめの仕組み

<p align="center"><img src="docs/assets/evidence/mechanism-ja-light.svg" alt="解答記録から概念、実力推定、候補の絞り込み、スコア、順位までの6段階と基準別の重み" width="100%"></p>

- 自力で解いた問題、AI や検索の助けを借りて解いた問題、解けなかった問題を分けて記録します。実力は自力で解くと上がり、助けを借りたときと解けなかったときは下がります。後の2つは復習にもう一度出ます。
- スコアは基準の加重和です。重みは手動で決めた値です。
- 解いた問題と、直近30日以内に推薦した問題は除きます。Baekjoon は solved.ac のレベルで推薦します。コーディングテストを複数のサイトで準備する場合は、ほかのサイトの問題もこのレベルに換算して一緒に選びます。

## 検証した結果

- **概念タグの提案**: 保存時に提案するタグ5件に正解の概念が入った割合は 87.6% です（公開解答記事 97 件中 85 件、95%信頼区間 81–95%）。
- **推薦の計算時間**: 新規プロセスでの推薦1回は中央値 321.4 ms、p90 334.1 ms です（20回）。
- **実力に合うおすすめ**: 仮想の学習者50,000人にすすめた問題の84%が実力に合っていました（解ける確率30–70%）。v0.1.6 の方法は57%です。

スコアの計算式、問題カタログ、評価データと指標、再現方法は[推薦の仕組みと検証](https://aldy.hun-bot.dev/ja/research/)にあります。
スクリプトとデータは [research/evidence](research/evidence/README.md) にあります。
<!-- evidence:end -->

<p align="center"><img src="hosted/public/boj/logo.png" alt="Baekjoon Online Judge" height="48"><br><sub>Baekjoon の問題の出典は <a href="https://www.acmicpc.net">Baekjoon Online Judge</a> です。ALDY는 백준 온라인 저지의 공식 앱이나 제휴 앱이 아닙니다（ALDY は Baekjoon Online Judge の公式アプリや提携アプリではありません）。</sub></p>

## 貢献とライセンス

- **貢献**: バグ報告、機能の提案、コードの貢献を歓迎します。まず[貢献ガイド](CONTRIBUTING.md)（韓国語）をお読みください。
- **ライセンス**: コードは [Apache-2.0](LICENSE)、文書は [CC BY 4.0](LICENSE-DOCS) に従います。ALDY の名前とロゴは、どちらのライセンスにも含まれません。詳しくは [NOTICE](NOTICE) をご覧ください。

<p align="center">Contact · <a href="mailto:contact@hun-bot.dev">contact@hun-bot.dev</a></p>
