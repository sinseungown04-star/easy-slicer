# Third-Party Notices

이 프로젝트에서 직접 작성한 파일: `server.ps1`, `start.bat`, `app/index.html`, `app/*.js`(vendor 제외),
`app/style.css`, `web/`(웹 미리보기 버전, 슬라이서 `web/slicer-worker.js` 포함), `tools/`, `dev-tools/`.
이 파일들은 All rights reserved이며 오픈소스 라이선스로 배포하지 않습니다 (README의 "저작권 / 이용 조건").
아래 오픈소스는 모두 **원본 그대로** 포함했습니다.

| 구성요소 | 버전 | 라이선스 | 위치 | 소스 |
|---|---|---|---|---|
| OrcaSlicer (슬라이싱 엔진) | 2.5.3 | AGPL-3.0 | `engine/` (전문: `engine/LICENSE.txt`) | https://github.com/SoftFever/OrcaSlicer/tree/v2.5.3 |
| Bambu Lab A1 프린터/공정/필라멘트 프로필 | OrcaSlicer 2.5.3 포함본 | AGPL-3.0 (OrcaSlicer 일부) | `profiles/` (상속 구조를 한 파일로 합침, 값은 변경 안 함; 전문: `profiles/LICENSE.txt`) | 위와 같음, `resources/profiles/BBL` |
| clipper-lib (웹 미리보기의 다각형 계산) | 6.4.2 | Boost Software License 1.0 | 포함하지 않음 — `web/slicer-worker.js`가 jsDelivr CDN에서 불러옴 | https://www.npmjs.com/package/clipper-lib |
| three.js (core, OrbitControls, loaders, STLExporter, BufferGeometryUtils) | r187 | MIT | `app/vendor/three/` (`LICENSE`) | https://github.com/mrdoob/three.js |
| fflate (three.js 포함본) | — | MIT | `app/vendor/three/examples/jsm/libs/` | https://github.com/101arrowz/fflate |
| rhino3dm.js | 8.32.1 | MIT | `app/vendor/rhino3dm/` (`LICENSE`) | https://github.com/mcneel/rhino3dm |

OrcaSlicer는 별도 실행 파일로, 이 프로젝트는 명령줄 인터페이스(CLI)를 통해 호출만 합니다.
AGPL-3.0에 따라 OrcaSlicer를 함께 배포할 때는 위 소스 링크(대응 소스)를 함께 제공해야 합니다.

"Bambu Lab"은 Shenzhen Tuozhu Technology Co., Ltd.의 상표이고, "Rhino"는 Robert McNeel & Associates의 상표입니다.
이 프로젝트는 해당 회사들과 관련이 없습니다.
