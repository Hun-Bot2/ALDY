# README 그림 · 스크린샷 · 영상 만들기

세 README(`README.md`, `README.en.md`, `README.ja.md`)에 들어가는 그림을 다시 만드는 도구입니다.

| 파일 | 하는 일 |
| --- | --- |
| `numbers.json` | 결과 그림의 수치: 추천 시간, 태그 자동 추천, 같은 유형 추천, 무작위 기준, 풀 확률 오차, 카탈로그 문제 수 |
| `figures.py` | 사용 흐름(`flow`), 결과(`results`)를 세 언어로 그리고, 구조(`architecture`)와 다운로드 버튼의 영어·일본어판을 만든다 |
| `capture.mjs`, `screens.steps.json` | 빈 프로필로 띄운 데스크톱 미리보기에서 화면 7장을 찍는다(`explorer`는 홈페이지만 쓴다) |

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

개인 정보가 찍히지 않도록, 빈 앱 데이터 폴더와 배포 카탈로그만으로 미리보기를 띄웁니다. 아이디나 저장소 이름을 연결하지 않습니다.

```sh
env -u SOLVED_AC_CLIENT_ID DESKTOP_APP_DATA=<빈 폴더> DESKTOP_CATALOG_ROOT=<배포 카탈로그 폴더> DESKTOP_PORT=48712 node desktop/dev.mjs
node docs/assets/tools/capture.mjs '<위 명령이 출력한 주소, ?key=… 포함. 한 번만 열린다>' <출력 폴더>
for f in survey dashboard workspace calendar analytics settings; do
  sips -Z 1440 -s format jpeg -s formatOptions 82 <출력 폴더>/$f.png --out docs/assets/screens/$f.jpg
done
```

## 데모 영상 (GIF)

화면 녹화(mp4)에서 아이디가 보이는 곳을 가린 뒤, 2배속·초당 12프레임·너비 1100px GIF로 만듭니다.

```sh
ffmpeg -i demo.mp4 -vf "setpts=0.5*PTS,fps=12,scale=1100:-1:flags=lanczos,palettegen=stats_mode=diff" palette.png
ffmpeg -i demo.mp4 -i palette.png -lavfi "setpts=0.5*PTS,fps=12,scale=1100:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle" docs/assets/demo-<플랫폼>.gif
```

mp4 원본은 저장소에 넣지 않습니다.

## Pictures for the updates page (`update-shots.mjs`)

```
node docs/assets/tools/update-shots.mjs <problem list folder> <output folder> [ko,en,ja]
```

Starts the app with an empty profile, the released catalog, a made-up repository of ten records and Baekjoon levels from
the given problem list, then takes one picture per change in each language, cut to the part that changed. The clock of
the page is moved 41 minutes for the time check. Nothing of a real learner is read. Add a scene when a version changes
something a reader can see, and list the picture in the homepage's `site/updates.mjs`.
