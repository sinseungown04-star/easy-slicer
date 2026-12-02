# Easy Slicer — 웹 미리보기 버전

설치 없이 브라우저에서 바로 쓰는 **미리보기 전용** 버전입니다.

- 모델 열기(.3dm .stl .obj .3mf), 이동·회전·크기, 자동 설정, 실패 위험 분석, 슬라이스 미리보기(층별 경로·재생), A vs B 비교
- 슬라이스는 브라우저 안의 간단한 엔진(`slicer-worker.js`)이 합니다. 벽·채움·윗면/바닥면·서포트·브림·래프트를 보여주며, 시간·재료는 대략적인 추정입니다.
- **출력 파일은 만들지 않습니다.** 실제 출력용 파일은 PC 버전(저장소 루트의 `start.bat`, OrcaSlicer 엔진)에서 만드세요.

## 여는 방법
GitHub Pages를 켜면(Settings → Pages → Branch `main`, 폴더 `/ (root)`) 아래 주소로 열립니다.

`https://<아이디>.github.io/easy-slicer/web/`

(GitHub Pages는 무료 계정에서는 공개 저장소에서만 쓸 수 있습니다.)

## 구조
- 화면 코드는 PC 버전(`app/`)을 복사해 서버 호출 부분만 바꾼 것입니다. three.js·rhino3dm은 `../app/vendor/`를 같이 씁니다.
- 다각형 계산에 clipper-lib 6.4.2(Boost Software License)를 jsDelivr CDN에서 불러옵니다.
