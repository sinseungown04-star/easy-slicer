# Easy Slicer — 웹 미리보기 버전

설치 없이 브라우저에서 바로 쓰는 **미리보기 전용** 버전입니다.

- 모델 열기(.3dm .stl .obj .3mf), 이동·회전·크기, 간단/상세 설정, 손쉬운 사용(균형·안전·속도), 말로 설정하기, 실패 위험 분석, 슬라이스 미리보기(층별 경로·재생), A vs B 비교(설정 창·추천)
- 상세 설정 중 웹 엔진에 반영되는 것: 레이어 높이 · 벽 개수 · 채움 밀도 · 서포트 · 브림 · 래프트 (나머지는 PC 버전에서 적용)
- 슬라이스는 브라우저 안의 간단한 엔진(`slicer-worker.js`)이 합니다. 벽·채움·윗면/바닥면·서포트·브림·래프트를 보여주며, 시간·재료는 대략적인 추정입니다.
- **출력 파일은 만들지 않습니다.** 실제 출력용 파일은 PC 버전(저장소 루트의 `start.bat`, OrcaSlicer 엔진)에서 만드세요.

## 여는 방법
GitHub Pages를 켜면(Settings → Pages → Branch `main`, 폴더 `/ (root)`) 아래 주소로 열립니다.

`https://<아이디>.github.io/easy-slicer/web/`

(GitHub Pages는 무료 계정에서는 공개 저장소에서만 쓸 수 있습니다.)

## 구조
- 화면 코드는 PC 버전(`app/`)을 복사해 서버 호출 부분만 바꾼 것입니다 (2026-12-06 새 디자인으로 다시 맞춤). 프로필은 `../profiles/`에서 읽습니다.
- 로컬 점검: `dev-tools\serve-static.ps1` (http://localhost:8130/web/) + `run-ui-test.ps1 -Port 8130 -Harness harness-web.html` three.js·rhino3dm은 `../app/vendor/`를 같이 씁니다.
- 다각형 계산에 clipper-lib 6.4.2(Boost Software License)를 jsDelivr CDN에서 불러옵니다.
