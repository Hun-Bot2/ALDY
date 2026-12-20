<p align="center"><img src="branding/banner.png" alt="ALDY — Algorithm Daily" width="100%"></p>

<p align="center"><a href="README.md">한국어</a> · <a href="README.en.md">English</a> · <b>日本語</b></p>

<p align="center">
  <a href="https://github.com/Hun-Bot2/ALDY/releases"><img src="docs/assets/download-macos-ja.png" alt="macOS版ダウンロード (Apple Silicon)" width="360"></a>
  &nbsp;
  <a href="https://github.com/Hun-Bot2/ALDY/releases"><img src="docs/assets/download-windows-ja.png" alt="Windows版ダウンロード (x64)" width="360"></a>
</p>
<p align="center">
  <a href="https://github.com/Hun-Bot2/ALDY/releases"><img alt="最新版のダウンロード数" src="https://img.shields.io/github/downloads/Hun-Bot2/ALDY/latest/total?color=1f2328"></a>
</p>
<p align="center">
  <a href="https://aldy.hun-bot.dev/ja/"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/icon-homepage-dark.svg">
    <img src="docs/assets/icon-homepage-light.svg" alt="ホームページ" height="20" align="absmiddle">
  </picture></a>&nbsp;<a href="https://aldy.hun-bot.dev/ja/"><b>aldy.hun-bot.dev/ja</b></a>
</p>

ALDY は、毎日解いたアルゴリズム問題を Markdown で記録し、その記録だけをもとに次に解く Codeforces・AtCoder・Baekjoon(백준)の問題をおすすめするデスクトップアプリです。

## インストール

**macOS (Apple Silicon)**: ALDY は Apple の公証を受けていないため、初回だけ macOS が起動をブロックします。

1. `.dmg` を開き、ALDY を「アプリケーション」フォルダに移動します。
2. ALDY を起動し、警告が表示されたら「完了」を押して閉じます。
3. システム設定 › プライバシーとセキュリティ を開き、下の「セキュリティ」にある **このまま開く** を押します。
4. パスワードを入力して、もう一度「開く」を押します。次回からはそのまま起動します。

**Windows (x64)**: `ALDY_<バージョン>_x64-setup.exe` を実行します。署名のないインストーラーのため、SmartScreen が表示されたら **詳細情報 › 実行** を押します。

## 動画

アプリの紹介は2.5倍速、問題を解く動画2本は2倍速です。アプリは韓国語の画面で表示されています。

### アプリの紹介 · v0.1.6

ダッシュボード、設定、コードワークスペースで Baekjoon の問題を記録する場面、学習カレンダー、コンテスト日程、問題探索（概念マップと問題リスト）、学習管理を順に見せます。アカウント名と保存先のパスはモザイクをかけています。

<p align="center"><img src="docs/assets/demo-tour.gif" alt="ALDY v0.1.6 のダッシュボード、設定、コードワークスペース、学習カレンダー、コンテスト日程、問題探索、学習管理を順に見せる画面の録画（2.5倍速）" width="88%"></p>

### Baekjoon · 1158 ヨセフス問題

問題を開き、解法とコードを書き、タグを選んでコミットすると、学習カレンダーと学習管理に記録されるまでの流れです。

<p align="center"><img src="docs/assets/demo-baekjoon.gif" alt="Baekjoon 1158 を開いて解法を記録し、コミットしてから学習カレンダーと学習管理で確認する(2倍速)" width="88%"></p>

### Codeforces · 2284A1

同じ流れを Codeforces の問題で行います。保存時にアプリが提案したタグを選ぶ場面があります。

<p align="center"><img src="docs/assets/demo-codeforces.gif" alt="Codeforces 2284A1 を開いて解法を記録し、タグを選んでコミットしてから学習カレンダーと学習管理で確認する(2倍速)" width="88%"></p>

## 画面

<p align="center">
  <img src="docs/assets/screens/survey.jpg" alt="初期アンケート: 目的、レベル、レーティング、目標日、1日の学習時間" width="32%">
  <img src="docs/assets/screens/dashboard.jpg" alt="ダッシュボード: 今日のおすすめとその理由" width="32%">
  <img src="docs/assets/screens/workspace.jpg" alt="コードワークスペース: 解答リポジトリの接続" width="32%">
</p>
<p align="center">
  <img src="docs/assets/screens/calendar.jpg" alt="学習カレンダー: 曜日ごとの学習計画と予定の問題" width="32%">
  <img src="docs/assets/screens/analytics.jpg" alt="学習管理: 解いた問題、年間アクティビティ、最近の解答" width="32%">
  <img src="docs/assets/screens/settings.jpg" alt="設定: アカウントと solved.ac 接続（ALDYでログインまたは自分のキー）" width="32%">
</p>
<p align="center">初期アンケート · ダッシュボード · コードワークスペース · 学習カレンダー · 学習管理 · 設定</p>

## 使い方の流れ

<p align="center"><img src="docs/assets/flow-ja.png" alt="学習者がアンケートに答えると推薦エンジンが今日のおすすめを作り、問題を解いて記録しコミットすると学習記録DBが更新され、次のおすすめにつながる" width="100%"></p>

1. **初期アンケート**: 学習の目的(コーディングテスト、コンテストのレーティング、基礎)、レベル、目標日、1日の学習時間、任意で Codeforces・AtCoder の目標レーティングに答えます。必須は目的だけで、回答はこのPCにだけ保存されます。
2. **推薦エンジン**: アンケートと学習記録から、概念ごとの習熟度と問題ごとの解ける確率を計算します。
3. **今日のおすすめ**: ダッシュボードに今日解く問題とおすすめの理由が表示されます。
4. **問題を開く**: コードワークスペースで問題を開くか、URL を貼り付けます。
5. **解法を書く**: Markdown の記録にコードを貼り付け、その上に解き方を書きます。
6. **概念を選ぶ**: アプリが提案した概念チップから合うものを選びます。複数選んでもかまいません。
7. **コミット**: Ctrl+Enter でコミットすると、記録が自分の Git リポジトリに残ります。
8. **学習記録DB**: コミットした記録(解いた問題、時間、概念)がこのPCの SQLite データベースに入ります。
9. **次のおすすめ**: 記録が増えると、次のおすすめが計算し直されます。同じ記録は学習カレンダー、学習管理、問題探索、コンテストの画面でも見られます。

<!-- evidence:start -->
## おすすめの仕組み

<p align="center"><img src="docs/assets/evidence/mechanism-ja-light.svg" alt="解答記録から概念、実力推定、候補の絞り込み、スコア、順位までの6段階と基準別の重み" width="100%"></p>

- 解いた記録だけを使います。保存時に AI や検索の助けを借りたかを選び、実力は自力で解いた問題で上がります。助けを借りた問題は復習の対象になります。
- スコアは基準の加重和です。重みは手動で決めた値です。
- 解いた問題と、直近30日以内に推薦した問題は除きます。Baekjoon は solved.ac のレベル軸で別に推薦します。

## 検証した結果

- **概念タグの提案**: 保存時に提案するタグ5件に正解の概念が入った割合は 87.6% です（公開解答記事 97 件中 85 件、95%信頼区間 81–95%）。
- **推薦の計算時間**: 新規プロセスでの推薦1回は中央値 348.9 ms、p90 393.5 ms です（20回）。
- **実際の推薦1件**: アプリが 2026-12-10 に保存した推薦では、1位の問題の推定正解確率が 72%、残りの候補15件が 41% でした（目標 70%）。

スコアの計算式、問題カタログ、評価データと指標、再現方法は[推薦の仕組みと検証](https://aldy.hun-bot.dev/ja/research/)にあります。
スクリプトとデータは [research/evidence](research/evidence/README.md) にあります。
<!-- evidence:end -->

<p align="center"><img src="hosted/public/boj/logo.png" alt="Baekjoon Online Judge" height="48"><br><sub>Baekjoon の問題の出典は <a href="https://www.acmicpc.net">Baekjoon Online Judge</a> です。ALDY는 백준 온라인 저지의 공식 앱이나 제휴 앱이 아닙니다（ALDY は Baekjoon Online Judge の公式アプリや提携アプリではありません）。</sub></p>

<p align="center">Contact · <a href="mailto:contact@hun-bot.dev">contact@hun-bot.dev</a></p>
