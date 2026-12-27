#!/usr/bin/env python3
"""README figures for all three languages.

  python3 docs/assets/tools/figures.py            # write docs/assets/*.drawio
  python3 docs/assets/tools/figures.py --render   # also export PNGs with the draw.io CLI

Numbers come from numbers.json. flow and results are drawn here; architecture.drawio and
download-*.drawio are hand-made Korean sources that are relabelled for English and Japanese.
"""
import json, re, shutil, subprocess, sys
from pathlib import Path
from xml.sax.saxutils import escape

TOOLS = Path(__file__).resolve().parent
ASSETS = TOOLS.parent
N = json.loads((TOOLS / "numbers.json").read_text())
LANGS = ("ko", "en", "ja")
FONT = {"ko": "Apple SD Gothic Neo", "en": "Apple SD Gothic Neo", "ja": "Hiragino Sans"}
INK, GREY, BLUE, EDGE, LINE = "#27313A", "#57606A", "#1F5FA8", "#46515B", "#8B95A1"
SITE = {"codeforces": "#1480C4", "atcoder": "#000000", "leetcode": "#F89F1B", "baekjoon": "#0076C0"}


def suffix(lang):
    return "" if lang == "ko" else f"-{lang}"


def fmt(x):
    return f"{x:g}"


def ratio(pct):
    """Nearest plain 'k times in n' for a percentage, e.g. 76 -> (3, 4)."""
    cands = [(1, 2), (2, 3), (3, 4), (4, 5), (5, 6), (7, 10), (9, 10)]
    return min(cands, key=lambda c: abs(c[0] / c[1] * 100 - pct))


def strings(lang):
    lat, tag, same, rnd, cal = fmt(N["latency_s"]), N["tag_top5_pct"], N["same_type_pct"], N["random_pct"], fmt(N["calibration_pp"])
    k, n = ratio(tag)
    total = f"{sum(N['catalog'].values()):,}"
    return {
        "ko": dict(
            group="ALDY 데스크톱 · 내 컴퓨터", learner="학습자", data="공개 플랫폼 데이터",
            sites="Codeforces · AtCoder · 백준 · solved.ac",
            steps=[("시작 설문", "목적 · 수준 · 목표 날짜"), ("추천 엔진", "개념 숙련도 · 풀 확률"), ("오늘의 추천", "대시보드"),
                   ("문제 열기", "코드 워크스페이스"), ("풀이 기록", "Markdown · 코드 위에 풀이"), ("개념 선택", "제안 칩 · 여러 개 가능"),
                   ("커밋", "Ctrl+Enter → 내 Git"), ("학습 기록 DB", "푼 문제 · 시간 · 개념")],
            menus=[("학습 캘린더", "푼 날 · 복습 일정"), ("학습 관리", "히트맵 · 개념별 숙련도"), ("문제 탐색", "추천 이유 그래프"),
                   ("대회 일정", "Codeforces · AtCoder")],
            next=("다음 추천", 82), views="같은 기록을 메뉴별로 보기",
            results="결과",
            tiles=[(f"{lat}초", "추천이 뜨는 시간", "노트북 기준<br>목표는 3초 이내"),
                   (f"{tag}%", "알고리즘 태그 자동 추천", f"풀이를 저장하면 태그를 골라 줌<br>{n}번 중 {k}번은 맞는 태그 포함"),
                   (f"{same}%", "방금 푼 문제와 같은 유형 추천", f"추천 3문제 중 같은 알고리즘 유형<br>무작위로 고르면 {rnd}%"),
                   (f"{cal}%p", "풀 확률 예측의 오차", "‘풀 확률 70%’라고 하면<br>실제로도 약 70%")],
            catalog=f"문제 카탈로그 · {total}문제 (번호 · 제목 · 링크 · 난이도, 본문 없음)",
            baekjoon="백준", baekjoon_note="내 solved.ac 연결로 이 컴퓨터에서 받아 옴"),
        "en": dict(
            group="ALDY desktop · your computer", learner="Learner", data="Public platform data",
            sites="Codeforces · AtCoder · Baekjoon · solved.ac",
            steps=[("Start survey", "Goal · level · target date"), ("Recommender", "Mastery · solve chance"), ("Today's picks", "Dashboard"),
                   ("Open a problem", "Code workspace"), ("Write it up", "Markdown · notes over code"), ("Pick concepts", "Suggested chips · pick several"),
                   ("Commit", "Ctrl+Enter → your Git"), ("Study record DB", "Problems · time · concepts")],
            menus=[("Study calendar", "Solve days · reviews"), ("Progress", "Heatmap · concept mastery"), ("Explore", "Why-recommended graph"),
                   ("Contests", "Codeforces · AtCoder")],
            next=("Next picks", 96), views="Same records, four views",
            results="Results",
            tiles=[(f"{lat} s", "Time to show picks", "On a laptop<br>Target: under 3 s"),
                   (f"{tag}%", "Automatic algorithm tags", f"Suggests 5 tags when you save<br>Right tag included {k} times in {n}"),
                   (f"{same}%", "Same-type picks", f"Picks of the type you just solved<br>Random choice: {rnd}%"),
                   (f"{cal} pp", "Solve-chance error", "‘70% chance’ means<br>about 70% in practice")],
            catalog=f"Problem catalog · {total} problems (ID · title · link · difficulty; no statements)",
            baekjoon="Baekjoon", baekjoon_note="Fetched on your computer through your solved.ac account"),
        "ja": dict(
            group="ALDY デスクトップ · 自分のPC", learner="学習者", data="公開データ",
            sites="Codeforces · AtCoder · Baekjoon · solved.ac",
            steps=[("初期アンケート", "目的 · レベル · 目標日"), ("推薦エンジン", "習熟度 · 解ける確率"), ("今日のおすすめ", "ダッシュボード"),
                   ("問題を開く", "コードワークスペース"), ("解法を書く", "Markdown · コードの上に解説"), ("概念を選ぶ", "候補チップ · 複数選択可"),
                   ("コミット", "Ctrl+Enter → 自分のGit"), ("学習記録DB", "解いた問題 · 時間 · 概念")],
            menus=[("学習カレンダー", "解いた日 · 復習予定"), ("学習管理", "ヒートマップ · 概念別習熟度"), ("問題探索", "おすすめ理由のグラフ"),
                   ("コンテスト", "Codeforces · AtCoder")],
            next=("次のおすすめ", 120), views="同じ記録を4つの画面で見る",
            results="結果",
            tiles=[(f"{lat}秒", "おすすめ表示までの時間", "ノートPCで計測<br>目標は3秒以内"),
                   (f"{tag}%", "アルゴリズムタグの自動提案", f"保存するとタグを5つ提案<br>{n}回中{k}回は正しいタグを含む"),
                   (f"{same}%", "同じ種類の問題のおすすめ", f"直前の問題と同じ種類の割合<br>ランダムなら{rnd}%"),
                   (f"{cal}pt", "解ける確率の予測誤差", "「解ける確率70%」なら<br>実際にも約70%")],
            catalog=f"問題カタログ · {total}問 (番号 · タイトル · リンク · 難易度、問題文なし)",
            baekjoon="Baekjoon", baekjoon_note="自分の solved.ac 連携でこのPCに取得"),
    }[lang]


def esc(s):
    return escape(s, {'"': "&quot;"})


class Drawing:
    def __init__(self):
        self.cells, self.n = [], 0

    def v(self, val, x, y, w, h, style):
        self.n += 1
        i = f"v{self.n}"
        self.cells.append(f'<mxCell id="{i}" value="{esc(val)}" style="{style}" vertex="1" parent="1">'
                          f'<mxGeometry x="{x}" y="{y}" width="{w}" height="{h}" as="geometry"/></mxCell>')
        return i

    def e(self, a, b, pts=(), dashed=False, exit=None, entry=None):
        self.n += 1
        ex = f"exitX={exit[0]};exitY={exit[1]};" if exit else ""
        en = f"entryX={entry[0]};entryY={entry[1]};" if entry else ""
        p = "".join(f'<mxPoint x="{x}" y="{y}"/>' for x, y in pts)
        arr = f'<Array as="points">{p}</Array>' if pts else ""
        self.cells.append(f'<mxCell id="e{self.n}" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;endArrow=block;endFill=1;'
                          f'endSize=7;strokeColor={EDGE};strokeWidth=1.6;{"dashed=1;" if dashed else ""}{ex}{en}" edge="1" parent="1" '
                          f'source="{a}" target="{b}"><mxGeometry relative="1" as="geometry">{arr}</mxGeometry></mxCell>')

    def save(self, path, w, h):
        path.write_text(f'<mxfile host="Electron"><diagram id="d" name="README"><mxGraphModel grid="0" page="1" pageWidth="{w}" '
                        f'pageHeight="{h}" background="#FFFFFF"><root><mxCell id="0"/><mxCell id="1" parent="0"/>'
                        f'{"".join(self.cells)}</root></mxGraphModel></diagram></mxfile>')


def flow(lang):
    s, font = strings(lang), FONT[lang]
    T = f"text;html=1;strokeColor=none;fillColor=none;whiteSpace=wrap;fontFamily={font};"
    ICON = "sketch=0;outlineConnect=0;gradientColor=none;strokeColor=none;html=1;aspect=fixed;"
    BADGE = f"html=1;fillColor={BLUE};strokeColor=none;fontColor=#FFFFFF;fontStyle=1;fontSize=14;align=center;verticalAlign=middle;fontFamily={font};"
    d = Drawing()
    COL, ROW = [300, 520, 740, 960], [150, 330, 505]

    def node(shape, num, label, sub, cx, cy, col=INK):
        full = shape if shape.startswith("mxgraph.") else "mxgraph.aws4." + shape
        i = d.v("", cx - 24, cy - 24, 48, 48, f"shape={full};{ICON}fillColor={col};")
        if num:
            d.v(str(num), cx - 58, cy - 30, 24, 24, BADGE)
        d.v(label, cx - 100, cy + 30, 200, 24, T + f"align=center;verticalAlign=top;fontSize=17;fontStyle=1;fontColor={INK};")
        if sub:
            d.v(sub, cx - 100, cy + 56, 200, 40, T + f"align=center;verticalAlign=top;fontSize=14;fontColor={GREY};")
        return i

    d.v(s["group"], 190, 75, 880, 540, f"html=1;fillColor=none;strokeColor={LINE};strokeWidth=1.2;align=left;verticalAlign=top;"
        f"spacingLeft=14;spacingTop=8;fontSize=16;fontStyle=1;fontColor={GREY};fontFamily={font};")
    user = node("user", 0, s["learner"], "", 80, 150)
    data = node("globe", 0, s["data"], "", COL[1] + 330, ROW[0] - 120)
    d.v(s["sites"], COL[1] + 170, ROW[0] - 64, 320, 22, T + f"align=center;verticalAlign=top;fontSize=14;fontColor={GREY};")
    shapes = ["checklist", "analytics", "lightbulb", "client", "documents", "checklist", "git_repository", "generic_database"]
    where = [(COL[0], ROW[0]), (COL[1], ROW[0]), (COL[2], ROW[0]), (COL[3], ROW[0]),
             (COL[3], ROW[1]), (COL[2], ROW[1]), (COL[1], ROW[1]), (COL[0], ROW[1])]
    st = [node(shapes[k], k + 1, lab, sub, *where[k]) for k, (lab, sub) in enumerate(s["steps"])]
    menu_shapes = ["mxgraph.office.concepts.calendar", "analytics", "search_documents", "event_event_based"]
    mid = [node(menu_shapes[k], 0, lab, sub, COL[k], ROW[2], GREY) for k, (lab, sub) in enumerate(s["menus"])]
    s1, s2, s3, s4, s5, s6, s7, s8 = st
    d.e(user, s1); d.e(s1, s2); d.e(s2, s3); d.e(s3, s4)
    d.e(s4, s5, pts=[(COL[3] + 80, ROW[0]), (COL[3] + 80, ROW[1])], exit=(1, 0.5), entry=(1, 0.5))
    d.e(s5, s6); d.e(s6, s7); d.e(s7, s8)
    d.e(data, s2, dashed=True)
    mid_y = ROW[0] + (ROW[1] - ROW[0]) // 2 + 20
    d.e(s8, s2, pts=[(COL[0], mid_y), (COL[1] - 85, mid_y), (COL[1] - 85, ROW[0] + 16)], exit=(0.5, 0), entry=(0, 0.83))
    d.v("9", COL[0] + 40, mid_y - 12, 24, 24, BADGE)
    label, width = s["next"]
    d.v(label, COL[0] + 68, mid_y - 13, width, 26, f"text;html=1;strokeColor=none;fillColor=#FFFFFF;whiteSpace=wrap;fontFamily={font};"
        f"align=center;verticalAlign=middle;fontSize=15;fontStyle=1;fontColor={INK};")
    d.v(s["views"], COL[1], ROW[2] - 78, COL[2] - COL[1], 24, T + f"align=center;verticalAlign=middle;fontSize=15;fontStyle=1;fontColor={GREY};")
    d.e(s8, mid[0], dashed=True, pts=[(COL[0] - 95, ROW[1]), (COL[0] - 95, ROW[2])], exit=(0, 0.5), entry=(0, 0.5))
    d.save(ASSETS / f"flow{suffix(lang)}.drawio", 1090, 640)


def results(lang):
    s, font = strings(lang), FONT[lang]
    T = f"text;html=1;strokeColor=none;fillColor=none;whiteSpace=wrap;fontFamily={font};"
    d = Drawing()
    d.v(s["results"], 0, 0, 960, 34, T + f"align=left;verticalAlign=middle;fontSize=22;fontStyle=1;fontColor={INK};")
    for i, (big, mean, note) in enumerate(s["tiles"]):
        x = i * 240
        d.v(big, x, 46, 232, 56, T + f"align=left;verticalAlign=middle;fontSize=44;fontStyle=1;fontColor={INK};")
        d.v(mean, x, 106, 232, 26, T + f"align=left;verticalAlign=top;fontSize=17;fontStyle=1;fontColor={INK};")
        d.v(note, x, 134, 226, 44, T + f"align=left;verticalAlign=top;fontSize=14;fontColor={GREY};")
    y0 = 210
    d.v(s["catalog"], 0, y0, 960, 34, T + f"align=left;verticalAlign=middle;fontSize=20;fontStyle=1;fontColor={INK};")
    rows = [("Codeforces", "codeforces"), ("AtCoder", "atcoder"), ("LeetCode", "leetcode")]
    top, max_w = max(N["catalog"].values()), 560
    for i, (name, key) in enumerate(rows):
        y, v = y0 + 50 + i * 44, N["catalog"][key]
        bw = round(max_w * v / top)
        d.v(name, 0, y, 140, 32, T + f"align=right;verticalAlign=middle;fontSize=17;fontColor={INK};")
        d.v("", 160, y + 5, bw, 22, f"html=1;fillColor={SITE[key]};strokeColor=none;")
        d.v(f"{v:,}", 160 + bw + 12, y, 120, 32, T + f"align=left;verticalAlign=middle;fontSize=17;fontStyle=1;fontColor={INK};")
    y = y0 + 50 + 3 * 44
    d.v(s["baekjoon"], 0, y, 140, 32, T + f"align=right;verticalAlign=middle;fontSize=17;fontColor={INK};")
    d.v("", 160, y + 5, 22, 22, f"html=1;fillColor={SITE['baekjoon']};strokeColor=none;")
    d.v(s["baekjoon_note"], 194, y, 700, 32, T + f"align=left;verticalAlign=middle;fontSize=16;fontColor={GREY};")
    d.save(ASSETS / f"results{suffix(lang)}.drawio", 960, y + 40)


RELABEL = {
    "en": {"학습자": "Learner", "ALDY 데스크톱": "ALDY desktop", "Markdown 기록<br>(내 Git)": "Markdown notes<br>(your Git)",
           "학습 기록 DB<br>(SQLite)": "Study record DB<br>(SQLite)", "추천기": "Recommender", "OS 키체인": "OS keychain",
           "공개 플랫폼 데이터": "Public platform data", "다음 문제 · 약 {lat}초": "Next problem · about {lat} s",
           "macOS용 다운로드": "Download for macOS", "Windows용 다운로드": "Download for Windows"},
    "ja": {"학습자": "学習者", "ALDY 데스크톱": "ALDY デスクトップ", "Markdown 기록<br>(내 Git)": "Markdown記録<br>(自分のGit)",
           "학습 기록 DB<br>(SQLite)": "学習記録DB<br>(SQLite)", "추천기": "推薦エンジン", "OS 키체인": "OSキーチェーン",
           "공개 플랫폼 데이터": "公開データ", "다음 문제 · 약 {lat}초": "次の問題 · 約{lat}秒",
           "macOS용 다운로드": "macOS版ダウンロード", "Windows용 다운로드": "Windows版ダウンロード"},
}


def relabel(name):
    """Keep the Korean source's latency label current, then write -en and -ja copies."""
    lat = fmt(N["latency_s"])
    src = ASSETS / f"{name}.drawio"
    text = re.sub(r'value="다음 문제 · 약 [0-9.]+초"', f'value="다음 문제 · 약 {lat}초"', src.read_text())
    src.write_text(text)
    for lang, table in RELABEL.items():
        out = text
        for k in sorted(table, key=len, reverse=True):
            out = out.replace(f'value="{esc(k.format(lat=lat))}"', f'value="{esc(table[k].format(lat=lat))}"')
        left = [v for v in re.findall(r'value="([^"]*)"', out) if re.search("[가-힣]", v)]
        if left:
            sys.exit(f"{name}: no {lang} label for {left}")
        out = out.replace(f"fontFamily={FONT['ko']}", f"fontFamily={FONT[lang]}")
        if lang == "ja" and name.startswith("download-"):
            out = out.replace("fontSize=28;", "fontSize=25;")  # the longest words keep the button's right margin
        (ASSETS / f"{name}-{lang}.drawio").write_text(out)


def render():
    cli = shutil.which("drawio") or "/Applications/draw.io.app/Contents/MacOS/draw.io"
    for f in sorted(ASSETS.glob("*.drawio")):
        # A button is the picture itself: no margin, and clear corners for GitHub's dark page.
        edge = ["--border", "0", "-t"] if f.name.startswith("download-") else ["--border", "16"]
        subprocess.run([cli, "-x", "-f", "png", "-s", "2", *edge, "-o", str(f.with_suffix(".png")), str(f)],
                       check=True, capture_output=True)
        print("rendered", f.with_suffix(".png").name)


if __name__ == "__main__":
    for lang in LANGS:
        flow(lang)
        results(lang)
    for name in ("architecture", "download-macos", "download-windows"):
        relabel(name)
    if "--render" in sys.argv:
        render()
