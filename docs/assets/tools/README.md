# README와 홈페이지 이미지

| 작업 | 파일과 확인 방법 |
|---|---|
| 검증 결과와 그림 확인 | [수치의 근거](../../../research/evidence/README.md)에서 항목별 출처를 찾고 [배포 전 점검](../../../research/evidence/RELEASE-CHECK.md)을 따른다. |
| 사용 흐름과 다운로드 버튼 | `docs/assets`의 언어별 `flow`와 `download-*` draw.io 원본을 열고 같은 이름의 PNG로 내보낸다. 버튼은 투명 배경에 여백 없이 내보낸다. |
| 앱 화면과 업데이트 장면 | `update-shots.mjs`에서 해당 장면을 확인하고 아래 순서로 촬영한다. |

이 폴더의 `figures.py`와 `numbers.json`은 이전 그림의 제작 기록이다. 전체 실행은 트리에 없는 `architecture.drawio`를 필요로 하고 과거 결과 그림도 쓴다. 현재 README 수치를 갱신할 때는 위 표의 근거를 사용한다.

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
