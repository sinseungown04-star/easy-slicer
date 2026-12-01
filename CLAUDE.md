# Easy Slicer — project guide for Claude Code

This folder ("슬라이드 수정") is a personal, easy-to-use **3D-printing slicer for the Bambu Lab A1**.
The user moved it here from another computer to keep working on it with Claude Code.

## The user (read first)
- Korean speaker → **always answer in Korean**.
- When they say **"슬라이드" / "슬라이드 프로그램" they mean a 3D-printing *slicer*** (슬라이서, like Bambu Studio), not presentation slides. "출력" = 3D printing.
- Owns a **Bambu Lab A1** (bed 256 × 256 × 256 mm, Textured PEI plate by default). Models in **Rhino (.3dm)**; also uses Bambu Studio project .3mf files.
- Uses this for **school assignments and personal work**. Cares about legal/licence safety.
- **Not a programmer.** Expects you to choose the approach and finish end-to-end ("너가 최적화된 방법을 찾아서 실행해줘"). "파일 열어줘" means: launch the app in the browser.
- Reports problems as symptoms ("미리보기가 안되는데?", "원래 이렇게 오래걸리나") — investigate the server/job folder yourself.

## How to run
- Double-click `start.bat` (or the desktop "Easy Slicer" icon made by `바로가기 만들기.bat`).
- It runs `server.ps1` (Windows PowerShell 5.1, no install) → serves `app/` at **http://localhost:8100** (first free port 8100–8120) and opens the browser.
- If a server is already running, `server.ps1` just opens it and exits. `EASY_SLICER_FORCE_NEW=1` forces a second server (testing); `EASY_SLICER_NO_BROWSER=1` skips opening the browser.
- To launch for the user from Claude Code: `Start-Process "<this folder>\start.bat" -WorkingDirectory "<this folder>"`.
- **Portable / multi-PC (desktop + laptop):** on startup `server.ps1` runs `Unblock-File` on engine/app/profiles (zip "downloaded" mark) and, if `engine\orca-slicer.exe` or `OrcaSlicer.dll` is missing, runs `tools\get-engine.ps1` (downloads the official OrcaSlicer v2.5.3 **x64** portable zip from GitHub, size-checked, ~30 s; x64 also runs on ARM laptops). `GET /api/status` → `{engine}`; slice errors `no_engine` / `engine_blocked` are shown in Korean by `ENGINE_MSG` in app.js. Verified 2026-12-01 with an engine-less copy (auto-download → UI test passed). The user's laptop first showed "엔진이 없다" because the engine folder didn't copy.
- The UI opens as an **app window** (`Open-App` in server.ps1: Edge/Chrome `--app=`, falls back to the default browser). `바로가기 만들기.bat` → `tools/make-shortcut.ps1` makes "Easy Slicer" on the desktop **and** in the Start menu.
- If the user reports a problem on the other PC, first ask/check: started via start.bat (not index.html), engine folder present, black server window output.

## Architecture
| Path | What |
|---|---|
| `engine/` | **OrcaSlicer 2.5.3 portable, unmodified** (AGPL-3.0). Used only as a CLI. Do not edit. |
| `profiles/` | Flattened Bambu A1 presets (machine, process fast/normal/fine, filament PLA/PLA Matte/PETG). Rebuild with `tools/build-profiles.ps1` (downloads OrcaSlicer v2.5.3 profile JSON from GitHub and merges `inherits`). The bundled `engine/resources/profiles/BBL.opc` is an encrypted bundle — that's why we flatten from source. |
| `server.ps1` | HttpListener server. `POST /api/slice?ext=stl&name=&quality=&strength=&support=&filament=&plate=&adhesion=` with the model as body → writes `jobs/<id>/`, applies the simple→engine mapping tables at the top (`$QUALITY`, `$STRENGTH`, `$SUPPORT`, `$PLATE`, `$ADHESION`), runs the CLI, returns JSON (time, grams, layers, layerHeight, preview png, gcode URL, download URL). Keeps the newest 30 jobs. **Keep this file ASCII-only** — PS 5.1 reads BOM-less UTF-8 as ANSI and breaks Korean literals (use `[char]0xAC00` etc.). |
| CLI call | `orca-slicer.exe --load-settings "machine.json;process.json" --load-filaments filament.json --arrange 0 --orient 0 --slice 0 --outputdir <job> --export-3mf <name>.gcode.3mf model.stl`. `--arrange 0` keeps the user's placement; floating models are dropped to the bed by the engine. `curr_bed_type`, `brim_type`, `wall_loops`, `sparse_infill_density`, `enable_support`… are injected into the process JSON. Output `.gcode.3mf` prints on the A1 via microSD or Bambu Studio. |
| `app/index.html, style.css` | UI (Korean). Tabs: 모델 / 슬라이스 미리보기 / A vs B 비교. Right panel = settings. |
| `app/app.js` | Main logic. Slots **A** (main) and **B** (compare), each with opts, preview, seq (stale-result guard), result. Model = `current.pivot` (user transform: move/rotate/scale) ⊃ `current.object` (unit scale + centred on base). Always exports the world-transformed mesh as binary STL (never sends original .3mf — Bambu 2.09 project files make the CLI fail with "Version Check… not supported"). |
| `app/gcode-preview.js` | Parses G-code (`; CHANGE_LAYER`, `; Z_HEIGHT:`, `; FEATURE:`; G0/G1/G2/G3 incl. arcs; M82/M83; G90/G91) → per-feature fat lines (`LineSegments2`, 0.42 mm), current-layer overlay, semi-transparent walls, nozzle marker, `showLayer`, `layerAtZ`. |
| `app/vendor/` | three.js r187 (+ addons: OrbitControls, TransformControls, STL/OBJ/3MF/3DM loaders, STLExporter, lines/*) and rhino3dm.js 8.32.1 — MIT, unmodified. Import map in index.html. |
| `dev-tools/` | Headless UI test kit (see below). |

## Features done (all verified end-to-end)
- Open .3dm / .stl / .obj / .3mf (drag & drop). STL normals recomputed (some files have zero normals → black model).
- **래프트** (main panel, user uses it often): `raft=0|3|5` → server `$RAFT` sets `raft_layers` (verified: model starts at Z 1.1 / 1.7, Support+Support interface features under it). Wired into parser (`DICT.raft`, order 0→5→3), risk (stick ×0.4/0.3, warp ×0.6, side cost > brim) and compromise. Test: `dev-tools\harness-raft.html`.
- 4 simple settings (품질, 튼튼함, 서포트, 재료) + 추가 설정 (plate, brim, model unit).
- **Auto-slicing** on every change (400 ms debounce; stale results dropped). Big button = save `.gcode.3mf`.
- **Slice preview**: layer slider / ← → keys / ▶ play (nozzle animation in layer order), feature legend toggles, wall transparency, "현재 층만 밝게".
- **A vs B compare**: split view (scissor viewports, shared camera), height-synced slider (mm), FIFA-style cards (SPD/ECO relative to the other slot, QUA/STR fixed per setting, OVR = mean), panel switch "A 왼쪽 / B 오른쪽".
- **Model tab**: click to select, TransformControls move (XY only) / rotate (15° snap), 90° X/Y/Z buttons, scale %, **정밀 크기** panel (X/Y/Z in cm or mm; default "한 축만" = only that axis, or "비율 유지"), 가운데로, 초기화, 화면 맞춤. Out-of-bed → red warning, slicing blocked with a clear message.
- **자동 설정 (prompt)**: panel toggle ✋ 수동 / ✨ 자동. `app/auto-setup.js` = offline rule-based Korean parser (`DICT` keyword tables → opts; regex size/scale/orient/center; negation "~필요 없어") + `analyzeShape` (overhang area → support auto/none; tall-thin → brim). `app/risk.js`: `analyzeShape` (overhang/flat area, bed contact area+bbox, plate-reachability via downward raycasts) → `riskOf(shape, opts)` heuristic failure factors (overhang, stick/tip-over, warp, PETG+smooth, tiny+fast, slender+weak; total = 1−Π(1−r)) → `compromise(shapes, base, req, policy)` brute-forces 6 orientations × 243 setting combos minimizing risk + deviation-from-request cost (policy literal/balance/safe; "알아서/안전" in text ⇒ safe). Result panel shows "실패 위험" for current settings (cached per model version). `applyAuto()` in app.js applies to `editSlot`, one undo step, shows "이렇게 맞췄어요" with reasons. Unknown text changes nothing. No AI/API (user-facing, free, offline); a Claude API mode could be added later if the user wants. Test: `dev-tools\harness-auto.html`.
- **Undo/redo** Ctrl+Z / Ctrl+Y (also ↶ ↷ header buttons), 100 steps: transforms, settings (A & B), unit.

## Next idea the user asked about (not started)
- **Vertex editing**: pick mesh vertices on the model and drag them to reshape (planned approach: mesh vertex picking in three.js, optional soft-selection falloff; result is a mesh, not NURBS).

## Testing (do this before telling the user something works)
- The Claude-in-Chrome extension may not be connected. Use the headless kit:
  `powershell -ExecutionPolicy Bypass -File dev-tools\run-ui-test.ps1 -Port <server port>`
  It copies `dev-tools/harness-basic.html` + `cube.stl` into `jobs/_test`, runs headless Edge, prints the log, saves `dev-tools/last-test.png`, then removes **only** `jobs/_test`.
- Write new harness pages the same way (iframe `/`, drop files via `DataTransfer`, log via POST to `http://localhost:8199`, end with `DONE`). Logging `DRAG x1 y1 x2 y2` makes the runner send a real mouse drag via CDP. `window.__easySlicer` exposes `camera`, `tc` (TransformControls), `current`.
- Also check real output: parse `jobs/<id>/plate_1.gcode` (layer count, outer-wall X/Y extents) when geometry/placement matters.
- After editing `server.ps1`, restart the server; static app files only need Ctrl+F5 in the browser.
- **Never wipe the whole `jobs/` folder** while the user may be using the app — only your own test jobs.

## Licence / legal (keep it this way)
- OrcaSlicer (AGPL-3.0) is shipped unmodified and only invoked as a separate program; our code is separate. Keep `engine/LICENSE.txt`, `app/vendor/*/LICENSE`, `THIRD_PARTY_NOTICES.md`.
- Personal + assignment use: free. If the folder is given to others (incl. submitting the program), include THIRD_PARTY_NOTICES.md and the OrcaSlicer v2.5.3 source link.
- Don't use "Bambu Lab", "Orca", "Rhino" as the app's name/logo (attribution is fine).
- Keep README.md (Korean, user-facing) updated when adding features.
