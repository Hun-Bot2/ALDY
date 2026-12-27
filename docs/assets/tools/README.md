# README 그림 · 스크린샷 · 영상 만들기

세 README(`README.md`, `README.en.md`, `README.ja.md`)에 들어가는 그림을 다시 만드는 도구입니다.

| 파일 | 하는 일 |
| --- | --- |
| `numbers.json` | 결과 그림의 수치: 추천 시간, 태그 자동 추천, 같은 유형 추천, 무작위 기준, 풀 확률 오차, 카탈로그 문제 수 |
| `figures.py` | 사용 흐름(`flow`), 결과(`results`)를 세 언어로 그리고, 구조(`architecture`)와 다운로드 버튼의 영어·일본어판을 만든다 |
| `update-shots.mjs` | 가상 학습자로 앱을 띄워 화면을 찍는다: README·홈페이지의 전체 화면 8장, 업데이트 페이지의 바뀐 부분 |

## 수치가 바뀌었을 때

1. `numbers.json`의 값을 고칩니다.
2. 그림을 다시 만듭니다. draw.io 데스크톱 앱(CLI)이 필요합니다.

   ```sh
   python3 docs/assets/tools/figures.py --render
   ```

   태그 자동 추천의 "4번 중 3번" 같은 표현은 수치에서 가장 가까운 분수로 자동으로 바뀝니다.
3. 세 README의 결과 섹션 본문과 결과 그림의 대체 텍스트(`alt`)에 있는 수치는 직접 고칩니다. 측정 방법이 바뀌었으면 설명 문장도 함께 고칩니다.
4. 렌더링한 PNG를 열어 글자와 선이 겹치지 않는지 확인합니다.

구조 그림(`architecture.drawio`)과 다운로드 버튼은 한국어 원본을 draw.io에서 직접 고칩니다. 라벨을 바꾸거나 추가했으면 `figures.py`의 `RELABEL`에 영어·일본어 라벨을 넣습니다. 번역이 빠진 라벨이 있으면 스크립트가 멈춥니다.

## 스크린샷

가상 학습자가 일곱 주 동안 백준 문제를 풀고 기록한 상태로 찍습니다. 앱 데이터 폴더, 풀이 저장소, 기록은 모두 임시로 만들고 끝나면 지웁니다.
문제 목록은 [tony9402/baekjoon](https://github.com/tony9402/baekjoon)을 내려받은 폴더에서 읽습니다. 실제 학습자의 기록이나 아이디는 쓰지 않습니다.

```sh
ONLY=screens node docs/assets/tools/update-shots.mjs <문제 목록 폴더> <출력 폴더> ko
for f in survey dashboard workspace record calendar analytics settings explorer; do
  sips -Z 1440 -s format jpeg -s formatOptions 82 <출력 폴더>/$f-ko.png --out docs/assets/screens/$f.jpg
done
```

`workspace`는 저장소를 연결하기 전 화면, `record`는 문제를 풀며 기록하는 화면입니다. `explorer`는 홈페이지만 씁니다.

## 앱 둘러보기 영상

화면 녹화를 2배속으로 줄여 README의 GIF와 홈페이지의 MP4를 만듭니다. 원본은 저장소에 넣지 않습니다.

1. 녹화를 2배속, 초당 24장의 그림으로 나눕니다.
2. 아이디, 저장소 이름, 목표 날짜가 보이는 곳을 바로 옆 배경색으로 덮습니다. 모자이크는 쓰지 않습니다.
   창이 어두워지는 장면에서도 맞도록, 색은 그림마다 옆 칸에서 가져옵니다.
3. 모든 그림을 글자 인식으로 다시 읽어 남은 곳이 없는지 확인하고, 스크롤하는 장면은 눈으로도 봅니다.
4. 영상을 만든 뒤, 완성한 GIF와 MP4에서도 한 번 더 확인합니다.

```sh
ffmpeg -i <녹화> -an -vf "setpts=0.5*PTS,fps=24" frames/%04d.png
# frames → covered: 2번
ffmpeg -framerate 24 -i covered/%04d.png -vf "scale=1100:-2:flags=lanczos,format=yuv420p" -c:v libx264 -preset slow \
  -crf 23 -movflags +faststart -an site/media/demo-tour.mp4
G="fps=25/3,scale=880:-2:flags=lanczos"
ffmpeg -framerate 24 -i covered/%04d.png -vf "$G,palettegen=stats_mode=diff" palette.png
ffmpeg -framerate 24 -i covered/%04d.png -i palette.png \
  -lavfi "$G[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle" docs/assets/demo-tour.gif
```

## Pictures for the updates page (`update-shots.mjs`)

```
node docs/assets/tools/update-shots.mjs <problem list folder> <output folder> [ko,en,ja]
```

Starts the app with an empty profile, the released catalog, a made-up repository of ten records and Baekjoon levels from
the given problem list, then takes one picture per change in each language, cut to the part that changed. The clock of
the page is moved 41 minutes for the time check. Nothing of a real learner is read. Add a scene when a version changes
something a reader can see, and name the picture in the homepage's list of updates.
