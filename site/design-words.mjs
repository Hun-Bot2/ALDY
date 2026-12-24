// The design page's texts in English and Japanese, by their Korean text in render-design.mjs. A text missing here stops the build.
export const DESIGN_WORDS = {
  // headings
  '보이는 것': ['What you see', '見えるもの'], '뜻': ['What it means', '意味'], '이렇게 정한 이유': ['Why', 'こう決めた理由'], '채널': ['Channel', 'チャンネル'], '나타내는 값': ['Shows', '表す値'],
  '이유': ['Why', '理由'], '모양': ['Shape', '形'], '이 페이지의 내용': ['On this page', 'このページの内容'],
  '마크와 채널': ['Marks and channels', 'マークとチャンネル'], '오늘의 학습': ['Today\'s learning', '今日の学習'], '문제 아이콘': ['Problem icons', '問題のアイコン'],
  '개념 연결망': ['Concept network', '概念ネットワーク'], '숙련도와 달력': ['Mastery and calendar', '習熟度とカレンダー'], '색': ['Colour', '色'], '버튼': ['Buttons', 'ボタン'], '화면과 글': ['Layout and words', '画面と文章'],

  // marks and channels
  '화면에 그린 점, 선, 면이 <b>마크</b>이고, 그 마크의 위치, 크기, 모양, 색이 <b>채널</b>입니다. 무엇을 보여 줄지 먼저 정하고, 그 값에 맞는 채널을 고릅니다.': [
    'A point, line or area drawn on the screen is a <b>mark</b>. Its position, size, shape and colour are its <b>channels</b>. '
      + 'We decide what to show first, then choose the channel that fits the value.',
    '画面に描いた点、線、面が<b>マーク</b>で、その位置、大きさ、形、色が<b>チャンネル</b>です。何を見せるかを先に決め、その値に合うチャンネルを選びます。'],
  '위치, 길이, 굵기': ['Position, length, width', '位置、長さ、太さ'], '양: 얼마나 큰가': ['Amount: how much', '量：どれだけ大きいか'],
  '사람은 위치와 길이의 차이를 색의 진하기보다 정확하게 읽습니다. <a href="https://doi.org/10.1080/01621459.1984.10478080">Cleveland &amp; McGill, 1984</a>': [
    'People read differences in position and length more accurately than differences in shade. <a href="https://doi.org/10.1080/01621459.1984.10478080">Cleveland &amp; McGill, 1984</a>',
    '人は位置と長さの違いを、色の濃さの違いより正確に読み取ります。<a href="https://doi.org/10.1080/01621459.1984.10478080">Cleveland &amp; McGill, 1984</a>'],
  '모양, 색상': ['Shape, hue', '形、色相'], '종류: 무엇인가': ['Kind: what it is', '種類：何か'],
  '종류에는 크고 작음이 없으므로, 순서가 느껴지지 않는 채널을 씁니다. <a href="https://www.cs.ubc.ca/~tmm/talks/vad/VAD-marks.pdf">Munzner, Visualization Analysis and Design</a>': [
    'Kinds have no larger or smaller, so they get channels without an order. <a href="https://www.cs.ubc.ca/~tmm/talks/vad/VAD-marks.pdf">Munzner, Visualization Analysis and Design</a>',
    '種類には大小がないので、順序を感じさせないチャンネルを使います。<a href="https://www.cs.ubc.ca/~tmm/talks/vad/VAD-marks.pdf">Munzner, Visualization Analysis and Design</a>'],
  '채움, 테두리': ['Fill, outline', '塗り、枠線'], '상태: 했는가, 오늘인가': ['State: done, or due today', '状態：済んだか、今日か'],
  '마크의 위치와 색은 그대로 두고 상태만 덧붙일 수 있습니다.': ['It adds a state while the mark keeps its position and colour.', 'マークの位置と色はそのままで、状態だけを加えられます。'],

  // today's learning
  '왼쪽 두 칸은 밀린 문제와 오늘 복습, 오른쪽 두 칸은 새로 추천한 문제와 그 이유입니다. 띠를 보면 왜 골랐는지 알 수 있습니다.': [
    'The two columns on the left are carried-over problems and today\'s reviews. The two on the right are the reasons and the newly recommended problems. The bands show why each was picked.',
    '左の2列は持ち越した問題と今日の復習、右の2列はおすすめの根拠と新しい推薦候補です。帯を見ると、なぜ選んだのかが分かります。'],
  '대시보드의 오늘의 학습. 밀린 문제, 오늘 복습, 추천 근거, 추천 후보의 네 칸': [
    'Today\'s learning on the dashboard, in four columns: carried-over problems, review today, recommendation basis, recommended',
    'ダッシュボードの今日の学習。持ち越した問題、今日の復習、おすすめの根拠、推薦候補の4列'],
  '가로 위치': ['Horizontal position', '横の位置'], '지금 할 일의 종류': ['The kind of task', '今することの種類'],
  '밀린 문제, 오늘 복습, 추천 순서로 놓아 왼쪽부터 읽으면 됩니다.': ['Carried-over problems, reviews, then new picks: read from the left.', '持ち越した問題、今日の復習、おすすめの順に置いてあり、左から読めます。'],
  '원은 밀린 문제와 복습, 마름모는 새 추천': ['Circles are carried-over problems and reviews, diamonds are new picks', '丸は持ち越した問題と復習、ひし形は新しいおすすめ'],
  '색을 구별하기 어려워도 모양으로 알 수 있습니다.': ['The shape tells them apart even when the colours are hard to tell.', '色の区別が難しくても、形で分かります。'],
  '띠의 굵기': ['Width of a band', '帯の太さ'], '그 기준이 점수에 보탠 크기': ['How much the criterion added to the score', 'その基準がスコアに加えた大きさ'],
  '가장 굵은 띠가 이 문제를 고른 가장 큰 이유입니다.': ['The widest band is the main reason for the pick.', '一番太い帯が、この問題を選んだ最大の理由です。'],
  '띠의 색과 기호': ['Colour and symbol of a band', '帯の色と記号'], '기준의 종류: 학습 순서, 레벨 맞음, 많이 푼 문제': ['The criterion: study order, level fit, often solved', '基準の種類：学習の順序、レベルの適合、よく解かれる問題'],
  '문제 상세 창의 점수표에서도 같은 색과 기호를 씁니다. 빨강과 초록을 구별하기 어려운 눈에도 나뉘는 색으로 골랐습니다.': [
    'The score table in a problem\'s details uses the same colours and symbols. The colours stay apart for eyes that cannot tell red from green.',
    '問題の詳細のスコア表でも同じ色と記号を使います。赤と緑の区別が難しい目にも見分けられる色を選びました。'],

  // icons
  '문제 이름 옆의 작은 아이콘 하나가 그 문제의 현재 상태입니다. 마우스를 올리면 뜻과 이유가 글로 나옵니다.': [
    'One small icon beside a problem\'s name shows its state. Point at it to read what it means and why.', '問題名の横にある小さなアイコン1つが、その問題の今の状態です。マウスを載せると、意味と理由が文章で出ます。'],
  '복습, 밀린 문제, 추천': ['Review, carried over, recommended', '復習、持ち越した問題、おすすめ'],
  '글자 배지는 문제 이름을 밀어냈습니다. 모양만 남기고 글은 필요할 때 보입니다.': ['Badges with words pushed the problem\'s name aside. The shape stays and the words come when needed.', '文字のバッジは問題名を押しのけていました。形だけを残し、文章は必要なときに出します。'],
  '주황': ['Orange', 'オレンジ'], '오늘 할 문제': ['A problem for today', '今日する問題'],
  '같은 모양에 색만 바꿔, 목록에서 오늘 할 것이 먼저 눈에 들어옵니다.': ['The shape is the same and only the colour changes, so today\'s problems stand out in a list.', '形は同じで色だけを変え、一覧の中で今日する問題が先に目に入ります。'],
  '점 두 개': ['Two dots', '2つの点'], '복습 단계: 같은 문제, 비슷한 문제': ['Review step: the same problem, then a similar one', '復習の段階：同じ問題、似た問題'],
  '단계가 둘뿐이라 숫자보다 점이 짧습니다.': ['With only two steps, dots are shorter than numbers.', '段階は2つだけなので、数字より点のほうが短くなります。'],

  // network
  '같은 문제에 자주 함께 나오는 개념을 선으로 이은 지도입니다. 개념을 누르면 풀어 볼 문제가 나옵니다.': [
    'A map that links concepts often found in the same problem. Press a concept to see problems to solve.', '同じ問題によく一緒に出る概念を線でつないだ地図です。概念を押すと、解いてみる問題が出ます。'],
  '개념 연결망에서 Greedy를 누른 화면': ['The concept network after pressing Greedy', '概念ネットワークで Greedy を押した画面'],
  '원의 넓이': ['Area of a circle', '円の面積'], '그 개념의 문제 수': ['Number of problems of the concept', 'その概念の問題数'],
  '정확한 수보다 많고 적음이 중요한 값이라 넓이로 충분합니다. 정확한 수는 누르면 글로 나옵니다.': [
    'Many or few matters more than the exact number, so area is enough. The number appears when you press it.', '正確な数より多いか少ないかが大事なので、面積で十分です。正確な数は押すと文字で出ます。'],
  '선의 굵기': ['Width of a line', '線の太さ'], '두 개념이 함께 나오는 정도': ['How often two concepts come together', '2つの概念が一緒に出る度合い'],
  '굵은 선을 따라가면 함께 공부하기 좋은 개념이 보입니다.': ['Follow the wide lines to find concepts to study together.', '太い線をたどると、一緒に勉強するとよい概念が見えます。'],
  '함께 나오는 개념끼리의 묶음': ['Groups of concepts that come together', '一緒に出る概念のまとまり'],
  '주황과 빨강은 쓰지 않습니다. 주황은 오늘, 빨강은 오류와 밀린 문제에 씁니다.': ['Orange and red are left out: orange is for today, red for errors and carried-over problems.', 'オレンジと赤は使いません。オレンジは今日、赤はエラーと持ち越した問題に使います。'],
  '채움': ['Fill', '塗り'], '칠한 원은 푼 기록이 있는 개념': ['A filled circle is a concept you have solved', '塗った円は、解いた記録がある概念'],
  '빈 원을 찾으면 아직 안 풀어 본 개념이 보입니다.': ['Empty circles are the concepts still to try.', '空の円を探すと、まだ解いていない概念が見えます。'],
  '주황 점선': ['Orange dashes', 'オレンジの点線'], '오늘 추천에 나온 개념': ['A concept in today\'s picks', '今日のおすすめに出た概念'],
  '묶음의 색을 가리지 않고 겹쳐 보일 수 있는 채널이 테두리입니다.': ['An outline can lie over a mark without hiding the colour of its group.', '枠線なら、まとまりの色を隠さずに重ねられます。'],

  // charts
  '비교하려는 값은 같은 눈금 위에 놓습니다. 위치를 이미 쓴 화면에서만 진하기를 씁니다.': ['Values to compare stand on one scale. Shade is used only where position is already taken.', '比べる値は同じ目盛りの上に置きます。位置をすでに使った画面でだけ、濃さを使います。'],
  '점의 가로 위치': ['Horizontal position of a dot', '点の横の位置'], '개념별 숙련도, 0에서 1': ['Mastery of a concept, 0 to 1', '概念ごとの習熟度、0から1'],
  '모든 개념이 한 눈금에 있어 어느 개념이 약한지 바로 비교됩니다.': ['Every concept is on one scale, so the weak ones show at once.', 'すべての概念が1つの目盛りにあるので、どの概念が弱いかをすぐ比べられます。'],
  '칸의 진하기': ['Shade of a cell', 'マスの濃さ'], '그날 푼 문제 수: 0, 1, 2, 3 이상': ['Problems solved that day: 0, 1, 2, 3 or more', 'その日に解いた問題数：0、1、2、3以上'],
  '칸의 위치가 이미 날짜입니다. 남은 채널 중에 순서가 느껴지는 것이 진하기입니다.': ['Position is already the date. Of the channels left, shade is the one with an order.', 'マスの位置はすでに日付です。残ったチャンネルの中で順序を感じさせるのが濃さです。'],

  // colour
  '화면의 틀은 무채색입니다. 색은 데이터, 오늘 할 일, <a href="#buttons">버튼의 역할</a>에만 씁니다.': [
    'The frame of the app has no colour. Colour is for data, for today, and for <a href="#buttons">what a button does</a>.', '画面の枠は無彩色です。色はデータ、今日すること、<a href="#buttons">ボタンの役割</a>にだけ使います。'],
  '먹색, 회색': ['Ink, grey', '墨色、グレー'], '탭, 링크, 구분선, 주요 버튼': ['Tabs, links, dividers, main buttons', 'タブ、リンク、区切り線、主なボタン'],
  '틀에 색이 없어야 데이터의 색이 보입니다.': ['Without colour in the frame, the colours of the data can be seen.', '枠に色がないと、データの色が見えます。'],
  '오늘': ['Today', '今日'],
  '날짜, 아이콘, 연결망의 테두리에서 같은 뜻입니다. 글자와 아이콘에는 더 진한 주황을 씁니다.': [
    'It means the same on dates, icons and outlines in the network. Text and icons use a darker orange.',
    '日付、アイコン、ネットワークの枠線で同じ意味です。文字とアイコンには、より濃いオレンジを使います。'],
  '기준 색': ['Criterion colours', '基準の色'], '추천 기준의 종류': ['The criteria of a pick', 'おすすめの基準の種類'],
  '난이도가 맞는지를 보는 기준은 백준, Codeforces, AtCoder에서 같은 파랑입니다. 다른 기준끼리는 색이 겹치지 않습니다.': [
    'The criterion for a fitting difficulty is the same blue for Baekjoon, Codeforces and AtCoder. No two other criteria share a colour.',
    '難易度が合うかを見る基準は、Baekjoon、Codeforces、AtCoder で同じ青です。ほかの基準どうしの色は重なりません。'],
  '티어 색': [
    'Tier colours',
    'ティアの色'], '백준은 solved.ac 티어, Codeforces와 AtCoder는 각 사이트의 레이팅 색': ['solved.ac tiers for Baekjoon, each site\'s rating colours for Codeforces and AtCoder',
    'Baekjoon は solved.ac のティア、Codeforces と AtCoder は各サイトのレーティングの色'],
  '이미 익숙한 색을 그대로 씁니다.': ['They are the colours learners already know.', 'すでに見慣れた色をそのまま使います。'],

  // buttons
  '버튼은 모양으로 중요한 정도를, 색으로 누르면 생기는 일을 나타냅니다.': ['A button\'s shape shows how important it is, and its colour what happens when you press it.', 'ボタンは、形で重要さを、色で押すと起きることを表します。'],
  '저장': ['Save', '保存'], '먹색 채움': ['Filled with ink', '墨色の塗り'], '그 구역에서 가장 먼저 할 일': ['The first thing to do in that area', 'その区画で最初にすること'],
  '한 구역에 하나만 둡니다. 여럿이면 무엇을 눌러야 할지 다시 찾게 됩니다.': ['One in each area. With several, you would have to look for the right one again.', '1つの区画に1つだけ置きます。いくつもあると、どれを押すかをまた探すことになります。'],
  '추천 후보 더 보기': ['Show more candidates', '候補をもっと見る'], '테두리': ['Outline', '枠線'], '그 밖의 일': ['Everything else', 'そのほかのこと'],
  '배경을 회색으로 채우면 누를 수 없는 버튼처럼 보여서, 흰 배경에 테두리만 둡니다.': ['A grey fill looks like a button that cannot be pressed, so it is an outline on white.', '背景をグレーで塗ると押せないボタンに見えるため、白い背景に枠線だけを付けます。'],
  '과거 백준 기록 가져오기': ['Import past Baekjoon solves', '過去の Baekjoon 記録を取り込む'], '파랑': ['Blue', '青'], '다른 사이트의 자료를 가져오기': ['Fetches something from another site', 'ほかのサイトの資料を取り込む'],
  '앱이 외부에 연결되는 순간을 누르기 전에 알 수 있습니다.': ['You know before pressing that the app will connect to the outside.', 'アプリが外部に接続することを、押す前に知ることができます。'],
  '배치 테스트 시작': ['Start placement test', 'プレースメントテストを始める'], '초록': ['Green', '緑'], '테스트 시작': ['Starts a test', 'テストの開始'],
  '시간이 드는 일을 시작한다는 표시입니다.': ['It marks the start of something that takes time.', '時間のかかることを始めるという印です。'],
  '안 푼 새 문제 비우기': ['Clear unsolved new problems', '未解決の新しい問題を消す'], '갈색': ['Brown', '茶色'], '저장된 값 바꾸기': ['Changes a saved value', '保存した値を変える'],
  '지금 있는 값이 달라지므로 한 번 더 보게 합니다.': ['The value you have now will change, so it asks for a second look.', '今ある値が変わるので、もう一度見てもらうための色です。'],
  '키 삭제': ['Delete saved key', '保存したキーを削除'], '빨강': ['Red', '赤'], '삭제, 로그아웃': ['Deletes or signs out', '削除、ログアウト'],
  '없어지는 일에만 씁니다. 색만으로 알리지 않도록 아이콘과 글자를 함께 둡니다.': ['Only for something that goes away. An icon and words stand with it, so colour is never the only sign.', 'なくなることにだけ使います。色だけに頼らないよう、アイコンと文字を一緒に置きます。'],
  '더 보기': ['More', 'その他'], '닫기': ['Close', '閉じる'], '마우스를 올렸을 때': ['Under the pointer', 'マウスを載せたとき'], '지금 누를 버튼 하나': ['The one button you are about to press', 'これから押すボタン1つ'],
  '테두리가 진해지고 옅은 바탕이 깔려, 나란히 있는 버튼과 헷갈리지 않습니다.': ['Its outline darkens over a light background, so it cannot be mistaken for the button next to it.', '枠線が濃くなり薄い背景が付くので、隣のボタンと間違えません。'],
  '받는 중': ['Fetching…', '取得中…'], '진행 중': ['At work', '進行中'], '일이 끝나기를 기다리는 중': ['Waiting for the work to finish', '終わるのを待っているところ'],
  '아이콘이 돌고 다시 눌리지 않습니다. 끝나면 결과가 글로 나옵니다.': ['The icon turns and the button cannot be pressed again. The result then appears in words.', 'アイコンが回り、もう一度は押せません。終わると結果が文章で出ます。'],
  '시각화 보기': ['Visual view', 'ビジュアル表示'], '전체 문제': ['Full problem list', '全問題リスト'], '탭': ['Tabs', 'タブ'], '굵은 글자와 밑줄이 지금 보는 화면': ['Bold with an underline is the view you are in', '太字と下線が今見ている画面'],
  '모든 화면의 탭이 같은 모양이라 어디서든 현재 위치를 찾을 수 있습니다.': ['Tabs look the same on every screen, so you can always tell where you are.', 'どの画面のタブも同じ形なので、どこでも今の位置が分かります。'],
  '난이도 표시하기': ['Show difficulty', '難易度を表示'], '스위치': ['Switch', 'スイッチ'], '꺼짐과 켜짐': ['Off and on', 'オフとオン'],
  '손잡이의 위치와 채움이 함께 바뀝니다. 켜면 그 화면에서 바로 적용됩니다.': ['The knob moves and the switch fills. It takes effect at once on the same screen.', 'つまみの位置と塗りが一緒に変わります。オンにすると、その画面ですぐ反映されます。'],

  // layout and words
  '<b>상자 대신 간격.</b> 관련 있는 것은 가까이 두고, 묶음 사이는 간격이나 얇은 선 하나로 나눕니다.': [
    '<b>Space instead of boxes.</b> Related things stand close together. Groups are parted by space or one thin line.', '<b>箱の代わりに間隔。</b>関係のあるものは近くに置き、まとまりの間は間隔か細い線1本で分けます。'],
  '<b>공간은 내용만큼.</b> 내용이 칸의 40%도 채우지 못하면 줄이거나 옆과 합칩니다.': [
    '<b>As much room as the content needs.</b> An area less than 40% full is made smaller or joined with its neighbour.', '<b>場所は内容の分だけ。</b>内容が枠の40%も埋めないなら、小さくするか隣とまとめます。'],
  '<b>숫자에는 뜻을.</b> "5"가 아니라 "5 · 자신 있어요"로 적습니다.': ['<b>Numbers with their meaning.</b> Not "5" but "5 · Confident".', '<b>数字には意味を。</b>「5」ではなく「5 · 自信がある」と書きます。'],
  '<b>숨긴 값은 글로.</b> 난이도를 숨기면 모자이크 대신 "난이도 미표시"라고 적고, 색과 범례에서도 숨깁니다.': [
    '<b>Hidden values in words.</b> A hidden difficulty reads "Difficulty hidden" instead of a blur, and its colour and legend are hidden too.',
    '<b>隠した値は言葉で。</b>難易度を隠すときは、ぼかしの代わりに「難易度非表示」と書き、色と凡例でも隠します。'],
  '<b>설명은 필요할 때.</b> 첫 화면에는 그림과 짧은 이름만 두고, 자세한 설명은 정보 버튼을 누르면 나옵니다.': [
    '<b>Explanations when needed.</b> The first view has pictures and short names. Details come when you press the information button.', '<b>説明は必要なときに。</b>最初の画面には図と短い名前だけを置き、詳しい説明は情報ボタンを押すと出ます。'],
};
