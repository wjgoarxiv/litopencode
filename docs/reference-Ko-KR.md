# LitOpenCode 워크플로 상세 안내

[빠른 시작](../README-Ko-KR.md) · [English](reference.md)

**이 문서의 차례:** [설치](#설치) · [처음 사용하기](#처음-사용하기) · [주요 명령](#주요-명령) · [스킬 학습 상태](#스킬-학습-상태) · [런타임 스킬](#런타임-스킬) · [Release Readiness](#release-readiness) · [검증](#검증) · [제거](#제거) · [OpenCode 2](#opencode-2) · [TUI 미션 패널](#tui-미션-패널) · [자동 인수인계](#자동-인수인계) · [Start-work 자동 진행](#start-work-자동-진행) · [안전과 업데이트](#안전과-업데이트) · [패키지 경로](#패키지-경로) · [스킬 이름 변경](#스킬-이름-변경) · [문서](#문서) · [설치된 원본 스킬 파일](#설치된-원본-스킬-파일) · [심볼릭 링크된 native 스킬 루트와 다른 위치의 같은 이름 스킬](#심볼릭-링크된-native-스킬-루트와-다른-위치의-같은-이름-스킬) · [옮긴 콘텐츠 스킬](#옮긴-콘텐츠-스킬)

*워크플로를 한눈에 보면 이렇습니다. 계획은 항목마다 통과/실패가 분명한 검증이 있어야 승인되고, 구현 slice는 실제 surface에서 확인한 evidence와 정리 기록까지 남겨야 닫힙니다. 테스트 통과만으로는 완료가 아닙니다.*

```mermaid
flowchart TD
    R["a request<br/>make it better"] --> DI["<b>deep-interview</b><br/>turn it into a decision-complete brief"]
    DI --> P["<b>lit-plan</b><br/>objective · non-goals<br/>action / output / <b>binary verification</b>"]
    P --> GATE{"user approves?"}
    GATE -->|no| P
    GATE -->|yes| SW["<b>start-work</b><br/>execute one slice"]

    subgraph LOOP["each slice: RED to GREEN to SURFACE to CLEAN"]
        SW --> RED["failing test first"]
        RED --> GREEN["smallest change that passes"]
        GREEN --> SURF["exercise the <b>real surface</b><br/>not just the test"]
        SURF --> CLEAN["tear down · cleanup receipt"]
    end

    CLEAN --> EV{"evidence complete?"}
    EV -->|"tests only"| SW
    EV -->|"artifact + receipt"| RW["<b>review-work</b><br/>scope · evidence · payload<br/>security · real surface"]
    RW -->|findings| SW
    RW -->|clean| HO["<b>lit-handoff</b><br/>resumable packet"]

    style GATE fill:#fff3cd,stroke:#856404
    style EV fill:#fff3cd,stroke:#856404
    style SURF fill:#d4edda,stroke:#155724
    style RW fill:#d1ecf1,stroke:#0c5460
```

## 설치

권장 설치:

scoped 패키지가 npm 설치 대상입니다. [패키지 이전 안내](migration.md#scoped-npm-package-migration)를 확인하세요.

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode install
```

설정 변경을 미리 보거나 설치 상태를 확인할 수 있습니다.

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode install --dry-run
npm exec --package @litfamily/litopencode@latest -- litopencode doctor
```

설치 명령은 OpenCode의 plugin installer를 통해 플러그인을 등록합니다.
`~/.config/opencode/litopencode.json`이 없을 때만 route 파일을 만들고, 기존 route는
그대로 둡니다. 기본 OpenCode 설정 파일은 `~/.config/opencode/opencode.jsonc`입니다.
`XDG_CONFIG_HOME`이 설정되어 있으면 `$XDG_CONFIG_HOME/opencode/opencode.jsonc`를 사용합니다.

### 전역 AGENTS.md 블록

OpenCode의 Rules 문서는 `~/.config/opencode/AGENTS.md`를 전역 규칙 파일로 적고, OpenCode는 그 폴더를
`$XDG_CONFIG_HOME`에서 만듭니다(`OPENCODE_CONFIG_DIR`은 위치를 바꾸지 않으며, `opencode debug paths`로 확인할 수
있습니다). 설치 도구는 다른 모든 곳에서 쓰는 것과 같은 root의 `<root>/AGENTS.md`에 쓰므로 `--root`와
`XDG_CONFIG_HOME`이 그대로 따라갑니다. `<!-- litfamily:litopencode:start v=<version> -->`와
`<!-- litfamily:litopencode:end -->` 사이의 줄만 씁니다. 시작 표시에는 블록 앞에 덧붙인 내용도 기록해 두므로,
블록을 빼면 LF든 CRLF든 원래 바이트로 돌아갑니다. 쓰기는 임시 파일과 rename으로 하고, 두 번째 설치는 아무것도
바꾸지 않으며 새 백업도 만들지 않습니다.

| 명령 | 효과 |
| --- | --- |
| `install` (대화형) | 한 번 묻고 기본값은 예입니다. 아니오를 고르면 `litopencode.json`에 `"agentFile": "off"`를 저장합니다. |
| `install --yes` | `agentFile`이 `off`가 아니면 블록을 넣거나 갱신합니다. |
| `install --no-agent-file` | 이번 실행에서만 파일을 그대로 두고 아무것도 저장하지 않습니다. |
| `install` (터미널 없음, `--yes` 없음) | 블록을 새로 넣지 않습니다. 이미 있는 이전 블록은 제자리에서 갱신합니다. |
| `agent-file on` / `off` | 설정을 저장하고 블록을 바로 넣거나 뺍니다. |
| `agent-file remove` | 블록을 빼고, 설치가 만든 파일이면 파일도 지웁니다. 저장된 설정은 그대로입니다. |
| `agent-file project [--dir <path>]` | 해당 폴더의 `AGENTS.md`에 프로젝트 블록을 쓰며 백업 복사본은 만들지 않습니다. |
| `doctor` | `agentFile.state`는 `present v=<x>`, `stale v=<x>`, `absent`, `off`, `malformed`, `symlink`, `not-file`, `not-utf8` 중 하나입니다. |

`LITOPENCODE_AGENT_FILE=on|off`는 저장된 설정보다 우선합니다. 표시 쌍이 깨졌거나, 심볼릭 링크이거나, 폴더이거나,
UTF-8이 아닌 파일은 `refused-*`로 알리고 그대로 둡니다. `<root>/AGENTS.md`가 없고 `~/.claude/CLAUDE.md`가 있으면
OpenCode는 자기 전역 파일이 없을 때만 그 Claude 파일을 읽으므로 아무것도 만들지 않습니다
(`skipped-claude-fallback`). `OPENCODE_DISABLE_CLAUDE_CODE_PROMPT=1`이면 이 보호는 풀립니다.

*OpenCode의 이벤트가 플러그인으로 들어오면 TypeScript runtime이 route와 권한 경계를 적용하고, tool guard와 durable ledger로 결과를 남깁니다. 아래 흐름이 설치 후 실제로 연결되는 host surface입니다.*

```mermaid
flowchart LR
    subgraph OC["OpenCode"]
        E1["chat.message"]; E2["command.execute.before"]
        E3["tool.execute.before"]; E4["tool.execute.after"]; E5["event"]
    end
    subgraph LO["LitOpenCode plugin"]
        RT["TypeScript runtime<br/>routing · bounded authority"]
        GUARD["tool guards"]
        LEDGER[("durable ledger")]
    end
    E1 --> RT; E2 --> RT; E3 --> GUARD; E4 --> GUARD; E5 --> RT
    RT --> LEDGER; GUARD --> LEDGER
    LO --> S["핵심 스킬 41개<br/>안내 스킬 10개"]
```

권한과 모델은 명시적으로 선택합니다.

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode install --permission-prompt
npm exec --package @litfamily/litopencode@latest -- litopencode install --permission-mode balanced
npm exec --package @litfamily/litopencode@latest -- litopencode install --yolo
npm exec --package @litfamily/litopencode@latest -- litopencode install --provider openai --model gpt-6.3-astra --effort xhigh
npm exec --package @litfamily/litopencode@latest -- litopencode install --provider openai --model gpt-5.6-luna --effort max
```

기본값은 `safe`이며, OpenCode의 권한 설정을 그대로 둡니다. `balanced`와 `yolo`는 선택했을 때만 적용됩니다.
`install --yes`는 모든 선택 메뉴를 건너뛰고 저장된 출력 스타일을 유지합니다.
CI와 비대화형 터미널에서는 자동 질문을 생략하며, 명시한 질문 플래그는 계속 동작합니다.
`TERM=dumb`이나 UTF-8이 아닌 로케일에서는 ANSI 장식 없이 `LIT` 문자를 표시합니다.

가로 40칸, 세로 12줄 이상인 터미널에서는 질문이 카드로 나옵니다. 표시가 붙은 줄이나 버튼이 기본값이고(저장된 선택이면
`current`), Enter는 지금 강조된 것을 고릅니다.

| 질문 | 키 |
|---|---|
| 열 개 이하 목록 | 위·아래 화살표나 `j`, `k`로 이동, 숫자를 누르면 그 줄로 이동 |
| 더 긴 목록(모델이 수백 개인 제공자 등) | 글자를 입력하면 걸러지고(단어가 모두 들어 있어야 함), 화살표와 PgUp, PgDn으로 이동, Esc나 Ctrl+U로 필터 지우기 |
| 예/아니요 | `y`나 `n`은 바로 답하고, 좌우 화살표나 Tab은 버튼을 바꿈 |
| `Type provider/model` | 이름을 입력. 세 번 틀리면 설치가 멈추고 아무것도 쓰지 않음 |

카드마다 붙은 표시는 이번 실행에서 묻는 질문의 순번입니다(`LIT 3/10`). 트루컬러에 배경이 어둡고 UTF-8이면 알약, 강조된 줄,
버튼의 끝이 상태 카드와 같은 규칙(아래 참고)으로 둥글게 그려집니다. 그렇지 않으면 같은 칸에 각진 모양입니다.
단계가 실패하면 작업 카드가 화면에 남고, 단계와 이유, 다음에 할 일을 적은 `INSTALL STOPPED` 카드가 붙습니다.

**둥근 끝.** `install`과 `update`는 컴퓨터에 아이콘 글꼴이 없을 때만 고정된 기호 전용 Nerd Font v3.5.1(`SymbolsNerdFontMono-Regular.ttf`와
라이선스)을 넣습니다. macOS는 `~/Library/Fonts`, Linux는 `${XDG_DATA_HOME:-~/.local/share}/fonts`이고 Windows에는 넣지 않습니다.
압축 파일과 두 파일을 SHA-256으로 확인하고, 있던 파일은 바꾸지 않고, 링크는 따라가지 않으며, 넣은 파일은
`~/.litopencode/icon-font.json`에 적습니다. 내려받기는 60초나 8 MiB에서 멈춥니다. 무엇이 실패해도 설치는 계속되고
`ICON_FONT:` 줄이 이유를 알려 줍니다. `LITOPENCODE_ICON_FONT_ARCHIVE`로 내려받아 둔 압축 파일을 지정할 수 있고,
`litopencode icon-font remove [--dry-run]`은 그대로 남아 있는 파일만 다시 뺍니다. 세션 시작의 자동 업데이트는 내려받지 않습니다
(보이지 않고 시간이 짧아서). 아이콘 글꼴이 없는 세션 시작은 하루에 한 번만 분리된 자식 프로세스로 `icon-font add`를 시작하고(60초,
`~/.litopencode`의 `icon-font-check.json` 제한 파일) 기다리지 않습니다. `LITOPENCODE_NO_ICON_FONT=1`과 `CI`는 모든 자동 내려받기를
막고, `litopencode icon-font add`로 직접 넣을 수 있습니다.

`install`의 마지막 줄과 `doctor`의 `roundEnds.line`은 다음 가운데 하나입니다.

| 줄 | 뜻 |
| --- | --- |
| `ROUND_ENDS: ready` | 카드가 켜져 있고 이 터미널이 둥근 끝을 직접 그림 |
| `ROUND_ENDS: check (...)` | 아이콘 글꼴이 있음. 터미널이 그 글꼴을 쓰는지 `install --agent` 8단계의 알약으로 확인 |
| `ROUND_ENDS: square (...)` | 각진 끝. 괄호 안에 이유와 해결 방법 하나 |

**Tern 사이드바 목록.** 터미널 앱 Tern에서는 창 안의 OpenCode 대화를 사이드바 목록으로 볼 수 있습니다. OpenCode 1과 2 모두 됩니다.
내 답을 기다리는 대화가 질문과 기다린 시간과 함께 맨 위에 옵니다. 그다음은 아직 보지 않은 실패한 대화와 끝난 대화, 단계·계획 진행 수·helper가
보이는 작업 중인 대화, 쉬는 대화 순서입니다. 이름 옆의 퍼센트는 컨텍스트가 거의 찼다는 뜻입니다. 줄을 누르면 그 대화로 가고, 제목을 누르면
목록이 접힙니다. Tern 명령 팔레트의 `Next OpenCode chat that needs me`는 답이 필요한 대화를 차례로 찾아갑니다.

터미널에서 직접 실행한 `install`과 `update`는 Tern이 있을 때만 한 번 묻고, 기본값은 No입니다. No는 기억하고, `--yes`와 CI, 터미널이 없는
실행에는 묻지 않습니다. 직접 하려면 `litopencode tern install`, `litopencode tern remove [--dry-run]`,
`litopencode tern status [--json]`을 씁니다. 플러그인을 복사하고 지우는 일은 Tern이 하며 Tern 설정은 바뀌지 않습니다. 업데이트는 묻지 않고
사본을 새것으로 바꿉니다. 직접 연결했거나 고쳤거나 다른 곳에서 받은 `litopencode` 플러그인은 그대로 둡니다.
`~/.litopencode/tern-list.json`에는 넣은 파일의 해시나 No라는 답이 남습니다. 이 목록은 이 컴퓨터의 Tern에서만 나옵니다. 휴대폰용은 없습니다.

Windows용 Tern의 WSL 탭은 Windows용 Tern이 그리고, 이 Tern은 Windows에 있는 플러그인만 읽습니다. 그래서 WSL에서는 같은 답으로 그쪽에도 목록을
넣고, 이미 목록을 쓰던 사람에게는 업데이트가 넣어 줍니다. 그 뒤에 여는 WSL 탭의 OpenCode부터 목록에 나옵니다. `tern status`, `tern remove`,
`uninstall`은 두 곳을 함께 다룹니다. Windows용 Tern에서 목록을 직접 뺐다면 `litopencode tern install`을 다시 실행할 때까지 업데이트가 넣지
않습니다.

목록은 pane(나눈 화면 한 칸)마다 작은 파일 하나, `~/.litopencode/tern/<pane>.json`을 읽습니다. 이 파일은 OpenCode의 화면 플러그인이 Tern 창 안에서만
씁니다(`TERN_PANE`이 있고 사이에 tmux, screen, Zellij, herdr가 없을 때). 나만 읽을 수 있고, 대화를 닫으면 지워집니다. 안에는 세션 id, 폴더
이름, 상태와 시작 시각, 단계, 계획 진행 수, helper 이름, 컨텍스트 퍼센트가 들어갑니다. 대화가 답을 기다리는 동안에는 무엇을 기다리는지도 80자까지
한 줄로 들어갑니다. 질문이면 그 질문이, 권한 요청이면 권한 종류와 첫 번째 명령이나 경로가 남습니다(`Allow bash: npm test`). 비밀값이 있어 보이는 질문,
명령, 경로는 뺍니다. 설치할 때 목록에 No라고 답했어도 이 파일은 씁니다. OpenCode가 갑자기 꺼지면 파일이 남습니다. 같은 pane의 다음 대화가 덮어쓰고,
하루가 지난 파일은 나중에 Tern 안에서 시작하는 OpenCode가 지웁니다. `LITOPENCODE_NO_TERN=1`이면 묻지도 않고 파일도 쓰지 않습니다.
자세한 내용은 [개인정보 문서(영어)](privacy.md#the-pane-file-inside-tern)에 있습니다.

**코딩 에이전트.** `install --agent`(또는 `--agent`)는 에이전트와 사용자를 위한 설치 순서를 글로만 보여 주고 다른 일은 하지 않습니다.
터미널 앞에 사람이 없는 설치는 이 안내를 가리키는 한 줄을 출력하고, 첫 카드에도 같은 줄이 보입니다. 기본 위치에 OpenCode 1용으로
설치할 때 `opencode` 명령이 없으면 아무것도 쓰기 전에 멈춥니다.

답한 카드는 한 줄로 접히고, 경고는 화면에 남습니다. Ctrl+C나 Ctrl+D를 누르면 종료 코드 1로 멈추며, 설치 단계가 시작되기
전이면 `ultra`를 `max`로 바꾸는 일 말고는 아무것도 쓰지 않습니다. `NO_COLOR`에서는 같은 카드를 색 없이, UTF-8이 아닌 로케일에서는 ASCII로 그립니다. 파이프, CI,
`--yes`, `TERM=dumb`, raw 모드가 없는 터미널, 더 작은 창, `LITOPENCODE_*_PROMPT` 변수를 켠 실행은 예전과 똑같이 번호로 묻고
같은 내용을 출력합니다.

새로 설치하거나 초기화하면 계획·검토 및 `lit-loop`는 `openai/gpt-6.3-astra`/`xhigh`(1.05M 컨텍스트, 128K 출력),
실행·연구 helper는 새 기본값인 `openai/gpt-6-luna`/`max`를 사용합니다(더 새로운 Luna는 없습니다). `gpt-6.2-sol`/`xhigh`는
코딩 리드 대안입니다. `gpt-6.2-astra`, `gpt-6-astra`, `gpt-6.1-sol`, `gpt-6-sol`은 이전 세대로 계속 선택할 수 있어 이 모델을 쓰는 기존 설정도
바뀌지 않고 그대로 동작하며, GPT-6 계열에는 `-fast` 별칭이 없습니다. 모델마다 OpenCode가 그 모델에 내놓는 추론 수준을 그대로 고를 수 있습니다
(`opencode models openai --verbose`의 `variants`, OpenCode 1.18.35에서 확인, GPT-6.2 계열은 1.19.5에서 확인, GPT-6.3 Astra는 OpenAI 공개 목록을 따름).
GPT-6.3 Astra, GPT-6.2 Astra, GPT-6.2 Sol, GPT-6 Astra, GPT-6.1 Sol은 `low`, `medium`, `high`, `xhigh`, `max`를 지원합니다. GPT-6 Luna, GPT-6 Sol, GPT-5.6 계열은 `none`, `low`,
`medium`, `high`, `xhigh`, `max`를 지원합니다. `ultra`를 지원하는 모델은 없습니다. `ultra`로 저장된 설정은 `max`로 동작하고, doctor가 `retiredEfforts`에 알려 주며,
다음 설치가 백업을 남긴 뒤 `max`로 바꿉니다. 선택 메뉴는 모델을 고른
뒤 그 역할의 추론 수준을 묻고, 모델이 지원하는 수준을 모두 보여 주며, 추천 수준에 표시를 붙여 기본값으로
둡니다. 지금 설정의 수준이 여전히 지원되면 그 수준이 기본값입니다. 이전 세대 `gpt-5.6-sol`, `gpt-5.6-terra`,
`gpt-5.6-luna`는 계속 선택할 수 있고, 현재 호스트 카탈로그에는 이 모델들의 지원 종료일이 등록되어 있지 않습니다.
일반 설치와
업데이트는 이미 설정된 모델을 보존합니다. 명시적인 `--model-prompt`만 관리 모델 키를 다시 씁니다.
기존 GPT-5.6 계열의 `-fast` 의미는 유지하지만 `gpt-6.3-astra-fast`, `gpt-6.2-astra-fast`, `gpt-6-astra-fast` 별칭은 추가하지 않습니다.

### 모델 카탈로그 갱신

OpenAI 모델 ID, 역할 기본값, 선택 메뉴 항목과 effort 범위는 `src/cli/model-catalog.ts`에 모여 있습니다.
이 파일을 수정한 뒤 `npm run build`로 패키지용 JavaScript를 다시 생성하고,
`node --test test/gpt6-astra-routing.test.mjs`로 선택 메뉴, 기본 경로와 라우팅 동작을 확인합니다.
전역 설치가 필요하면 다음을 사용합니다.

```sh
npm install -g @litfamily/litopencode
litopencode install
```

## 처음 사용하기

설치 후 OpenCode를 재시작하고 Tab을 누르세요. agent 선택기에 다음 세 agent가 보여야 합니다.

| Agent | 역할 |
| --- | --- |
| `lit-loop` | 구현, 검증, 안전한 위임, 진행 기록 |
| `lit-plan` | 근거가 있는 계획 작성. `edit`, `bash`, `task` 권한은 허용하지 않음 |
| `lit-implement` | `/start-work` 이후 승인된 계획 실행 |

작업 순서는 다음과 같습니다.

1. `lit-plan`에 하나의 범위가 분명한 계획을 요청합니다.
2. 계획을 승인한 뒤 `/start-work`를 실행합니다.
3. 완료를 주장하기 전에 `/review-work`를 실행합니다.

## 주요 명령

| 경로 | 용도 |
| --- | --- |
| `/lit` | 일반 `lit-loop` 워크플로 시작 |
| `/litwork` | 제한된 작업 루프 진입 |
| `/lit-plan` | 읽기 전용 구현 계획 작성 |
| `/start-work` | 승인된 계획을 `lit-implement`로 실행. 직접 시작한 실행은 묻지 않습니다. 복원 지점을 저장하고 짧은 목록만 거절합니다([Start-work 자동 진행](#start-work-자동-진행) 참고) |
| `/review-work` | `lit-plan` 뒤에는 계획 검토, `lit-loop`나 `/start-work` 뒤에는 작업 검토. 있는 것을 보고 고르며 `/review-work plan`, `/review-work work`로 직접 정할 수 있음 |
| `/review-plan` | 이름으로 부르는 읽기 전용 계획 검토. `/review-work plan`, `lit review plan`, `review-plan <경로>`와 같음. 각 줄을 누가 맡는지(Orchestration 절)도 검토하고 `PASS`, `ITERATE`, `NEEDS-CONTEXT` 중 하나를 돌려줌 |
| `/litgoal` | 끝나는 지점을 정하고 지킴: 확인 가능한 기준이 붙은 목표 하나를 디스크에 남김. `lit-loop`와 `/start-work`가 그 목표를 향해 일함 |
| `/lit-brainstorm` | 열린 질문을 여러 선택지로 펼친 뒤 짧은 목록으로 좁히고, 고른 것을 `deep-interview`나 `lit-plan`에 넘김. 채팅에서는 `lit brainstorm`, `lit brainstorming`, `lit ideation`, `lit ideate`, `lit idea`, `lit ideas`. 직접 만들지는 않음 |
| `/ultra-brainstorm` | 한 맥락에 다 담을 수 없는 규모의 브레인스토밍. 아이디어 레인을 몇 개 띄울지(100, 300, 직접 입력) 비용 줄과 함께 한 번 묻고, OpenCode의 `task` 도구로 `lit-ideator`(보조 경로, 가장 낮은 노력, 도구 없음, 레인마다 아이디어 최대 다섯 개)에 나눠 보낸 뒤, 30레인마다 정리자 하나가 묶고 판정자 하나가 점수를 매김. 기록은 `.litopencode/brainstorm/<slug>/`에 남김. `task` 도구가 없으면 BLOCKED라고 알림. 직접 만들지는 않음. 채팅에서는 `ultra-brainstorm …`, `lit ultra-brainstorm …` |
| `/lit-team` | 이 세션이 작은 팀을 직접 굴림. `lit team <목표>`를 치면 세션이 목표를 나누고 팀원이 일할 방식을 고름: 따로 떨어진 조각 2~6개는 task 도구 서브에이전트, 비슷한 항목이 많으면 task 호출 묶음, 같은 파일을 고치는 조각은 git worktree, herdr 창은 `HERDR_ENV=1`이고 `herdr`가 PATH에 있을 때만. 팀원마다 TASK/DELIVERABLE/SCOPE/VERIFY 지시서와 `.litopencode/team/<slug>/` 아래 전용 임시 폴더를 만들고, 멈춘 팀원을 확인하고, 결과를 합친 뒤 합친 상태에서 모든 확인을 다시 돌려 보고서 하나로 답함. 팀원은 커밋이나 push를 하지 않음. 동봉된 `team.mjs`가 기록을 관리함 |
| `/lit-hijack` | 다른 사람이 공개한 작업의 기법 원리를 내 스킬이나 시스템에 옮김: 출처 기록, 라이선스 확인, 격차 분석, 원문 없는 명세, 분리된 구현, 동작 비교, 보고서. 각 단계의 완료는 동봉된 `hijack.mjs`가 판정함. 채팅에서는 `lit hijack`, `lit hijacking`, `lit 하이재킹`, `lit 하이잭` |
| `/lit-now` | 이 세션이 어디까지 왔는지와 지금 내가 할 일. `/lit-adhd`와 `/lit-rewind`는 예전 이름으로 된 같은 명령. 채팅에서는 `lit now`, `lit 지금`, `lit 현황`, `lit adhd`, `lit rewind`, `lit 어디까지`, 또는 그것만 묻는 메시지. 프롬프트 훅(OpenCode 1은 `chat.message`, OpenCode 2는 `prompt`)이 호스트를 통해 이 세션의 앞선 메시지를 읽고 모델에게 메모 하나를 붙임. 하던 일이 있으면 `references/lit-now.md`에 따라 답하고, 새 세션이면 아래 카드를 보여 줌. 카드의 언어는 따로 말하지 않으면 모델이 평소 답하는 언어. 앞선 메시지를 읽지 못하면 이 세션에 대해 답함. 셸이 없는 `lit-plan`의 새 세션에서는 카드 대신 그 사실을 한 줄로 알려 줌. 워크플로를 시작하지 않고 기록도 남기지 않으며, 기다리는 승인 질문은 그대로 둠. 새 세션의 카드는 마지막으로 본 시각과 `go`가 따라갈 단계를 저장함. |
| 카드와 보드 | 새 세션에서는 여섯 줄 판정 카드: 마지막으로 본 뒤 바뀐 것, 짧은 지문이 붙은 지금 할 일 하나, 그대로 입력할 말, 이유와 안 했을 때 드는 비용, 기다리는 일 최대 두 개(push나 배포는 질문으로만 나옴), 읽은 세션. 고정된 규칙표가 할 일을 고르고, 커밋, 끝난 실행, 모두 체크된 계획만 끝난 일로 셈. 지난 할 일의 근거가 바뀌면 카드가 철회했다고 알려 줌. 이 말들 뒤에 자세히라는 뜻의 말을 붙이면(`lit now 자세히`, `lit now detail`, `상세`, `세션별`) 어느 세션에서든 KPI 보드와 세션별 카드를 보여 줌. 언어는 `--ko`, `--en`으로 고름. 동봉된 `rewind.mjs`와 `verdict.mjs`가 수집하고 그림. 카드 뒤에는 `go`가 2시간 동안 준비된 단계를 따라감. `lit approve`와 `lit deny`는 실행이 미뤄 둔 단계를 정리하며 쓰지 않아도 됨. `lit cancel`(또는 `lit 취소`)은 어느 창에서든 실행을 끝냄. |
| `/lit-model` | 리드(계획, 검토)와 헬퍼(실행, 조사) 모델을 고름. 아무 말 없이 치면 OpenAI와 xAI 메뉴 줄, `opencode models`가 알려 주는 다른 모델 전부, 전역 `opencode.json`에 선언한 제공자(OpenCode 1은 `provider`, OpenCode 2는 `providers`)를 번호와 함께 보여 줌. `/lit-model <번호 또는 provider/model>`은 두 역할을, `/lit-model lead …`나 `/lit-model helper …`는 한 역할을 정함. `lit-model` 도구를 불러 목록에 있는 모델만 `litopencode.json`의 네 범주에 저장하고(다른 키는 그대로, 원자적 쓰기), OpenCode를 다시 켜면 새 세션마다 그 모델로 시작함. 이름에 `/`가 들어 있는 모델은 `openrouter/anthropic/…`처럼 제공자를 붙여 저장함. `opencode.json`이 LitOpenCode 에이전트에 직접 정한 모델은 그 에이전트에서 계속 우선하며, 답에서 알려 줌. 목록에 없는 모델은 `install --model provider/model`로 정함. |
| `/litresearch` 또는 `/lit-research` | 순차 대체 경로를 포함한 근거 기반 연구 |
| `/lit-handoff` | 이어서 작업할 수 있는 핸드오프 작성 |
| `/lit-scientific-visualization` | 그림 스킬이 옮겨 간 곳과 OpenCode 설치 줄 안내 |
| `/lit-korean` | 의미를 바꾸지 않고 문장 흐름 검토 |
| `/text-neutralization` | neutralization 계약에 따른 문장 검토 |

그 밖에 `/refactor`, `/lit-burnoff`, `/lit-code`, `/debugging`, `/lit-commit`,
`/lsp`, `/lsp-setup`, `/rules`, `/deep-interview`, `/structural-search`,
`/autoresearch`, `/autoconference`, `/wikify-*` 경로가 있습니다. 이 경로는 안내 또는 제한된
로컬 동작을 추가합니다. 호스트 권한은 늘리지 않습니다.

### `lit` 반복 입력

메시지마다 `lit`를 붙여도 안전합니다. 세션의 첫 `lit`는 전체 활성화 안내를 보냅니다. 같은 discipline의 `lit`
(예: 실행 중에 보낸 두 번째 `lit fix ...`)는 전체 안내 대신 "이미 활성, 이어서 진행" 짧은 메모만 보내며, 기존
계획, 기준, ledger를 건드리지 않습니다. 다른 discipline(루프 중 `lit plan ...`)은 그 discipline의 전체
활성화 안내를 한 번 보냅니다. `lit new ...`와 `lit restart ...`는 새로 시작합니다. 승인된 계획이나 진행 중인
`/start-work` 기록이 있으면 단독 `lit` 또는 `lit continue`가 그 작업을 이어 가며 새 계획을 만들지 않습니다.
작업 내용도 없고 진행 중인 것도 없는 단독 `lit`는 무엇을 할지 되묻습니다. 컴팩션, 새 세션, OpenCode 재시작
뒤에는 활성 discipline을 잊으므로 다음 `lit`는 다시 전체 안내를 보냅니다. `lit-loop`, `lit-plan`,
`lit-humanizer`는 스킬 본문을 붙이지 않고 설치된 스킬을 가리킵니다.

### 스킬 핵심 단계와 도우미 사다리

입력한 `lit` 작업 프롬프트에서 `src/skill-plan.ts`가 스킬 계획 블록을 씁니다. 계획된 스킬은 모두 필수이고, 그 부분이 시작될 때 OpenCode 스킬 도구로 불러오거나 `Skills: <id> skip: <이유>` 한 줄로 건너뜁니다. 핵심 단계가 있는 스킬(`src/skill-cores.ts`: debugging, refactor, review-work, litresearch, structural-search, lit-humanizer, lit-crucible)은 결과를 가르는 몇 단계를 블록 안에 실어 오므로 모델이 도구를 거칠 필요가 없습니다. 모델은 첫 파일 변경 전에 `Skills: <id> use`를 쓰고, 턴 끝에 `src/skill-plan-check.ts`가 그 줄을 한 번 요청합니다. `lit +viz +ui <작업>`은 계획을 직접 지정합니다.

`src/route-ladder.ts`는 입력한 `lit` 프롬프트의 작업 경로에만 `Route:` 한 줄을 더합니다. 일반 프롬프트, 계획만 하는 `lit-plan` 에이전트, 작업이 아닌 경로에는 붙지 않고, 코드에 대한 질문은 `single`을 받습니다. 사다리 단계는 프롬프트의 단어에서 정합니다. 저장소 전체를 읽는 일은 `explore`(탐색 하위 에이전트 하나), 서로 떨어진 단위는 `parallel`(OpenCode 1에서는 `task`, OpenCode 2에서는 `subagent`로 단위마다 일반 하위 에이전트 하나, 쓰는 쪽은 주 세션이 만든 git worktree에서), 비슷한 항목이 많으면 `fan-out`(먼저 한 번 묻고 yes 전에는 하위 에이전트 없음), 위험한 변경은 `review`(5분 안팎의 제한을 둔 새 검토 에이전트 하나), 나머지는 `single`입니다. `lit`을 입력하는 것이 하위 에이전트를 포함한 이 경로 지정에 대한 사용자의 요청입니다. 하위 에이전트는 또 다른 하위 에이전트를 시작할 수 없습니다(`src/tool-guards.ts`). `litopencode why "<프롬프트>"`는 상태를 쓰지 않고 경로, 규칙, 차순위, 계획을 출력합니다.

### 명령줄

| 명령 | 하는 일 |
| --- | --- |
| `litopencode config [<key> <value>] [--root <dir>]` | 모든 설정과 선택지를 보여 주거나 하나를 `litopencode.json`에 저장합니다. 잘못 쓴 키나 값은 64번 코드로 끝나고 아무것도 쓰지 않습니다. 키 목록은 사용 안내에 있습니다. |
| `litopencode autonomy [zero-touch\|ask] [--dry-run] [--root <dir>]` | start-work 실행의 종류를 보거나 저장합니다. `--dry-run`은 쓰지 않습니다. |
| `litopencode start-work restore <work-id> [--exact] [--root <dir>]` | 묻지 않는 실행의 파일을 되돌립니다. 모르는 id는 1번, 사용법 오류는 2번 코드입니다. |
| `litopencode why "<prompt>"` | 프롬프트의 경로, 규칙, 차순위, 스킬 계획. 빈 프롬프트는 2번 코드입니다. |
| `litopencode evidence [--project <dir>]` | 목표의 기준, 도우미 레인, 게이트. 아무것도 쓰지 않습니다. |
| `litopencode prune [--json] [--root <dir>]` | 항상 불러오는 메모리·규칙 파일에 대한 읽기 전용 보고서. 파일을 바꾸지 않습니다. |
| `litopencode sessions [--project <dir>] [--json]` | 프로젝트의 활성 세션을 최신 순으로, 실행 소유와 활성 목표와 함께 보여 줍니다. |
| `litopencode invite [@<github-id>] [--json]` | 초대자를 이 컴퓨터의 `~/.litopencode/invite.json`에만 기록하고(네트워크 없음) 클럽 스타일을 켭니다. |
| `litopencode workflow-check [--json]`, `workflow-stage <family> <stage> ...` | 게이트 준비 상태(결과는 `.litopencode/gates.json`에 기록)와 상태 카드에 보이는 단계(`.litopencode/workflow-stack/<session>.json`). 모르는 family는 2번 코드로 끝나고 가능한 이름을 알려 줍니다. |
| `litopencode update [--dry-run] [--yes] [--no-auto-update] [--root <dir>]`, `uninstall [--dry-run]` | npm에서 백업과 롤백을 두고 업데이트하고, `opencode.json`이나 `opencode.jsonc`에 고정된 예전 `@litfamily/litopencode@x.y.z`를 새 버전으로 옮깁니다(`--yes`는 답을 기다리지 않으며, 확장 모음 설치에 동의한 것은 아닙니다). LitOpenCode 항목을 지우고 사용자 파일을 복원합니다. `true`, `1`, `yes`가 아닌 `--dry-run=<값>`은 아무것도 실행하기 전에 64번 코드로 끝납니다. |
| `litopencode path`, `litopencode run [--dry-run] -- <args>` | 설치된 플러그인 폴더를 출력합니다(설치되지 않았으면 설치 명령과 함께 1번 코드). 설치 확인 뒤 OpenCode를 시작합니다. |
| `litopencode extensions prune-versions [--yes] [--dry-run]` | 오래된 확장 캐시 버전을 나열하고 `--yes`가 있을 때만 지웁니다. |
| `litopencode unknown add\|resolve\|list`, `record-evidence --inputs`, `native-worker --condition "<line>"` | litgoal의 열린 질문 목록, 파일 해시에 묶은 증거, 그리고 `--execute`가 없으면 출력만 하는 별도 작업자 세션입니다. |

메시지 전체로 입력하는 말: `lit approve`, `lit approve x`, `lit deny`, `lit clear`, `lit skip-row [N]`, `lit pause`, `lit resume`, `lit cancel`, `lit check-back`, `lit lane-finalize <lane>`, `lit evidence`, `lit prune`, `lit invite @<id>`, 그리고 앞의 몇 개의 한국어 형태입니다. `lit workflow`와 `lit ultracode`는 lit-team의 분담을 제안하기만 하고 yes 전에는 아무것도 시작하지 않습니다.

### Durable loop 상태

LitOpenCode는 `.litopencode/litgoal/lit-loop/`에 goal 상태를 저장합니다. append-only
ledger에 진행 상황과 evidence를 기록합니다.

```sh
litopencode status
litopencode create-goals --session-id <id> --objective <text>
litopencode record-evidence --criterion-id <id> --kind <red|green|scenario|cleanup|note> --ref <ref>
litopencode checkpoint --summary <text>
litopencode complete-goals
```

`/start-work init|resume|cancel|complete|status <schema-3 JSON>`은 승인된 실행을 위한
bounded-authority 경로입니다. `resume`은 신뢰된 사용자 경로와 work, session, revision,
grant가 미뤄 둔 단계 하나와 모두 맞을 때만 허용됩니다. 복사하거나 인용한 텍스트는 명령으로 처리하지 않습니다.

묻는 실행(`autonomy`가 `ask`이거나 복원 지점이 없을 때)에서는 실행의 권한 밖에 있는 단계가 나와도 실행은 멈추지 않습니다. 그 단계는 미뤄 두고(최대 16개, 같은 단계가 다시
나오면 그 항목의 횟수만 올라감) 권한 안의 다른 작업을 계속합니다. 남은 작업이 모두 미뤄 둔 단계를 기다리면 그
목록을 한 줄로 알리고 턴을 끝냅니다. 사용자는 `lit approve`로 미뤄 둔 단계를 한꺼번에 허락하거나(권한은 모두 합쳐
64개까지, 넘치는 것은 계속 미뤄 둠) `lit deny`로 이번 실행 동안 거절할 수 있습니다. 둘 다 쓰지 않아도 되고, 어느
쪽이든 실행은 계속됩니다. `complete`는 미뤄 둔 단계가 없을 때만 됩니다. 메시지 전체로 `lit cancel`(또는
`lit 취소`)을 입력하면 프로젝트의 어느 창에서든 실행이 끝납니다. 안쪽 폴더나 안쪽 체크아웃에서 연 창, 실행을 가진
체크아웃의 연결된 워크트리에서 연 창도 됩니다. 취소는 실행의 받은편지함을 비우고, LitOpenCode가 그 실행에 걸어 둔
목표를 닫고, 무엇을 닫았는지 또는 어디를 찾아봤는지 한 줄로 알려 줍니다. 실행을 가졌던 세션은 다음 메시지에서 그
사실을 듣습니다. 잠금을 쥔 프로세스가 죽었으면 1초 뒤 그 잠금을 넘겨받으므로, 그 때문에 "busy"라고 답하지 않습니다.
자동 진행의 받은편지함은 미뤄 둔 명령을 최신순으로 보여 주고, 답하면 미뤄 둔 순서대로 실행합니다. 목록을 보여 준 뒤
새로 미뤄 둔 단계가 있으면 아무것도 실행하지 않고, 미뤄 둔 뒤 이름이 나온 파일이 바뀐 단계는 실행하지 않고 빼며 그
단계를 알려 줍니다. 단독 `go`는 이 세션의 계획 승인 질문에 `yes`처럼 답하고, 기다리는 질문이 없으면 입력할 계획을
한 줄로 알려 줍니다. 예전에 경계 하나에서
멈춘 실행 기록은 그 단계를 미뤄 둔 진행 중 실행으로 열립니다.

실행이 살아 있는 동안에는 비밀 파일(`.env` 파일, SSH 등 개인 키, `.pem` 파일, `~/.ssh`, `~/.aws`, `~/.gnupg`,
`~/.npmrc`, `~/.netrc`, OpenCode의 `auth.json`)과 OpenCode 설정 파일을 직접 읽거나 쓰는 호출을, 권한과 상관없이
실행을 가진 세션과 그 바로 아래 세션에서 거절합니다. `.env.example`, `.sample`, `.template` 파일은 그대로 읽을
수 있습니다. OpenCode의 plugin·agent·command 폴더, 프로젝트의 `opencode.json`과 `.opencode/`, 실행의 상태 파일,
git 훅과 설정, 셸 시작 파일, 다른 호스트의 설정은 쓰기도 거절합니다. OpenCode 자체의 스킬과 `AGENTS.md`를 읽는
데는 경계가 필요 없습니다. 이 검사는 도구 호출이 이름을 댄 경로만 봅니다. 폴더 전체 검색, 스크립트, `$HOME`이 아닌
변수로는 여전히 비밀 파일에 닿을 수 있고, Bash는 그 밖에는 제한하지 않습니다. 프로젝트 밖 읽기 전에 호스트가 묻는
창은 OpenCode의 것이라서, `safe` 모드에서는 스킬 폴더를 읽을 때도 뜰 수 있습니다.

`lit-plan`이 보여 준 계획은 `.litopencode/plans/drafts/`에 초안으로 저장됩니다. `/start-work`만 입력하면 이
세션의 초안, 가장 최근에 저장한 계획, 마지막 실행의 계획 중 가장 새것을 승인하고 시작합니다. 셋 다 없으면
하나뿐인 열린 계획을 시작하고, 여러 개면 목록을 보여 줍니다. 시작한 초안은 `.litopencode/plans/`로 옮겨지고
답에 그 파일 이름이 나옵니다. `go`나, 계획 바로 다음에 입력한 `yes`로도 시작됩니다. 계획을 따로 저장할 필요는 없습니다.

`/start-work save-plan <JSON>`은 같은 계획을 다시 저장할 수 있습니다. 개정 번호는 저절로 올라가고, 체크했거나
고친 파일은 `<이름>.md.old-1`로 남습니다. 승인된 계획을 저장하면, 저장 안내와 함께 한 단어 시작이 준비됩니다.
같은 세션에서 2시간 안에 `go`를 입력하면 그 계획으로 타이핑 start-work 실행이 시작됩니다. 다른 세션의
`go`나 2시간이 지난 `go`는 평범한 단어입니다. 체크리스트가 프로젝트 밖의 절대 경로를 가리키는 계획에는
`Scope roots: <폴더> (<동작>)` 줄이 있어야 합니다(동작은 `read`, `write`, `execute` 중에서). 이 줄로 덮이지
않은 바깥 폴더가 있으면 save-plan은 저장하지 않고 넣을 줄을 그대로 알려 줍니다. 파일 시스템 루트, 최상위
폴더, 홈 폴더 자체로만 덮을 수 있을 때는 더 좁은 기존 폴더를 적어 달라고 합니다. 코드 펜스 안의 경로와
인라인 코드로 인용한 명령은 세지 않습니다. 타이핑 start-work가 시작되면 올바른 `Scope roots:` 줄 하나하나가
실행의 권한이 되므로, 승인된 계획이 이미 적은 폴더의 단계를 미뤄 두지 않습니다. 이때 그 폴더는 있어야 합니다.

## 스킬 학습 상태

예전 릴리스는 프로젝트의 `.litopencode` 디렉터리에 관찰, 검토, 변형 기록을 남겼습니다. 지금의 LitOpenCode는
그 옛 파일을 읽지도, 바꾸지도, 지우지도 않습니다. 파일은 그대로 두며 프로젝트 소유자가 관리합니다. 목표
원장과 지식 저장소 같은 다른 프로젝트 로컬 상태는 따로 계속 동작합니다.

## 런타임 스킬

*설치할 때 중요한 것은 소스 트리의 목록이 아니라 묶인 페이로드입니다. 선언된 스킬은 모두 새 컴퓨터에서 믿을 수 있기 전에 자기 참조 파일을 스스로 찾아야 합니다.*

```mermaid
flowchart LR
    SK["스킬"] --> Q{"기능을<br/>선언하는가?"}
    Q -->|"자기완결 절차"| AL["이유가 적힌<br/>명시적 허용 항목"]
    Q -->|"자료 묶음이 필요"| C["자료가 <b>묶인 페이로드</b> 안에서<br/>찾아져야 함"]
    AL --> G1
    C --> G1["<b>payload-substance</b>"]
    G1 --> G2["<b>제품 간 동등성</b><br/>다른 제품이 내용을 싣는 곳에<br/>한 제품만 스텁을 실을 수 없음"]
    G2 --> G3["<b>참조 경로 확인</b><br/>SKILL.md의 모든 경로가<br/>tarball에 있어야 함"]
    G3 --> OK["다른 것이 아무것도 없는<br/>컴퓨터에서도 설치되고 동작"]
    style C fill:#d4edda,stroke:#155724
    style OK fill:#d4edda,stroke:#155724
```

<details>
<summary>네이티브 탐색에 쓰이는 정적 스킬</summary>

- <code>agent-roster</code>
- <code>lit-burnoff-file</code>
- <code>autoconference</code>
- <code>autoresearch</code>
- <code>browser-drive</code>
- <code>comment-checker</code>
- <code>debugging</code>
- <code>deep-interview</code>
- <code>doctor-installer</code>
- <code>frontend-ui-ux</code>
- <code>readme-studio</code>
- <code>lit-commit</code>
- <code>lit-crucible</code>
- <code>lit-brainstorm</code>
- <code>ultra-brainstorm</code>
- <code>lit-team</code>
- <code>lit-hijack</code>
- <code>lit-adhd</code>
- <code>lit-init</code>
- <code>lit-comprehend</code>
- <code>lit-handoff</code>
- <code>lit-plan</code>
- <code>lit-scientific-visualization</code>
- <code>lit-diagram-drawer</code>
- <code>lit-schematic</code>
- <code>lit-pptx</code>
- <code>lit-docx</code>
- <code>lit-xlsx</code>
- <code>lit-typographic-motion</code>
- <code>litgoal</code>
- <code>litresearch</code>
- <code>litwork</code>
- <code>lsp</code>
- <code>lsp-setup</code>
- <code>native-goal-verdict</code>
- <code>lit-code</code>
- <code>lit-fetch</code>
- <code>refactor</code>
- <code>reference-benchmark-claims</code>
- <code>release-guardrails</code>
- <code>lit-burnoff</code>
- <code>review-work</code>
- <code>rules</code>
- <code>search-workflow-ideas</code>
- <code>start-work</code>
- <code>structural-search</code>
- <code>lit-humanizer</code>
- <code>tool-guards</code>
- <code>visual-qa</code>
- <code>wikify</code>
- <code>workflow-loop</code>

</details>

### UI 및 Visual QA 안내

`frontend-ui-ux`와 `visual-qa`는 wjgoarxiv-skills로 옮긴 스킬을 가리키는 안내입니다.
헬퍼 스크립트를 싣지 않으며 workflow family의 scaffold나 status 헬퍼도 추가하지 않습니다.

### 관리되는 workflow family

Autoresearch와 Autoconference가 제한된 로컬 workflow를 위한 scaffold/status
헬퍼를 제공합니다. Wikify는 템플릿과 contract를 소유하지만 scaffold나
status helper는 제공하지 않습니다. Wikify probe는
`tool.execute.after`, `chat.message`, `command.execute.before`를 포함한
다섯 개 surface를 확인하며, 나머지 host hook surface는 Wikify contract에
기록되어 있습니다. Wikify는 `tool.execute.after`에서 하나의 제한된
`wikify` tool도 소유하고, Autoresearch나 Autoconference tool은 노출하지
않습니다.

## Release Readiness

출시 담당자는 [`release-checklist.md`](release-checklist.md)를
사용합니다. 이 문서는 현재 설치 동작만 설명합니다.

## 검증

LitOpenCode checkout에서 다음 검사를 실행합니다.

```sh
npm install
npm run build
npm test
npm run typecheck
npm run check:managed-skill-manifest
npm run scan:legacy-tokens
npm run check:version
npm run check:pack-payload
npm run qa:real-surface
npm pack --dry-run --json --ignore-scripts
```

쓰기 없는 로컬 probe:

```sh
node bin/litopencode.cjs doctor --root .
node bin/litopencode.cjs install --dry-run --root .
```

`doctor`는 package, route, command, skill, 로컬 상태를 쓰기 없이 확인합니다.

*패키지에 소스 파일이 있다는 사실만으로는 충분하지 않습니다. `npm pack` 결과 안에서 skill이 선언한 참조가 모두 해소되어야, 아무것도 없는 새 머신에서도 설치 후 동작한다고 말할 수 있습니다.*

```mermaid
flowchart LR
    SK["a skill"] --> Q{"does it declare<br/>a capability?"}
    Q -->|"self-contained<br/>procedure"| AL["explicit allowlist entry<br/>with a written reason"]
    Q -->|"needs a corpus"| C["corpus must resolve<br/>inside the <b>packed payload</b>"]
    AL --> G1
    C --> G1["<b>payload-substance</b>"]
    G1 --> G2["<b>cross-product parity</b><br/>one product cannot ship a stub<br/>where the family ships substance"]
    G2 --> G3["<b>referenced-path resolution</b><br/>every path in a SKILL.md<br/>must exist in the tarball"]
    G3 --> OK["installs and works<br/>on a machine that has<br/>nothing else"]
    style C fill:#d4edda,stroke:#155724
    style OK fill:#d4edda,stroke:#155724
```

## 제거

`litopencode uninstall [--dry-run] [--root <dir>]`은 아래 단계를 한 번에 하고, 설치가 만든 스킬 폴더도 지우며, `litopencode.json`은 남깁니다. 전역 설치를 했다면 그다음에 npm 패키지를 제거합니다.

```sh
npm uninstall -g @litfamily/litopencode
```

직접 하려면, 설치가 전역 `AGENTS.md`에 LitFamily 블록을 넣었다면 그 전에 `litopencode agent-file remove`를 실행하고, 설치가 아이콘 글꼴을 넣었다면 `litopencode icon-font remove`도 실행하세요.
Tern 사이드바에 목록을 넣었다면 `litopencode tern remove`로 뺍니다(`litopencode uninstall`도 목록과 pane 파일을 함께 지웁니다).
그 다음 OpenCode가 관리하는 `opencode.jsonc`(또는 custom root의 `opencode.json`)의
`plugin` 배열에서 `@litfamily/litopencode` 또는 `@litfamily/litopencode@<version>` 항목을 제거합니다.
더 이상 route가 필요하지 않을 때만 `~/.config/opencode/litopencode.json`을 제거하세요.
프로젝트의 `.litopencode/`는 별도 ledger와 receipt입니다. 나중에 재개할 계획이 없다면
그 상태를 버려도 되는지 확인한 뒤 직접 정리합니다.

TUI 패널 항목은 `tui.json`이나 `tui.jsonc`에 있고, OpenCode 2에서는 `cli.json`에 고정된 항목이 있을 수도
있습니다. `litopencode tui remove [--root <dir>]`는 세 파일에서 LitOpenCode 항목만 지우고, 다른 플러그인과
주석은 그대로 둡니다. 바뀌는 파일은 먼저 `<file>.litopencode-backup`으로 복사합니다. 쓰기 전에 모든 파일을
읽고 확인하므로, 깨진 파일이나 지워질 주석이 있으면 아무것도 바꾸지 않고 멈춥니다. `--host v1`이면
`cli.json`은 건드리지 않습니다. `--dry-run`은 같은 결과를 보여 주기만 하고 아무것도 쓰지 않습니다.

## OpenCode 2

LitOpenCode는 OpenCode 1(1.18.29 이상. 패키지가 `engines.opencode >=1.18.29`를 선언하고 OpenCode 1이 이를
확인합니다)과 OpenCode 2에서 모두 돌아갑니다. 두 호스트를 함께 설치할 수 있습니다. OpenCode 1은 `opencode`
명령을 그대로 쓰고, OpenCode 2(npm `@opencode/cli`)는 `opencode2`로 실행합니다. 둘 다 같은
`~/.config/opencode`를 읽으므로 한 번 설치하면 양쪽에 적용됩니다.

**설치.** `litopencode install`은 무엇을 쓰기 전에 호스트부터 찾고, 그때 어느 호스트도 실행하지 않습니다.
`opencode`와 `opencode2` 뒤에 있는 npm 패키지를 읽습니다(`opencode-ai`는 OpenCode 1, `@opencode/cli`는 OpenCode 2.
Windows에서는 npm `.cmd` 실행 파일을 글자로 읽습니다). 뒤에 npm 패키지가 없는 `opencode`(curl 설치 스크립트,
Homebrew, mise)는 일단 OpenCode 1로 봅니다. 어떻게 설치했든 OpenCode 1 설정이 유지되도록 하기 위해서입니다.
`opencode2`와 같은 파일인 `opencode`는 OpenCode 2로 보고, `opencode2`는 언제나 OpenCode 2로 봅니다. OpenCode 1에는
`opencode2`가 없기 때문입니다. 실제 설치는 OpenCode 1로 짐작한 `opencode`에 `opencode plugin`을 부르기 전에
`opencode --version`을 묻고, 2.x라고 답하면 그 호스트에 OpenCode 2 설정을 합니다(dry run은 아무것도 실행하지 않으므로
처음 짐작을 보여 줍니다).
PATH에 두 명령이 모두 없으면 `tui.json`(OpenCode 1)과 `cli.json`(OpenCode 2)을 근거로 삼고, 둘 다 없으면
OpenCode 1 설정을 유지합니다. `--host v1`이나 `--host both`인데 `opencode`가 OpenCode 2뿐이면 아무것도 실행하기
전에 멈춥니다. 그 상태에서 `opencode plugin`을 부르면 OpenCode 2 설정이 바뀌기 때문입니다.
기본값인 `--host auto`는 찾은 호스트를 모두 설정하고, `--host v1`, `--host v2`, `--host both`로 직접 정할 수
있습니다. dry-run 결과의 `host`에 판단이 나옵니다. OpenCode 1 쪽은 그대로입니다. `opencode plugin`이 패키지를
등록하고 TUI 항목은 `tui.json`에 들어갑니다. OpenCode 2 쪽에서 설치 프로그램은 다음을 합니다.

- 두 호스트가 함께 읽는 `opencode.json(c)`의 `plugin` 목록에 항목 하나만 둡니다. OpenCode 2 실행 파일로
  `opencode plugin`을 부르지 않습니다. OpenCode 2는 처음 불러올 때 패키지를 직접 설치합니다.
- OpenCode 2 전용 `plugins` 키에 있는 LitOpenCode 항목을 지웁니다. 같은 id의 플러그인이 둘이면 OpenCode 2가
  뒤의 것을 거부하기 때문입니다.
- `cli.json`의 LitOpenCode 항목을 지우고 `cli.json.litopencode-backup`을 남깁니다. OpenCode 2는 활성
  서버 플러그인의 TUI를 스스로 불러오는데, 거기에 고정된 항목이 있으면 그것이 새 TUI를 가리기 때문입니다.
- 공유 설정에 OpenCode 2 키 `permissions`나 `policies`를 절대 쓰지 않습니다. OpenCode 1은 그 자리에서
  `permissions`를 보면 시작하지 않습니다.

두 호스트에 설치한 뒤 `opencode2` TUI를 처음 열면 OpenCode 2가 `tui.json`의 플러그인 목록을 새 `cli.json`으로
복사하고, 여기에 LitOpenCode 항목도 따라 들어갑니다. 설치 프로그램은 이 복사를 막을 수 없습니다. doctor가 그
항목을 알려 주고, `litopencode install`이나 `litopencode tui remove`를 다시 실행하면 지워집니다.

**Doctor.** `litopencode doctor`는 `host` 블록(찾은 호스트, 근거 파일, 공유 설정의 `autoupdate`에서 읽은
OpenCode 2 플러그인 업데이트 방식)을 보여 주고, `plugin`과 `plugins`에 걸친 LitOpenCode 항목 수를 세며,
`cli.json`에 남은 항목과 OpenCode 1도 읽는 설정에 들어간 `permissions`를 알려 줍니다. doctor는 호스트를
실행하지 않습니다. OpenCode 2가 대상이면 `lsp` 블록에 OpenCode 2는 `lsp` 설정을 받아 두기만 하고 언어 서버를
돌리지 않는다는 설명이 붙습니다.

**똑같이 동작하는 것.** 에이전트(기본은 `lit-loop`, `build`와 `plan`은 숨김), 도구 다섯 개, 단독 `lit` 활성화,
정적 규칙과 독자용 계약, 도구 가드, 플래너 잠금, bounded-authority 진행 기록, 자동 인수인계,
`~/.config/opencode/skills`의 스킬이 모두 OpenCode 2에서 돌아갑니다. OpenCode 2는 도구 두 개의 이름을 바꿨기
때문에 권한 규칙은 `bash` 대신 `shell`, `task` 대신 `subagent`를 쓰고, `write`와 `patch`는 `edit`에 들어갑니다.
그곳에서는 마지막에 맞는 규칙이 이기므로 `lit-plan`은 어떤 권한 모드에서도 `edit`, `shell`, `subagent`,
`execute` 거부로 끝나고, 권한 훅이 다른 규칙과 상관없이 한 번 더 거부합니다. `execute`는 OpenCode 2의 Code Mode
도구로, 모델이 쓴 JavaScript를 `fetch`와 다른 도구와 함께 실행합니다. OpenCode 1에는 없던 도구이고 계획만 하는
에이전트가 가져서는 안 됩니다. 이렇게 거부된 도구는 요청에서 빠집니다. LitOpenCode 도구 다섯 개는 OpenCode 1에서처럼
Code Mode 밖, 모델의 도구 목록에 바로 있으므로 `lit-plan`도 계속 씁니다. OpenCode 1에서 전역 권한을 넓히는 balanced와 yolo
모드는 OpenCode 2에서는 각 LitOpenCode 에이전트 규칙의 앞부분에 들어갑니다. 플러그인이 그곳의 전역 규칙을
바꿀 수 없기 때문입니다. 추론 강도 같은 에이전트별 요청 설정은 모델 요청마다 함께 보냅니다. OpenCode 2는
에이전트의 요청 설정을 저장만 하고 아직 보내지 않습니다.

**OpenCode 2에서 달라지는 것.**

- *슬래시 명령.* 설치 프로그램은 두 호스트에 같은 `command/<id>.md` 파일을 쓰고, OpenCode 2에서는 이 파일이
  같은 이름의 플러그인 명령을 대신합니다. 그래서 모든 lit 명령은 파일에서 오고 목록에 한 번만 나옵니다.
  플러그인은 파일이 없는 명령만 직접 추가합니다(예를 들어 설치 프로그램 없이 `opencode plugin add`만 한 경우).
  OpenCode 2에서 파일로 실행한 명령 차례에는 LitOpenCode 표시가 붙지 않습니다. 플러그인이 직접 보낸 명령에는
  한 번만 쓰는 확인값이 든 표시가 붙어, 손으로 입력한 프롬프트가 흉내 낼 수 없습니다. `/lit-crucible`과
  `/deep-interview`(`lit-plan`), `/start-work`(`lit-implement`)처럼 에이전트가 정해진 플러그인 명령은 명령 파일의
  `agent:` 줄과 같이 먼저 세션을 그 에이전트로 바꿉니다.
- *모델 경로.* OpenCode 2는 자기 모델이 없는 세션을 호스트의 기본 모델로 돌립니다. 에이전트의 모델은 세션을
  만드는 클라이언트만 읽는데, TUI는 읽고 `opencode2 run`은 읽지 않습니다. 그래서 그런 세션의 첫 프롬프트에서
  세션을 에이전트의 경로로 바꿉니다(에이전트가 없으면 `lit-loop`). 그 모델이 카탈로그에 있을 때만 바꿉니다.
  사용자가 고른 모델과, 호스트가 이미 에이전트 모델로 시작하는 하위 세션은 그대로 둡니다. OpenCode 1과 같이
  LitOpenCode가 쓰는 OpenAI 모델이 호스트 카탈로그에 없으면 `openai` 카탈로그에 추가합니다.
- *사용자 메시지로 가는 프로젝트 데이터.* 로컬 지식 기록, start-work 재개 영수증, 자동 인수인계 설정 응답은
  요청의 마지막 사용자 메시지에 붙습니다. OpenCode 1에서도 사용자 메시지의 일부였습니다. OpenCode 2의 system
  부분은 지시를 위한 자리라서, LitOpenCode의 활성화 문구와 규칙, 독자용 계약만 그곳에 들어갑니다.
- *따옴표 프롬프트.* `opencode2 run "lit fix it"`은 단어를 큰따옴표로 감싸 보내므로, 메시지 전체가 따옴표 한 쌍이면
  따옴표를 벗겨 읽습니다. 서버는 이것과 TUI에서 통째로 따옴표 안에 입력한 프롬프트를 구별하지 못해서 그런 입력도
  활성화됩니다. OpenCode 1에서는 활성화되지 않았습니다.
- *점화 표시.* OpenCode 2에는 끝난 답변을 고치는 훅이 없어서 표시가 TUI로 옮겨 갑니다. 세션의 마지막 프롬프트가
  lit 프롬프트이면 프롬프트 아래 줄(`prompt.footer.status`)에 `🔥 LIT IGNITED · <discipline>`이 나옵니다. 자리가 있으면 이번에 불러온 버전도 함께 나오고(`🔥 LIT v<version> IGNITED · <discipline>`), 줄이 짧아지면 버전이 가장 먼저 빠집니다. 상태 카드는 LIT 배지 안에 버전을 보여 줍니다(`🔥 LIT v<version>`).
  OpenCode 1에서는 표시가 예전 자리에 그대로 있습니다.
- *토스트.* OpenCode 2에서는 서버가 토스트를 띄울 수 없습니다. 서버가 사용자 메시지 메타데이터에 남긴 lit 표시를
  TUI가 보고 점화 토스트를 직접 띄우고, OpenCode 1과 같은 관문 토스트(계획 저장, 목표 설정, 기준 통과, 막힘, 완료)에
  더해 OpenCode 2에만 있는 세 가지를 띄웁니다. 작업 단계가 넘어갈 때(`🔥 Stage`, `work 3/7`), 규율이 바뀔 때
  (`🔥 lit-loop → start-work`), 레인이 시작되거나 끝날 때입니다. 한꺼번에 일어난 일은 `+N more`가 붙은 토스트
  하나로 합칩니다. 재시작 안내, `lit now` 제안, 켜 두면 나오는 완료 알림은 OpenCode 1과 같습니다. 서버만 알던
  자동 인수인계 알림은 `.litopencode/notices.jsonl`을 거쳐 화면에 나옵니다. OpenCode 2 서버 플러그인은 이벤트를
  구독할 수만 있고 토스트를 띄울 수 없으므로, 서버가 알림을 그 파일에 한 줄씩 덧붙이면 TUI 플러그인이 시작한 뒤에
  생긴 줄을 토스트로 보여 줍니다(파일 크기에 상한이 있고 심볼릭 링크는 따라가지 않습니다). 서버가 띄우던 나머지
  하나인 점화 토스트는 이미 TUI가 직접 띄우므로, 따로 옮길 스킬 힌트는 남아 있지 않습니다.
- *TUI.* HUD는 OpenCode 2가 공개한 슬롯에 놓입니다. 상태 카드는 `app` 슬롯에서 세션과 사이드바 아래에 그려지고,
  쉬든 일하든 네 줄을 유지합니다. 단계 칩은 에이전트·모델 줄 오른쪽에 슬롯이 없어서 점화 줄과 함께
  `prompt.footer.status`에 있고, 홈 줄은 `home.footer`, 미션 패널은 `sidebar.content`에 있으므로 사이드바를 열어
  두면 보입니다. 카드, 칩, 패널, 홈 줄은 OpenCode 1과 같은 글자 빌더를 씁니다. 플러그인 항목의 `band`, `notify`
  옵션은 OpenCode 2가 넘겨 주는 옵션에서 읽습니다. 푸터 줄은 호스트가 잘라 버리게 두지 않고 터미널 너비에 맞춰
  단계적으로 줄어듭니다. 표시와 전체 칩, 표시와 작은 칩, 칩만, `🔥 1/3`, 불꽃만, 아무것도 없음 순서입니다. 쓸 수 있는
  너비는 전체 너비에서 사이드바(120칸을 넘으면 열려 있다고 가정)와 호스트 자신의 스피너·수치를 뺀 값입니다.
  OpenCode 2는 할 일 목록을 두지 않으므로 미션 진행은 ledger와
  작업 기록과 계획에서 읽습니다. 도구 이름도 다릅니다(`shell`, `subagent`, `id`를 받는 `skill` 도구). 카드는 그
  이름을 읽습니다. OpenCode 2가 플러그인에 주는 사용량 출처는 `client.usage.limits()` 하나입니다. 위치가 로그인한
  OpenCode Console 작업 공간의 OpenCode Go 허용량(5시간 롤링, 주간, 월간 창)입니다. 마지막 답변이 `opencode-go`
  제공자에서 온 세션이면 카드 아래 테두리에 컨텍스트 수치 뒤로 `◑ 5h 42% · ◔ 1w 18%`가 나옵니다. 창마다 쓴 비율을 4분의 1 단위 원(◔◑◕●)으로 앞에 붙입니다(월간 창은 90% 이상일
  때만, 호스트가 요청을 거부 중이라고 알리는 창은 `limited`로 표시). 호출은 1분에 한 번 이하입니다. 다른 제공자,
  로그아웃 상태(응답이 `null`), 오류일 때는 아무것도 그리지 않습니다. OpenCode 2는 제공자 속도 제한 헤더나 이벤트를
  플러그인에 노출하지 않으므로 Anthropic·OpenAI 요금제의 5시간·주간 수치는 없습니다.
- *업데이트.* OpenCode 2에서는 플러그인 안의 자동 업데이트가 없습니다. `opencode plugin update`를 실행하거나
  OpenCode 2의 업데이트 방식에 맡기면 됩니다.

## TUI 미션 패널

OpenCode 1.18은 `tui.json`이나 `tui.jsonc`의 `plugin` 배열에 적힌 TUI 플러그인을 불러옵니다.
이 패키지는 TUI 모듈을 서버 플러그인과 따로 `@litfamily/litopencode/tui`(`dist/host/tui.js`, 플러그인 id
`litopencode`)로 내보냅니다. OpenCode가 두 대상을 한 모듈에 섞는 것을 허용하지 않기 때문입니다. OpenCode 2는
활성 서버 플러그인을 위해 같은 모듈을 스스로 불러옵니다(위 OpenCode 2 참고). `./server`와 `./tui`의 타입 선언은
각 진입점을 모양으로만 적으므로, 어느 호스트의 플러그인 패키지 없이도 해석됩니다.

화면에 그리는 것:

- 작업 흐름 지도: 어떤 스킬이 돌았는지만이 아니라 지금 LIT 작업 흐름의 어디쯤인지 보여 줍니다.
  세션마다 단계표 하나를 따릅니다.
  - 기본 흐름 `interview › plan › work n/m › review › done`
  - lit-loop의 기준 반복: 단계는 같고, lit-loop나 litgoal 세션이 할 일 대신 목표 기준을 셀 때
    work 단계가 `criterion n/m`으로 바뀝니다.
  - litresearch 실행: 세션이 litresearch를 돌리고 있거나 세션이 쓴 실행 폴더가 아직 열려 있으면
    `decompose › wave n › expand › verify › synthesis`를 따릅니다.

  하지 않고 지나간 단계에는 `–`가 붙습니다. 범위가 정해진 `lit-task`는 계획을 만들지 않으므로 plan
  단계를 건너뛴 것으로 보여 주고, 했다고 표시하지 않습니다. `review-work` 없이 할 일만 모두 끝내도
  review는 `–`로 남습니다. 리뷰 명령, 리뷰 막힘, ledger CLI로 끝낸 목표(완료 관문이 리뷰를 포함함)가 있어야
  완료로 바뀝니다. 에이전트가 직접 쓴 `goals.json`에서 끝났다고 표시한 목표는 관문을 거치지 않았으므로
  review를 `–`로 둡니다. 지나온 단계는 LIT 불꽃색에서
  분홍색을 거쳐 LIT accent로 가는 색을 차례로 받고, 앞으로 할 단계는 흐리게 그립니다.
- 입력창 아래 agent/model 줄 오른쪽의 지도 칩: `🔥 LIT` 알약 뒤에 지금 단계 앞뒤를 이어 쓴
  `plan ✓ › WORK ▰▰▰▱▱▱▱ 3/7 › review`가 붙습니다. 지금 단계는 채운 알약과 일곱 칸 막대로 보입니다.
  차례가 끝나면 대화가 다시 일할 때까지 그 단계를 평범한 글자(`work ▰▰▰▱▱▱▱ 3/7`)로 씁니다.
  자리가 넉넉하면 지금 하는 일(`⠹ bash · 0:48`)이 뒤따릅니다. 자리가 좁으면 지금 하는 일을 먼저 빼고,
  다음에는 브랜드와 지난 단계를 빼서 `🔥`, 지금·다음 단계, 다섯 칸 막대만 남기고, 더 좁으면 `🔥`와
  개수만 남깁니다. 자리는 OpenCode에 저장된 사이드바 설정과 세션 종류(하위 세션에는 사이드바가
  없음)로 계산합니다. 설정을 아직 읽을 수 없으면 사이드바가 열려 있다고 보고 좁게 잡습니다.
- 세션 사이드바 맨 위의 미션 패널: 36칸짜리 둥근 상자이고, 위 테두리에 `🔥 LIT ▸ <단계>`, 아래
  테두리에 `n/m criteria`가 붙습니다. 테두리 색이 상태를 보여 줍니다. 일하는 중에는 LIT accent,
  경고가 있으면 LIT 호박색, 끝나면 LIT 초록색입니다. 턴이 돌지 않는 동안에는 켜진 단계가 없고 제목과 상태에 `IDLE`이,
  사용자를 기다리는 중이면 `YOUR TURN`이 보이며 개수는 그대로 남습니다. 안에는 두 줄짜리 `LIT`과 그 옆의 작업 이름·상태,
  굵은 목표 제목, 세로 단계 지도가 들어갑니다. 지도에서 지난 단계는 `◆`, 지금 단계는 굵은 `◉`,
  경고가 걸린 단계는 `⚑`, 남은 단계는 `◇`입니다. 지금 단계까지는 단계 색의 `┃`로, 그 뒤로는 점선
  `┆`로 잇고, plan 옆에는 저장된 계획의 할 일 수, work 옆에는 `iter k`를 적습니다. 그 아래로 1/8칸
  블록으로 칠하고 빈 곳은 가는 선으로 둔 그라데이션 막대, 자세히 한 줄 `└ task 3 · next ▸ <항목>`
  (조사 실행에서는 주장 수와 검증된 수), 지금 하는 일, 기준 목록, 경고, 최근 증거 네 개가 이어집니다.
- 지금 하는 일: 세션이 돌리고 있는 도구의 이름과 걸린 시간입니다. 실행 중인 도구 part의 이름과 시작
  시각만 읽고, 입력(명령, 경로, 인자)은 읽지도 보여 주지도 않습니다. 턴이 도는 동안에만 보입니다.
- 불 단어(`src/tui/fire-words.ts`): 도구와 도구 사이에는 입력창 옆 줄의 같은 자리에 불 단어 하나가 보입니다. `litopencode config spinner off`로 끕니다.
- 띠(band): 화면 맨 아래에 붙는 상태 카드입니다(OpenCode의 `app_bottom` 자리). 세션과 사이드바
  아래를 모두 가로지릅니다. lit을 쓰든 안 쓰든 세션 내내 보입니다. 어두운 테마에 트루컬러나 256색
  터미널이고(`NO_COLOR` 없이) 폭이 74칸 이상이면 큰 카드로 그립니다(`src/tui/mission-card.ts`). 그 밖에서는 단순한
  카드이고, 쉴 때나 일할 때나 똑같이 네 줄입니다. 창이 42칸보다 좁으면 한 줄(LIT 배지, 단계, 작업 수)이라
  글자가 잘리지 않습니다. Apple Terminal은 256색이라고 알리지만 기본 프로필이 밝아서, `COLORFGBG`가
  배경이 어둡다고(예: `COLORFGBG=15;0`) 알리지 않으면 단순한 카드를 씁니다. 256색만 알리는 터미널은 256색 팔레트의
  항목인 색만 받고 카드는 같은 자리에 같게 그려지며(`src/tui/mission-text.ts`의 `depthLine`), 아무것도 알리지
  않는 터미널은 테마의 원래 색을 그대로 씁니다. 색을 칠하는 이스케이프는 OpenCode의 몫입니다. `litopencode doctor`는
  `hud.line` 필드에 `HUD:` 한 줄로 이 터미널이 어느 모습을 받는지와 이유를 알려 주고(카드가 쓰는 `hudLook`과 같은
  답), OpenCode 2에서는 `hud.openCode2` 메모도 줍니다(카드는 `app` 자리를 쓰며, 그 자리를 그리지 않는 빌드는
  카드도 메시지도 보이지 않습니다). 큰 카드의 구성은 이렇습니다.
  - 위 테두리: LIT 알약, 작업 이름, 뒤에 표시가 붙은 상태 글자(`WORK ●`, `IDLE ○`, `COMPLETE ✓`,
    `REVIEW 2/5 ◇`, `YOUR TURN ◆`).
  - 첫째 줄: 단계 지도 `interview – ━━ plan ✓ ━━ WORK ── review · ── done ·`. 오른쪽 끝에 도는 레인 수와 지난 시간이 붙습니다.
  - 둘째 줄: `└` 뒤에 할 일 수와 막대, 목표의 기준 수, 다음 항목이나 열린 경고, 오른쪽 끝에 지금 하는 일. 쉴 때는
    다음 항목이 자기 줄로 내려가고, 쉬는 세션은 마지막 목표를 알려 줍니다.
  - 그 아래로 막대가 달린 도는 작업, 갈래 `┬ 2 lanes in parallel`과 레인 최대 세 줄(그다음은 `+N more`), 스킬 칩.
    해가 낮아질 자리에는, 창이 24줄 이상이면 빈 줄 하나가 더해집니다.
  - 아래 테두리: 짧은 막대가 달린 context 사용량, OpenCode가 알려 주는 사용 한도, 브랜치. 업데이트가
    기다리면 `restart to <버전>`이 맨 앞에 옵니다.

  쉴 때 대여섯 줄, 가장 많아도 아홉 줄이고, 일하는 동안에만 커집니다. 단순한 카드는 아래와 같습니다.
  - 위 테두리 왼쪽에 `🔥 LIT · <작업 이름>`, 오른쪽에 단계가 붙습니다(`● WORK`, `⚑ review blocked`,
    `✓ COMPLETE`, lit 턴 전과 세션이 턴을 돌리지 않는 동안에는 `○ IDLE`. 이때는 OpenCode의 `session.status`를
    읽고, 밝게 켜진 단계가 없습니다).
  - 첫째 줄은 단계 전체를 이어 쓴 지도 `interview – ━ plan ✓ ━ WORK 3/7 ─ review ─ done`, 1/8칸
    막대, 목표의 `n/m criteria`(단계가 이미 기준을 세는 기준 반복에서는 빠집니다), 지금 하는 일, 다음 할 일입니다. 계획에서
    `BLOCKED`나 `IMPOSSIBLE`로 표시된 채 남은 줄은 숫자 뒤에 개수로 붙고(`3/7 · 2 blocked`), 자리가 모자라면 가장 먼저 빠집니다.
    큰 카드, 작업 줄, 사이드바도 같습니다. 경고가 열려 있는 동안에는 지금 하는
    일과 `▸ 다음 일` 자리에 `⚑ <내용>`이 들어갑니다. 쉬는 세션에서는 흐린 지도 옆에 프로젝트의
    마지막 목표를, 목표가 없으면 `add lit to a prompt to start`를 보여 줍니다.
  - 둘째 줄은 스킬 칩입니다. 세션에서 실행된 LitOpenCode 스킬이 여러 개 함께 보입니다. 지금 요청에서
    실행된 스킬은 요청이 도는 동안 LIT accent 색 알약으로 밝게 보이고, 새로 들어온 칩에는 빛이 짧게 한 번
    지나갑니다. 턴이 끝나면 흐려져 최근 목록으로 남고(최근 것이 앞), 다시 실행되면 다시 밝아집니다.
    자리가 모자라면 남은 칩을 `+N`으로 접습니다.
  - 아래 테두리에는 context 사용량(75%부터 주황, 막대는 1%마다 움직임), 첫 lit 턴부터 지난 시간(`⟳ 7m`), git 브랜치가
    붙습니다.
  - 나란히 도는 작업이 둘 이상이면 스킬 칩 줄 아래에 줄이 늘어납니다. `┬ 3 lanes in parallel` 다음에
    작업마다 `├─`/`└─` 한 줄씩입니다(이 세션의 워크플로 스택 항목, 실행 중인 `task` 호출, 최근 15분
    안에 스택이 움직인 같은 작업 공간의 다른 세션). 최대 네 줄이고 나머지는 `+N more`입니다. 줄마다 이름,
    상태 단어(`working`, `paused`, `done`, `failed`, `idle`), 그리고 실제 총량이 있을 때만 게이지
    (`▉▉░░░░░░ 3/10`)가 붙습니다. 총량을 모르면 아는 것(단계, 걸린 시간)을 글로 쓰고 일하는 중이면 작은
    펄스를 보여 줄 뿐 물음표는 쓰지 않습니다. 작업이 살아 있는 동안 카드는 가장 높았던 높이를 유지하고,
    모두 가라앉으면 네 줄로 돌아옵니다. 이 세션의 작업 줄이 먼저 오고 그중 일하는 줄이 맨 위에 서므로, 도는
    작업이 `+N more` 뒤로 숨지 않습니다. 다른 세션 줄은 이 세션의 작업 줄 뒤에 일하는 중, 멈춤, 끝남,
    쉬는 중 순서로 놓이고, 다른 세션이 하나뿐이어도 줄이 생깁니다. 세션마다 훅이
    `.litopencode/liveness/<session>.json`에 작은 기록을 남깁니다(도구 실행 뒤 `alive`, `session.idle`에서
    `idle`, 세션 삭제 시 `ended`). 기록이 있으면 5분 추정 대신 그 기록으로 쉬는 중과 끝남을 정하고, herdr
    pane에서 도는 세션은 `<skill> · <pane>`으로 부르며, 끝난 세션이나 다른 세션이 완료한 start-work 실행은
    1분 동안 `done`으로 보였다가 사라집니다.
  - `lit now`(스킬 `lit-adhd`)가 답하는 동안 테두리, LIT 글자, 게이지가 같은 밝기의 색상환을 따라 돕니다.
    1초에 네 번(노을이 움직일 때는 세 번) 색이 조금씩 바뀌고 깜박이지 않습니다. `motion: false`와 `NO_COLOR`에서는 꺼집니다. 이전
    작업이 있는 작업 공간의 쉬는 세션은 `lit now to see where you left off`를 보여 주고, 그곳에서 처음 연
    새 세션은 같은 뜻의 토스트를 한 번 띄웁니다(OpenCode 1과 2 모두).
  - 카드의 모양은 한 번에 하나이고, `src/tui/mission-looks.ts`의 작은 목록에서 고릅니다. lit-adhd를 실행하는
    길은 모두 되감기 모양이 됩니다. 채팅의 `lit now`와 다른 이름들, `/lit-now`/`/lit-adhd`/`/lit-rewind`(v2에 설치된 별칭
    파일에서 온 것도 포함), 네이티브 `skill` 로드가 그렇습니다. 세션이 사용자를 기다리는 동안(권한 요청이나 질문,
    또는 목표 결정, `BLOCKED:`로 시작하는 답, 예전 방식으로 경계에서 멈춘 start-work 기록으로 끝난 쉬는 턴) 테두리가
    주황빛이 되고 모서리에 `◆ YOUR TURN`이 뜹니다. 주황빛은 3초 호흡으로 천천히 바뀌고 깜박이지 않으며,
    `motion: false`와 `NO_COLOR`에서는 멈춰 있고, 사용자가 입력하면 꺼집니다. `review-work`가 도는 동안에는
    위 테두리가 다섯 갈래(scope, tests, package, security, surface)로 나뉘고 모서리에 `◇ REVIEW 2/5`처럼 보고된
    수를 셉니다. 에이전트가 `review-work` 도구(`action: "lane"`, 갈래 이름, `pass`·`fail`·`blocked`)로 보고한
    뒤에만 그 갈래가 켜집니다. 실패한 갈래는 오류 색이 되고, 보고되지 않은 갈래는 흐리게 남습니다. 목표가 끝나면
    완료 불꽃이 한 번 터지고 카드가 가라앉으며, 평소 턴에서는 다시 터지지 않습니다. 릴리스 게시는 카드가 받는
    신호가 없어서 불꽃도 없습니다.
  - 어두운 테마에 트루컬러 터미널(`COLORTERM=truecolor`나 `24bit`)이나 256색 터미널(`TERM=…256color`)이고
    `NO_COLOR`가 없으면 글자 뒤로 노을이
    깔립니다(`src/tui/mission-sunset.ts`). 반쯤 잠긴 해, 별, 9초마다 지나가는 별똥별, 그리고 스킬 줄이나 레인
    줄처럼 본문 마지막 줄에 흐르는 `~ - .` 바다입니다. 마지막 세 줄의 빈칸에만, 글자에서 세 칸
    떨어진 곳에 그리므로 글자도 줄 수도 너비도 바뀌지 않습니다. 해는 늘 같은 자리에 있고, 창이 24줄 이상이면 세 줄 높이입니다. 글자가 그 줄을
    쓸 때만 낮아지고, 마지막 줄이 길거나 완료 순간에는 보이지 않습니다. 테두리는 분홍에서 보라를 거쳐 accent로 이어지며 해 아래
    선에는 노을빛이 번지고, LIT 알약은 Tokyo Night 색 위에서 숨 쉬듯 밝아졌다 돌아오고, 지금 단계 알약은 보라에서 accent로 넘어갑니다. 경고,
    끝난 목표, 주황빛 모양, 리뷰 갈래, 되감기 모양은 자기 테두리를 그대로 씁니다. 세션의 턴이 도는 동안 바다는 1초에
    여섯 번, 해와 별과 아래 선의 빛은 세 번 움직이며, 바뀌는 칸이 적도록 빛은 네 칸씩 묶어 바꿉니다. 턴 없이 주황빛이나
    되감기 모양만 떠 있을 때는 1초에 네 번입니다. 띠의 타이머 하나로 돌며 그때 세션 상태를
    다시 읽지 않습니다. 쉴 때와 `motion: false`에서는 타이머 없이 멈춰 있습니다. 다른 터미널과 밝은 테마, 74칸보다 좁은 창에서는 단순한
    카드 그대로입니다.
  - 알약, 막대, 일하는 레인의 막대는 같은 칸 수에서 둥근 끝(U+E0B6, U+E0B4)을 갖습니다. 카드, 사이드바 패널, 입력창 칩,
    설치 화면에 같은 규칙이 쓰입니다. Windows Terminal(`WT_SESSION`), VS Code, WezTerm, Ghostty(`TERM_PROGRAM`),
    kitty(`TERM=xterm-kitty`나 `KITTY_WINDOW_ID`)에서 그려지고, 다른 터미널이라도 SSH가 아니고 이 컴퓨터에 아이콘 글꼴(이름에 Nerd Font가 든
    파일, 글꼴 폴더에서 이름만 보고 파일은 열지 않음)이 있으면 그려집니다. 고를 것은 없습니다. `LITOPENCODE_HUD_GLYPHS=square`
    하나만 각진 끝을 강제하는 탈출구이고, 예전에 저장된 `glyphs` 값은 `auto`로 읽습니다. OpenCode가 시작할 때 한 번만 읽습니다.

  하위(subagent) 세션에서는 부모 세션의 카드를 `· in lane`과 함께 보여 주고, 홈 화면에는 띠가
  없습니다. 폭이 좁으면 줄마다 덜 중요한 것부터 덜어 냅니다. 단계 줄은 지금 하는 일과 다음 할 일
  글자, 막대 길이, 막대, 기준 개수를 차례로 빼고, 마지막에는 지금 단계만 남깁니다. 아래 테두리는 브랜치, 시간, context 사용량 순서로 뺍니다. 줄을
  넘기지는 않습니다. 완료 순간도 여기서 함께 보입니다. 이번 OpenCode 시작 때 읽어 들인 코드보다 새
  LitOpenCode가 설치되어 있으면(자동 업데이트 영수증이나 디스크의 패키지로 확인) 아래 테두리 맨 앞에
  경고 색으로 `restart to <버전>`이 붙고, 폭이 좁아져도 가장 늦게 빠집니다. 같은 내용의 토스트도 한 번
  뜹니다. 스스로 다시 시작하지는 않습니다.
- 홈 화면 입력창 아래, OpenCode 팁 다음 줄: `🔥 lit ready · last: <목표> ✓ n/m`. 프로젝트 ledger에
  목표가 있을 때만 보입니다.
- 경고는 색만 바꾸지 않고 늘 `⚑`와 글자를 함께 붙입니다. 색이 없어도 똑같이 읽히게 하려는
  것입니다. 알파가 0인 테마 바탕(system, lucent-orng)은 검게 칠하지 않고 비워 둡니다.
- 관문 사건마다 토스트 하나: 계획 저장 또는 저장 실패, 목표 설정, 기준 통과, 리뷰 막힘과 해결, 완료.
  한 번에 여러 사건이 생기면 가장 급한 것 하나로 합칩니다.
- 목표가 끝나거나, 할 일이 모두 끝나거나, 조사 실행이 보고서를 쓰면 1.2초 안에 끝나는 완료 순간을
  보여 줍니다. 테두리가 초록으로 바뀌고 막대가 끝까지 차며, 돌던 단계와 그 뒤 단계가 60ms 간격으로
  차례로 완료로 바뀝니다. 브랜드에 빛이 한 번 지나가고, 패널 안으로 불씨가 올라가며, `COMPLETE`가
  살짝 넘쳤다가 제자리로 옵니다.
- 같은 순간에 켤 때만 울리는 끝 알림: OpenCode의 `attention.notify`로 데스크톱 알림과 호스트의
  `done` 소리를 보냅니다. 기본은 꺼져 있고, 켜는 법은 아래 옵션에 있습니다. 실제로 울릴지는 OpenCode
  자체의 `attention` 설정이 정합니다. 이 설정은 tui.json에서 `"attention": { "enabled": true }`로 켜기
  전까지 꺼져 있고, 꺼져 있으면 OpenCode가 `attention_disabled`로 답합니다.

데이터는 이미 있는 것만 읽고, TUI를 위해 새로 쓰는 파일은 없습니다.

- 스킬 칩은 OpenCode가 이미 저장하는 세 곳에서 읽습니다. 이름이 LitOpenCode가 싣고 다니는 스킬인
  내장 `skill` 도구 호출(다른 스킬은 빼고, 불러오기에 실패한 호출과 상태 조회는 실행으로 치지 않음),
  이 플러그인의 `lit`, `litwork`, `start-work`, `review-work`, `wikify` 도구 호출, 그리고 맨 `lit`
  라우팅과 슬래시 명령에 붙는 아래의 `metadata.litopencode` 표시입니다. "지금 요청"은 세션이 일하는
  동안 마지막 사용자 메시지 이후에 실행된 것을 뜻합니다.
- `lit`이 모드를 켜거나 명령이 실행될 때(`save-plan` 포함) 이 플러그인이 사용자 메시지 part에 붙이는
  `metadata.litopencode` 표시. 표시가 없는 세션은 쉬는 상태로 보고, 기본 `lit-loop` agent여도 칩과
  패널을 숨깁니다. `/litresearch` 같은 슬래시 명령은 OpenCode의 명령 hook으로 지도에 표시되므로
  `litopencode install`이 쓰는 명령 파일이 있어야 합니다. `plugin` 항목만 있으면 OpenCode가 이를
  평범한 글로 보내고, 지도에는 아무것도 표시되지 않습니다.
- 세션의 OpenCode 할 일 목록(진행도와 다음 항목), 상태(재시도), 대기 중인 권한 요청과 질문, 마지막
  assistant 메시지 기준 context 사용량(75%부터 주황).
- 프로젝트 루트의 `.litopencode/litgoal/lit-loop/goals.json`. 심볼릭 링크와 1 MiB가 넘는 파일은 읽지
  않습니다. CLI가 쓰는 ledger 형태(`goals`와 `activeGoalId`) 말고도 에이전트가 직접 쓴 형태, 곧 맨 위의
  목표 하나, `goal` 아래의 목표, `goals` 목록의 마지막 항목도 읽고, `completed`나 `done`은 통과한 기준이나
  끝난 목표로 셉니다. 세션의 첫 lit 턴보다 먼저 마지막으로 바뀐 목표는 이전 작업으로 보고 빼 둡니다. 목표의
  checkpoint 수가 기준 반복의 iter 수가 됩니다.
- `/start-work`가 남기는 범위 작업 기록 `.litopencode/litgoal/lit-loop/work-schema-3.json`. 이 세션의
  것이고 취소되지 않았을 때만 읽습니다. `work.progressed` 기록 수가 work 단계의 iter 수가 되고, 기록이
  가리키는 계획 파일에서 맨 앞에 붙은 `- [ ]` / `- [x]` 줄을 세어 할 일 수와 다음 항목을 얻습니다.
  계획 파일은 프로젝트 루트 안의 일반 파일일 때만 읽습니다.
- `.litopencode/litgoal/lit-loop/research/` 아래에서 가장 최근에 쓴 실행 폴더. `report.md`가 있으면
  synthesis, `claim-graph.jsonl`에 관문 결과(`verified`, `abstained`, `unresolved`, `refuted`)가 붙은
  주장이 있으면 verify, `journal.md`의 마지막 제목이 `EXPAND`로 시작하면 expand, 주장이 있으면 wave(가장
  큰 `wave` 값이나 `## Wave` 제목 수로 번호를 붙임), 아무것도 없으면 decompose입니다. 세션의 첫 lit
  턴보다 먼저 쓴 폴더는 이전 작업으로 봅니다.
- 지금 하는 일을 위해 세션의 마지막 assistant 메시지에서 실행 중인 도구 part. 도구 이름과 `time.start`만
  씁니다.

움직임은 전환이 일어나는 동안에만 짧은 프레임 타이머로 돌고 끝나면 멈춥니다. 새 줄과 알약은
ease-out-back으로 160ms씩, 60ms 간격으로 들어오고, 막대는 300ms에 차오릅니다. 경고 줄은 220ms에
걸쳐 들어오고 색은 140ms 동안 넘어가며, 빛이 지나가는 데는 400ms가 걸립니다. 지도가 다음 단계로
넘어가면 옛 단계와 새 단계 사이의 세로 선이 위에서 아래로 60ms 간격으로 차오르고, 지금 단계 알약이
한 번 빛납니다. 계속 도는 것은 카드의 노을과 모양, 일하는 레인의 막대나 맥박뿐이고, 보여 줄 것이 있을 때만
돕니다. 지금 하는 일은 미끄러져 들어오지 않고 제자리에서
바뀌며, 도구가 도는 동안에만 걸린 시간이 1초에 한 번 바뀝니다. 쉬는 세션에는 이런 타이머가
없습니다. lit 세션이 열려 있는 동안만 2초마다 목표 ledger, 범위 작업 기록, 조사 폴더를 다시 읽고,
쉬는 세션은 읽지 않습니다.

LIT 부분은 어떤 테마에서든 LIT 색을 씁니다. `🔥 LIT` 알약은 Tokyo Night 색 `#7dcfff`, `#7aa2f7`, `#bb9af7`, `#f7768e`를
따라 넘어가고, 글자마다 자기 칸의 색조를 4.5:1 이상 대비가 날 때까지 진하게 씁니다. 입력 줄의 알약에는 호스트가
불러온 버전이 있으면 `v<버전>`이 붙고, 상태 카드의 배지에도 제목이 다 들어가면 버전이 나옵니다. 단계 색은 불꽃색, 분홍, LIT accent(`#5fd7ff`) 순서로 이어집니다. 지금 단계와 지금 요청의
스킬 칩은 accent 알약이고, 막대는 불꽃색에서 accent로 가며, 상태 색은 LIT 호박색(`#ffaf3c`),
초록색(`#6bdb8f`), 빨간색(`#ff5f5f`)입니다. 다른 알약 글자는 어두운 색(`#0b0f14`)입니다. 글자, 흐린 글자, 패널과
요소 바탕, 테두리, 투명한 바탕은 지금 OpenCode 테마에서 가져옵니다. 밝은 테마에서는 알약 바탕을
밝게 그대로 두고, 글자로 쓰는 LIT 색만 같은 색조 안에서 진하게 바꿔(불꽃색 `#e2521f`, 분홍
`#d81b78`, accent `#0a87b8`, 초록 `#1f9d55`, 호박색 `#b86e00`, 빨강 `#d93a3a`) 흰 바탕에서도 읽히게 합니다. 움직임을 끄려면 `tui.json`에 `["@litfamily/litopencode@<version>", { "motion": false }]`
처럼 적고, 플러그인 자체를 끄려면 OpenCode 플러그인 관리자나 `plugin_enabled`에서 id `litopencode`를 끕니다.

띠 설정도 같은 옵션 객체에 적습니다.

- `{ "band": false }`는 띠만 없애고 칩, 패널, 홈 줄은 그대로 둡니다.
- `{ "band": { "card": true } }`는 상태 카드 아래에 경고, 다음 할 일, 목표를 담은 둥근 상세 카드를 붙입니다.
  목표가 있는 동안 카드는 네 줄로 고정되어, 경고가 생기거나 사라져도 입력창이 움직이지 않습니다.
  카드는 기본으로 꺼져 있습니다.

끝 알림도 같은 객체에 적으며, 적지 않으면 꺼져 있습니다.

- `{ "notify": true }`는 미션이 끝날 때 데스크톱 알림을 보내고 `done` 소리를 냅니다.
- `{ "notify": { "sound": false } }`는 알림만, `{ "notify": { "desktop": false } }`는 소리만 남깁니다.

다른 터미널에서 쓴 ledger(예: `litopencode record-evidence`)는 OpenCode 이벤트를 만들지 않습니다.
그래서 2초마다 도는 공용 ledger 확인이 이를 잡고, 칩·패널·띠가 같은 프레임 시계로 함께 바뀝니다.

항목은 install이 씁니다. 기본 root에서는 `opencode plugin`이 `./tui` export를 보고 직접 항목을 넣고,
LitOpenCode가 중복과 옛 버전을 정리합니다. custom root에서는 LitOpenCode가 직접 씁니다. 이미
LitOpenCode 항목이 있는 파일을 고치고, 없으면 `tui.json`과 `tui.jsonc` 중 먼저 있는 파일을, 둘 다 없으면
새 `tui.json`을 씁니다. OpenCode가 고르는 방식과 같습니다. `./herdr-tui-session.js` 같은 다른 항목과
모든 주석은 그대로 남습니다. `plugin` 목록 안의 주석을 지워야 하는 경우에는 아무것도 쓰기 전에 install을
멈춥니다. `doctor`는 이 항목을 `install.tui`에 보고하고, `install.ok` 값은 바꾸지 않습니다.

## 자동 인수인계

자동 인수인계는 기본으로 켜져 있고, 컨텍스트 창의 40%에서 시작합니다. LitOpenCode 설정 파일에 `"autoHandoff": { "enabled": false }`를 적으면 꺼집니다. `litopencode install`은 퍼센트를 다이얼로 묻고 사용자의 `litopencode.json`에 `autoHandoff`로 저장합니다. `--auto-handoff <10-95|off>`로 미리 답할 수 있습니다. 우선순위는 환경 변수, 프로젝트에서 입력한 퍼센트, 설정 파일, 기본값 순서입니다. 플러그인의 `event` 훅과 `experimental.chat.system.transform` 훅에서 동작하고, 대화 내용은 읽지 않으며 assistant 메시지의 토큰 수만 봅니다.

### 한 번의 흐름

1. 루트 세션에서 끝난 assistant 메시지에는 토큰 수가 들어 있습니다. 플러그인은 입력, 출력, 추론, 캐시 읽기, 캐시 쓰기를 더하고(호스트가 합계를 주면 그 값을 씁니다) `config.providers`에서 얻은 모델의 컨텍스트 창과 비교합니다. 압축 요약, 실패한 호출, 자식 세션의 메시지는 세지 않습니다.
2. 합계가 정한 퍼센트에 닿으면 플러그인은 차례가 끝나기를 기다립니다. 차례나 도구 호출이 진행되는 중에는 아무것도 보내지 않습니다.
3. 유휴 이벤트가 오면 같은 에이전트와 모델로 `promptAsync` 요청을 한 번 보냅니다. 요청 본문은 인수인계를 써 달라고 하면서 표식 줄 `Auto-handoff marker: <세션 id> <ISO 시각>`을 알려 줍니다. lit-handoff 계약 전체는 요청의 system 필드로 전달되므로 화면에 보이는 메시지는 짧게 유지됩니다.
4. 모델은 lit-handoff 계약이 정하는 위치에 인수인계를 씁니다. 루트 `HANDOFF.md`가 있으면 그 파일에, 없으면 git 프로젝트에서 `.handoff/HANDOFF.md`에 씁니다. 표식 줄은 제목 바로 아래에 둡니다.
5. 답이 끝나 세션이 다시 유휴가 되면 플러그인은 세션이 유휴인지(`session.status`) 확인하고 후보 파일 두 곳을 읽습니다. 이 세션의 표식이 들어 있고 요청 뒤에 쓰인 인수인계만 인정합니다. 없으면 압축하지 않고 알림을 띄웁니다.
6. 그다음 마지막 assistant 메시지의 모델로 `session.summarize`를 백그라운드에서 호출하고 "Handoff saved. Compacting the conversation now."를 보여 줍니다. 호출이 실패하면 "Handoff saved. Run /compact now."를 한 번 보여 줍니다.
7. `session.compacted` 뒤에는(플러그인이 시작했든, 사용자가 `/compact`를 직접 실행했든, OpenCode의 자동 압축이든) 다음 시스템 프롬프트에 `<auto-handoff-digest>`가 붙습니다. 파일 위치와 앞 6144바이트를 데이터로 표시해 담으며, 한 번만 붙습니다. 인수인계가 없거나 오래됐거나 다른 세션 것이면 아무것도 붙이지 않습니다.
8. 세션이 다시 발동하려면 사용량이 퍼센트 아래로 내려가야 합니다. 그래서 한 번 닿을 때 요청은 한 번만 나가고, 요청 전에 압축이 일어나면 대기 중이던 발동은 취소됩니다.
9. 이 세션의 start-work 실행이 진행 중이거나(`lit pause`로 멈추지 않은 상태) 목표가 걸려 있으면, 요청에 그 사실이 들어갑니다. 인수인계를 쓰고 경로를 답한 뒤 차례를 끝내라고 하고, 플러그인이 압축한 다음 작업을 이어 간다고 알려 줍니다. 발동 뒤 첫 압축(플러그인이 한 압축이거나, 압축 호출이 실패한 뒤 사용자가 직접 실행한 `/compact`)이 끝나면 플러그인은 `promptAsync`(OpenCode 2에서는 `session.prompt`)를 정확히 한 번 보냅니다. 내용은 `Automatic handoff: the conversation was compacted. Read <path> and continue the current row of the start-work run.`이고, 루프 목표라면 끝이 `the current step of the session's goal`입니다. 알림은 "Compacted. Continuing the start-work run from <path>."입니다. 진행 중인 실행이나 목표가 없으면 아무것도 보내지 않고, 표식이 든 인수인계가 없으면 보내는 대신 알림을 띄웁니다.
10. 요청부터 재개 차례가 시작될 때까지 차례 끝은 인수인계 몫입니다. start-work 드라이버와 스킬 계획 알림은 그동안 따로 보내지 않으므로, 인수인계 차례나 압축 위에 이어 가기 메시지가 겹쳐 쌓이지 않습니다. 압축을 늦추는 것은 이 세션의 차례가 아직 진행 중일 때뿐이고, start-work 실행이 있다는 사실만으로는 늦추지 않습니다. 인수인계 답 뒤에도 세션이 바쁘면 "Handoff saved. Compaction waits until the current turn of this session ends; /compact works by hand."를 한 번 보여 줍니다. 실행 중에 `summarize`가 실패하면 하나뿐인 알림은 "Handoff saved, but OpenCode did not start the compaction. Run /compact now; the run continues by itself after it."입니다.

OpenCode는 세션이 바쁜 동안 들어온 `summarize` 호출을 줄 세웠다가 진행 중인 차례가 끝난 뒤에 응답합니다(OpenCode 1.18.33에서 확인했습니다. 6초짜리 차례 도중의 호출은 6.5초 뒤에 돌아왔고 그 뒤에 압축이 일어났습니다). 그래서 플러그인은 유휴일 때만 호출합니다.

### 설정

| 위치 | 내용 | 참고 |
| --- | --- | --- |
| 채팅 `lit-handoff auto on <percent>`, `lit-handoff auto off`, `lit-handoff auto status` | 저장된 설정 | 메시지 전체가 그 한 줄이어야 합니다. `/lit-handoff auto ...`도 같습니다. 숫자 없는 `on`은 마지막 퍼센트를 다시 쓰고, 없으면 물어봅니다. `on <percent>`는 핸드오프만 저장하고 `/compact`를 알려 주며, `on <percent> compact`는 압축까지 합니다(기본값, 설정 파일, 환경 변수는 압축합니다) |
| `.litopencode/auto-handoff.json` | `{"enabled": true, "percent": 40}` | 위 경로가 쓰고 사용할 때마다 읽습니다 |
| `litopencode.json` 또는 `.litopencode/config.json`의 `autoHandoff` | `{"enabled": true, "percent": 40}` | `{"enabled": false}`가 끄는 스위치입니다. 알 수 없는 키와 잘못된 타입은 설정을 읽을 때 거부합니다. 예전 설치가 써 둔 `{"enabled": false, "percent": null}`은 선택으로 보지 않고 기본값을 그대로 둡니다 |
| `LITOPENCODE_AUTO_HANDOFF`, `LITOPENCODE_AUTO_HANDOFF_PERCENT` | `1` 또는 `0`, 1~99 정수 | 우선순위가 가장 높습니다 |

우선순위는 환경 변수, 저장된 설정, 설정 파일, 기본값(켜짐, 40%) 순서입니다. 1~99 밖의 퍼센트, 1과 0이 아닌 스위치 값, 퍼센트 없이 켜진 스위치는 기능을 끄고, 이유가 상태 응답과 `litopencode doctor`에 나옵니다.

### Doctor

`litopencode doctor`의 출력에 `autoHandoff` 블록이 추가됩니다. 플러그인과 같은 프로젝트(작업 폴더 위의 git 루트, 없으면 그 폴더)에서 읽습니다. 실제로 적용되는 스위치와 퍼센트, 각각의 출처, 프로젝트, 상태 파일 경로, 두 변수 이름, 호스트의 압축 지점, `resume`(압축 뒤에 무엇이 이어지는지), `hostSupport`(호스트가 플러그인의 압축 요청과 프롬프트 전송을 받는지, 어떤 호출로 하는지. OpenCode 1과 OpenCode 2 모두 참입니다), `warnings`가 들어 있습니다. 호스트 지점은 LitOpenCode가 설치하는 창(372,000토큰, 압축은 334,800토큰, 곧 90%)에서만 알 수 있습니다. 그 지점과 같거나 높은 퍼센트는 OpenCode가 먼저 압축하므로 경고가 납니다. 다른 모델은 창과 여유분을 호스트가 정하므로 doctor가 숫자를 내놓지 않습니다.

### 디스크에 남는 것

경로는 `.litopencode/auto-handoff.json`(스위치와 퍼센트)을 씁니다. 인수인계 파일은 모델이 씁니다. 그 밖에는 저장하지 않습니다. 표식은 세션 동안 메모리에만 있으므로, 요청과 압축 사이에 OpenCode를 다시 시작하면 다시 불러오기는 일어나지 않습니다.

## Start-work 자동 진행

코드: `src/autopilot.ts`(턴 끝 처리와 답), `src/autopilot-shell.ts`(셸 검사), `src/autopilot-plan.ts`(계획 줄, Done-when 검사, charter, `goal: native`), `src/autopilot-hooks.ts`(호스트 연결). 상태 파일은 `.litopencode/litgoal/lit-loop/autopilot.json`이며, 실행 중에는 파일 도구와 셸 모두 이 파일을 건드리지 못합니다. 모든 bounded 실행에 시작할 때 붙습니다(입력한 start-work, 계획 질문의 `yes`, `go`, 신뢰된 `start-work init`).

| 연결 지점 | OpenCode 1 | OpenCode 2 |
| --- | --- | --- |
| 셸 검사 | `bash`에 대한 `tool.execute.before`. 예외를 던지면 호출 거절 | `shell`에 대한 `tool.hook("execute.before")`, OpenCode 1 이름으로 보여 줌 |
| 레인 | `task` 호출의 `tool.execute.before`부터 `.after`까지 | `subagent` 호출의 `execute.before`부터 `execute.after`까지 |
| 턴 끝 | 진행 펜스 훅 다음의 `event` `session.idle` | `session.execution.succeeded` / `.failed` (중단된 턴은 그대로 둠) |
| 이어 가기 | `client.session.promptAsync` | `session.prompt` |
| 편지함과 마지막 줄 | `noReply: true`인 `promptAsync`와 토스트 | `resume: false`인 `session.synthetic`과 `.litopencode/notices.jsonl` 알림 |
| 보류 알림 | `client.tui.showToast` | TUI 플러그인이 보여 주는 `.litopencode/notices.jsonl` 알림 |
| 답 | 루트 세션의 합성되지 않은 `chat.message` 부분 | 루트 세션의 `prompt` 훅 |

설정: `litopencode.json`의 `autonomy`(`zero-touch` 또는 `ask`). `litopencode autonomy [zero-touch|ask] [--dry-run] [--root <dir>]`로 보고 바꿉니다. 저장된 값이 없으면 입력한 start-work는 zero-touch, 에이전트가 시작한 실행은 ask입니다. 인증 정보나 환경 변수를 출력하는 명령(`gh auth token`, `git credential fill`, `git var -l`, `printenv`, 인자 없는 `env`)은 두 방식 모두에서 거절되고 미뤄 두지 않습니다.

묻지 않는 실행(`src/autopilot-zero-touch.ts`, `src/autopilot-zero-touch-guard.ts`, `src/autopilot-snapshot.ts`). 입력한 start-work 실행은 먼저 스냅샷을 찍습니다. 프로젝트 파일이 비공개 색인을 통해 bare git 저장소 `.litopencode/snapshots.git`에 `refs/runs/<work-id>` 커밋으로 들어가므로 프로젝트 자체의 git은 건드리지 않습니다. `add -A --force`는 git이 무시하는 파일(계획, 인수인계, 증거)도 담습니다. `.git`, 상태 폴더, `node_modules`, `.env*`, `*.pem`, `*.key`, `id_*`, 5MB가 넘는 파일은 빠지고, 자기 `.git`을 가진 폴더는 아예 저장되지 않으며, `.git`이 가리키는 곳이 없는 폴더는 보통 폴더처럼 저장됩니다. 파일은 프로젝트의 `.gitattributes`와 상관없이 바이트 그대로 저장됩니다. 프로젝트가 500MB 또는 파일 5만 개를 넘으면 가장 큰 폴더를 빼고(`refs/partial/<work-id>`에) 스냅샷을 만들며, 커밋 메시지와 실행 기록이 뺀 폴더와 5MB가 넘는 파일이 있는 폴더를 알리고, 부분 스냅샷이 있는 실행은 그 폴더를 통째로 지우는 것을 거절합니다(파일을 하나씩 지우거나 실행이 직접 만든 폴더를 지우는 것은 됩니다). 프로젝트 폴더 바로 안에 있는 파일이 너무 많으면 여전히 스냅샷이 없고, git이 없거나 스냅샷이 60초를 넘겨도 마찬가지이며, 그 실행은 첫 답에서 이유를 한 줄로 알리는 묻는 실행이 됩니다. 최근 다섯 번의 실행 ref가 남고(부분 ref 포함), 하나의 work id에는 스냅샷이 하나만 있어 나중에 찍은 것이 같은 id의 이전 ref를 대신합니다. 스냅샷이 있으면 실행은 zero-touch이고, 검사는 네 종류만 거절합니다. (a) 금지된 일(푸시, 배포, 태그, 버전 올리기, 리셋, clean, 설정, 실행 charter 밖 커밋, `gh release create`, `defaults write`), 기록을 지우는 git 명령, 셸 확장으로 만든 프로그램이나 동사, (b) 비밀 파일이나 설정 파일, (c) `.git`, 상태 폴더, 또는 프로젝트·실행의 허락 폴더·시스템 임시 폴더·호스트 세션 폴더 밖에 쓰기·옮기기·지우기, (d) 내려받은 것을 바로 셸에 넘기기와 `sudo`. 명령은 먼저 평범한 형태(plain form)로 판단합니다. 쓰기만 하는 텍스트(히어독 문서, 파이썬 편집의 문자열)는 데이터로 보고, 평범한 값으로 정한 이름은 그 값으로 읽으며, 해가 없는 설정 하나를 읽는 `git config`와 `git tag -l` 목록은 `git status`처럼 판단합니다. 실행될 수 있는 것은 그대로 판단합니다. 실행이 쓴 스크립트는 그대로 입력했을 때 실행될 명령이면 프로그램을 시작할 수 있고, 시작한 프로그램은 입력한 명령처럼 판단합니다. 같은 명령 안에서 먼저 쓴 스크립트는 쓴 텍스트 그대로 엄격하게 판단합니다. 거절은 미뤄 두지 않습니다. 실행 상태에 남고(최대 64개), 모델은 그 단계가 실행되지 않았으니 다음으로 가라는 안내를 받으며, 끝 보고(`endReport`)가 그 목록을 알립니다. 끝 보고는 끝낸 줄 수, 막히거나 끝내지 못한 줄, 통과하지 못한 Done-when 검사, 거절된 단계, 복원 줄을 알리고 아무것도 묻지 않습니다. 이전 버전이 쓴 상태 파일에는 종류가 없고, 묻는 실행으로 읽습니다.

복원: `litopencode start-work restore <work-id> [--exact] [--root <dir>]`(`src/cli/start-work-restore.ts`)는 아무것도 지우지 않습니다. 달라진 저장 파일을 되돌려 쓰고, 덮어쓰는 파일과(`--exact`에서는 스냅샷에 없던 파일도, 스냅샷 자체의 제외 대상과 뺀 폴더를 빼고) 먼저 `.litopencode/restored-over/<work-id>-<time>/`로 같은 이름으로 옮깁니다. 스냅샷보다 오래된 파일(압축을 풀어 저장 파일 위에 이름을 바꾼 것, 그 뒤 줄인 큰 파일, 밖에서 옮겨 온 폴더)은 그대로 두고 그대로 두었다고 알리며, 부분 스냅샷의 복원은 뺀 폴더를 알립니다. 복원한 파일 수와 덮어쓴 것·가져간 것·그대로 둔 것과 옮긴 파일을 보관한 곳을 출력하고, 모르는 id는 `no snapshot for <id>; the last 5 runs are kept`(어떤 실행도 저장하지 않았으면 `no snapshot store`)와 1번 코드, 사용법 오류는 2번 코드로 끝납니다.

한도: B 등급 32개, X 등급 16개, 경로 경계 16개, 편지함 한 번에 8개, 같은 계획 상태에 밀어 주기 2번, Done-when 검사 90초(`checkTimeoutMs`는 줄이기만 가능), 답 하나당 다시 실행 100초(`replayBudgetMs`는 줄이기만 가능). 시간이 다 되면 다시 실행한 프로세스 그룹을 끝냅니다. 검사가 따라갈 수 없는 단계는 붙잡아 두고 다시 실행하지 않습니다. 다시 실행할 때 폴더, 보호 경로, 등급을 한 번 더 확인합니다. 진행 펜스가 이미 턴을 이어 갔다면 그 턴에서는 아무것도 보내지 않습니다.

다른 세션: 실행을 가진 세션이 최근 2시간 안에 움직였다면 다른 세션은 읽기만 할 수 있습니다. 파일 쓰기, 도우미 레인, 무언가를 바꾸는 셸 단계는 마지막 활동 시각과 함께 거절됩니다. 2시간 동안 움직임이 없으면 그 세션에서 start-work를 입력해 이전 실행을 끝내고 일을 넘겨받습니다. 작업이 돌아오지 않은 레인은 실행을 열어 둡니다. 30분이 지나면 턴 끝 줄이 `lit lane-finalize <lane>`을 알려 주고, 이 말은 실행을 가진 세션에서만 통합니다. `lit check-back`은 저장된 상태만 보고하는 턴입니다(OpenCode는 플러그인에 예약 기능을 주지 않아 타이머는 없습니다). 다음에 사용자가 입력할 때까지 쓰기, 레인, 바꾸는 셸 단계는 거절됩니다. `litopencode why "<prompt>"`는 상태를 쓰지 않고 경로, 규칙, 차순위, 스킬 계획을 보여 줍니다.

턴 끝 검사: `litopencode config`로 `receiptGate`(off, 기본 shadow, enforce)와 `verifyNudge`(on, 기본 off)를 보고 바꿉니다. lit 세션에서 코드를 고친 뒤 프로젝트 검사가 통과한 적이 없으면 shadow는 경고 한 줄을 보이고, enforce는 프롬프트마다 최대 두 번 턴을 이어 가게 한 뒤 이유를 남기고 멈춥니다. verifyNudge는 어느 세션이든 수정마다 한 번 검사를 청합니다. start-work가 아닌 lit 턴이 HTML, CSS, JSX, TSX, Vue, Svelte, Astro 파일을 고치면 브라우저 검사가 깨끗하게 돌거나 답에 `Interface limitation: <why>` 줄이 생길 때까지 최대 두 번 이어 갑니다. 한 줄짜리 주석을 더한 수정에는 그 줄과 comment-checker 안내가 붙습니다. 작업 행이 있는 lit-plan 답은 `.litopencode/plans/drafts/`에 초안으로 저장되고, 계획을 돌리지 않는 세션의 첫 턴은 가장 새로 저장된 계획을 알려 줍니다. `lit workflow`와 `lit ultracode`는 lit-team의 하위 에이전트 분담을 제안하고 승인 전에는 아무것도 시작하지 않습니다. Windows에서는 번들 규칙이 Git Bash 경로를 설명합니다.

흉내 내지 않고 적어 둔 빈틈:

- BLOCKED: OpenCode 1에는 기본 `/goal`이 없습니다. 거기서 `goal: native` 계획은 `session.idle`의 참고용 검사만 받고, 실행은 자동 진행이 혼자 닫습니다.
- 알려진 빈틈(만들지 않음): 한 계획 상태가 밀어 주기 두 번과 편지함을 다 쓴 뒤에는, 줄이 바뀌지 않은 새 요청이 와도 다시 켜지지 않습니다. 줄이 바뀌면 다시 켜집니다.
- 신뢰 경계: 사용자 입력창에 글을 넣을 수 있는 것은 모두 사용자로 칩니다. 호스트의 권한 확인 창과 같은 경계입니다.
- 감수한 위험: `gh` 읽기는 읽기 권한 없이도 실행 중인 모든 세션에서 돌아갑니다. 통과하는 모양은 네 가지로 정해져 있습니다. `gh api repos/<owner>/<repo>/...`를 그냥 GET으로 읽는 것(쓸 수 있는 플래그는 환경 변수를 건드리지 않는 `--jq` 필터 하나), 그리고 `gh pr list`, `gh pr view`, `gh run view`이며 각각 정해진 몇 가지 플래그만 받습니다. 호스트, 메서드, 필드, 헤더 플래그를 붙이거나 다른 `gh` 형태를 쓰면 보류됩니다. 통과한 읽기는 로그인한 토큰이 볼 수 있는 저장소라면 어디든 보여 줄 수 있고, 실행의 답변이 그 내용을 인용할 수 있습니다.
- 보류 없이 바로 도는 것: 읽기 전용 형태의 읽기 명령(`sed`는 p/d/q/s 스크립트만, `awk`, `sort -o`, 두 번째 `uniq` 인자, `find -fprint*`/`-exec`/`-delete`, `rg --pre`/`--hostname-bin`, `env`·`$ENV`·`input_filename`을 읽는 `jq`, `git branch -D` 등은 제외. `less`, `more` 같은 페이저는 늘 보류), 계획의 Done-when 검사, `package.json`이 있는 폴더에서 돌리는 저장소 자체의 `npm test`와 `npm run test|check|lint|build|typecheck`, 프로젝트 파일에 대한 `node --test`와 `node <script>`입니다. 단어 파서가 붙잡거나 보류한 줄은 하는 일을 기준으로 한 번 더 읽습니다. 따옴표 밖 glob은 펼치고 맞는 파일마다 보호 경로 검사를 하므로 `.env`에 닿는 `cat */.e*`는 거절합니다. 평평한 `for NAME in …; do …; done`은 `$NAME`을 채워 풀어 읽고, 읽기 명령은 `;`, `||`, `|`로 이어도 됩니다. `date`, `docker ps|images|version|info|stats`, `docker system df`, `test`/`[`, `node --check <파일>`도 읽기로 봅니다. 모든 명령이 읽기뿐이면 바로 돕니다. `cd`, `&`, `$(…)`, `${…}`, 백틱, `~`, 겹친 반복문, 값이 없는 변수, 맞는 파일이 없는 glob은 단어 파서의 판정을 그대로 따릅니다. 로컬 단계는 묻지 않고 돌며 `autopilot.json`에 `autopilot.ran_unasked` 이벤트로 남습니다. 쓰기 권한 안에서 대상이 모두 새 경로인 `touch`, `mkdir -p`, `cp`/`mv`, 새 경로로 옮기는 `git mv <원본> <새 경로>`, 프로젝트 안(또는 헌장의) 저장소에서 `git switch -c <이름>`, `git switch <이름>`, `git checkout -b <이름>`이 여기에 듭니다. 헌장 커밋은 헌장 저장소로 들어가는 `cd` 뒤에서도 돕니다. 그 밖의 명령은 X 등급으로 보류합니다. 호스트의 스크래치와 도구 출력 폴더는 이 세션의 자기 폴더(`ownFolders`)라서 이미 보류 없이 읽습니다. 링크는 끝까지 한 단계씩 따라가며, 순환하거나 보호 폴더 안에서 끝나는 링크는 거절합니다.
- 실행기 잔여 위험: 이렇게 도는 프로젝트 스크립트는 작성자가 쓴 일을 무엇이든 하며, 푸시도 할 수 있습니다. 검사는 스크립트 안을 보지 못합니다. 편지함은 그린 목록의 digest를 보여 주고, 그 값을 셸과 파일 도구가 쓸 수 없는 `autopilot.json.digest`에 그릴 때 기록합니다. `lit approve`는 그 값과 맞지 않는 목록을 실행하지 않습니다. BLOCKED: OpenCode는 모델이 돌리는 프로젝트 스크립트도 쓸 수 없는 폴더를 플러그인에 주지 않으므로, 이 digest는 도구를 통한 수정만 막고 계획된 스크립트는 막지 못합니다.
- `sort`는 정렬 옵션(`-n -r -u -f -b -k -t`와 그 긴 이름)만 쓸 때 읽기로 봅니다. 다른 옵션이나 `--output`/`--compress-program`의 앞부분은 보류합니다. 보호 경로 검사는 `cd`를 따라가므로 `cd ~/.config && cat gh/hosts.yml`도 전체 경로와 똑같이 거절합니다. git 폴더 안에 쓰는 명령은 워크트리의 gitdir와 공통 폴더까지 거절하고, 읽기는 그대로 둡니다. 호스트 홈의 비밀을 담은 폴더를 재귀로 읽는 명령(`grep -r x ~`)도 거절합니다.
- 지우는 대상과 옮기는 원본은 실행 상태나 `.git`을 담은 폴더인지 검사합니다. 대상 폴더는 대상/원본 이름으로 검사하므로 `cp ../x .`, `mv a .`는 통과하고 `rm -rf .`, `mv .git x`는 거절합니다. `git clean`은 경로 인자(없으면 정리하는 폴더)로 검사하고, `git stash -u|-a`(`--incl`, `--al`처럼 긴 옵션을 줄여 쓴 형태 포함)는 거절하며, 상태를 담은 폴더에서 시작하는 `find … -delete`는 계속 거절합니다. `jq -L`/`--library-path`는 거절하므로 `lit approve x`로 다시 돌릴 수 없고, `import`/`include` 필터는 읽기로 보지 않습니다. 재귀 읽기 검사는 이어 쓴 명령마다 따로 하므로 `grep -r x src && ls ~`의 `ls ~`는 보통 읽기로 검사하며, `-a`는 `cp`에서만 재귀로 봅니다. glob 인자는 보호 경로 검사를 위해 펼치므로 `cat .env*`는 거절하고, 맞는 파일이 없거나 `[[:`를 쓰면 붙잡아 둡니다. 폴더 부분의 glob은 두 번째 읽기에서 펼치므로 `cat */.e*`도 거절합니다.
- 실행 파일을 읽을 수 없으면 검사하는 호출을 모두 거절합니다. 이때 직접 입력한 `lit cancel`은 그 파일을 옆으로 옮기고(`work-schema-3.json.unreadable-<시각>`) 실행을 끝냅니다.
- 검사가 실패하면 막는 쪽으로 닫힙니다. 실행 중에 실행 파일을 읽지 못하거나, 상태를 쓰지 못하거나, 레인의 부모 세션을 확인하지 못하면 그 호출을 거절합니다. 4096바이트가 넘는 셸 명령은 거절하고 저장하지 않습니다.
- 실행 상태 폴더나 `.git`을 담은 폴더를 지우거나 옮기거나 덮어쓰는 명령(`rm -rf .`, `mv .litopencode x`, `find .. -delete`)은 대소문자와 상관없이 거절합니다. `~/`로 시작하는 인자는 홈 경로로 검사합니다. edit와 write 도구도 셸과 같은 보호 경로 검사를 거칩니다. `lit approve x`로 BLOCKED 행이 기다리던 단계가 돌면, 답에 BLOCKED 줄을 지우고 행에 표시한 뒤 다음으로 가라는 말이 붙습니다.
- Done-when 검사는 실행을 시작할 때 고정합니다. 명령과 스크립트의 sha-256을 보호된 상태 파일에 적어 둡니다. 검사 줄이나 스크립트, 고정 기록이 바뀌었거나 시작할 때 고정할 스크립트가 없었다면 검사를 돌리지 않고, 실행은 스스로 닫히지 않습니다. 검사 줄을 지워도 고정해 둔 검사는 그대로 돕니다.
- 편지함은 6000바이트 안에 들어가도록 만듭니다. 줄은 잘라 쓰고, 보류한 단계는 그 줄 전체가 들어갈 때만 목록에 올라 다시 실행 대상이 됩니다. 나머지는 "보이지 않음"으로 세기만 하고, 그 답으로는 다시 실행하지 않습니다. 자동 진행이 더하는 메시지는 마지막 안전장치로 6000바이트에서도 자릅니다. Done-when 검사와 다시 실행하는 단계는 각자의 프로세스 그룹에서 돌고, 끝나거나 시간이 다 되면 그룹째 끝냅니다.

### 추천 단계

`src/suggestion-tier.ts`입니다. lit 경로를 타지 않고 슬래시 명령도 없는 루트 요청에서 `chat.message`(OpenCode 1)와 세션 `prompt` 훅(OpenCode 2)이 부릅니다. 먼저 코드 블록, 인라인 코드, 호스트 알림 블록을 지웁니다. 규칙은 모두 옮겨 간 확장 스킬을 가리키고, 확장 사본이 설치돼 있을 때(`.litfamily-extension.json` 영수증)만 적으므로 이 단계에는 설치 안내 줄이 붙지 않습니다. 설치된 확장의 규칙이 걸리면 스킬마다 한 줄과 "none"을 담은 메모를 붙이고, 그 밖에는 아무것도 붙이지 않습니다. 핵심 스킬은 `lit`으로만 부릅니다. `lit` 요청의 스킬 계획은 지금처럼 설치되지 않은 확장을 설치 줄과 함께 적습니다. 번들 humanizer 규칙과 인터페이스 편집 뒤 힌트도 세션에서 `lit`이 처음 켜진 뒤부터 붙습니다. 규칙은 `node tools/suggestion-eval.mjs --heldout` 결과가 dev 절반과 `test/fixtures/suggestion-eval/heldout.sha256`로 고정한 held-out 절반 모두에서 재현율 0.85 이상, 근접 오답 0.10 이하일 때만 넣습니다. `npm test`는 dev 절반만 채점하고 held-out 절반은 해시만 확인합니다. held-out 절반은 규칙을 바꿀 때마다 이 명령으로 한 번만 채점합니다.

| 규칙 | dev 재현율 / 근접 오답 | held-out 재현율 / 근접 오답 |
| --- | --- | --- |
| lit-scientific-visualization | 1.00 / 0.00 (8 / 6) | 1.00 / 0.00 (8 / 6) |
| lit-diagram-drawer | 1.00 / 0.00 (7 / 6) | 1.00 / 0.00 (7 / 6) |
| lit-docx | 1.00 / 0.00 (6 / 6) | 1.00 / 0.00 (6 / 6) |

슬라이드 규칙은 넣지 않았습니다. lit-brainstorm은 핵심 스킬이라 그 규칙을 뺐습니다.

## 안전과 업데이트

- `lit-plan`은 계획 전용입니다. `edit`, `bash`, `task` 권한을 허용하지 않습니다.
- `balanced`와 `yolo`는 선택형 권한 모드입니다. `balanced`에서는 위험한 shell 패턴이
  계속 ask로 남고, `yolo`도 planner의 deny guard와 하위 agent 재귀 위임을 풀지 않습니다.
- 패키지 시작과 대화형 `install`/`doctor` 성공 뒤에는 정확한 버전을 확인하는 foreground
  update barrier가 동작합니다. `--no-auto-update` 또는 `LITOPENCODE_NO_AUTO_UPDATE=1`로
  끌 수 있습니다. cache-only 알림은 `NO_UPDATE_NOTIFIER=1` 또는
  `LITOPENCODE_NO_UPDATE_CHECK=1`로 끌 수 있습니다.
- 시작할 때 설치된 업데이트는 OpenCode를 다음에 시작할 때 적용됩니다. 업데이트를 실행한
  프로세스는 이전 플러그인으로 계속 동작합니다. 실패한 업데이트가 깨끗하게 되돌려졌다면
  시작 시에는 같은 버전을 하루 동안 다시 시도하지 않습니다(직접 실행한 `install`은 진행합니다).
  시작할 때마다 `~/.litopencode/auto-update-check.json`에 시각, 실행 중인 버전, 결과를 남깁니다.
  `doctor`는 이 기록과 receipt를 읽어 `autoUpdate.state`, `cause`, `nextStart`, 원인별 조치 표를
  보여 줍니다. 실행 중인 OpenCode 내부는 볼 수 없으므로 새 버전을 확실히 쓰려면 다시 시작하세요.
- `skills`나 `command` 폴더가 링크여도 업데이트합니다. 업데이트가 실패해 되돌릴 때 링크된 폴더
  안에서는 LitOpenCode가 쓴 항목만 되돌립니다. 설정 파일이 심볼릭 링크이면 업데이트를 건너뛰고, `litopencode update`가 그 사실을
  알려 줍니다. OpenCode 1을 시작할 때 건너뛴 업데이트는 `doctor`에서도 볼 수 있습니다.
- Public-source retrieval에는 SSRF 검사, redirect 검증, byte 제한, access verdict가
  있습니다. 가져온 본문은 명령이 아니라 데이터로 처리합니다.

## 패키지 경로

- 패키지와 plugin id: `litopencode`
- CLI binary: `litopencode`
- 공개 export: `litopencode`, `litopencode/server`, `litopencode/tui`
- 전역 route 파일: `~/.config/opencode/litopencode.json`
- 프로젝트 override: `.litopencode/config.json`
- Durable 상태: `.litopencode/litgoal/`
- 사용자 상태 루트: `~/.litopencode/`

## 스킬 이름 변경

`lit-crucible`(채팅에서는 `lit-crucible`, `lit crucible`, `hyperplan`, `/lit-crucible`로 부릅니다. 띄어 쓴 형태는 첫 `lit` 바로 뒤의 낱말일 때만 인식하며 `src/activation-routing.ts`의 `startsCrucibleRoute`가 OpenCode 1과 2에 같이 적용하므로 `lit fix the crucible test`는 lit-loop에 남습니다)은 한 스킬에 세 가지 모드를 둡니다. 모드는 있는 것에서 골라 답변 첫 줄에 이름을 밝힙니다(`src/crucible-mode.ts`). 계획이 없거나 프롬프트가 자기 요청을 가져오면 기획 전 패킷, 체크된 줄이 없는 계획이면 계획 프리모템, 이 세션의 실행이나 체크된 줄이 있는 계획이면 실행 중 점검입니다. 계획은 프롬프트의 경로, 이 세션의 실행, 승인을 기다리는 초안, 열린 계획 하나뿐인 경우의 순서로 고릅니다(맨 `start-work`가 쓰는 열린 계획 목록이라 짧은 체크리스트도 계획으로 칩니다). 열린 계획이 여럿인데 경로가 없으면 어느 쪽인지 묻습니다. 판단하는 두 모드는 패킷 본문 뒤에 `skills/lit-crucible/references/premortem.md`를 붙이고, 새 계획을 쓰지 않으며, 진행 중인 실행을 워크플로 스택에 그대로 두고, 계획 저장기(`createPlanDraftSaver().judging`)가 그 턴을 건너뛰어 작업 줄을 인용한 답이 초안으로 저장되지 않고 열려 있던 승인 질문도 그대로 남습니다. 실행 중 점검의 도우미는 task 도구로 부르는 `lit-oracle`입니다. 계획 전용 `lit-plan` 에이전트는 task 도구도 편집도 없고 `/lit-crucible`이 도는 에이전트이기도 해서, 거기서는 세션이 직접 판단했다고 밝히고 `FIX`나 `STOP`의 줄을 쓰지 않고 보여 줍니다. 드라이버의 권유는 움직이지 않는 열린 줄에 대한 두 번째이자 마지막 재촉에 붙는 한 문장이며, 줄 번호마다 한 번이라 수정으로 줄 문구가 바뀌어도 다시 권하지 않습니다(`.litopencode/litgoal/lit-loop/autopilot.json`의 `crucibleOffered`). 프롬프트에 적은 경로는 백틱, 대괄호, 굵은 글씨, `@` 뒤, 절대 경로, 실행 폴더 기준 상대 경로로 써도 읽고 조사가 붙어도 인식하며, 프로젝트 안으로 풀려야 합니다. 읽을 수 없는 경로는 다른 계획이나 패킷으로 넘어가지 않고 `Crucible mode: plan not found`로 답합니다. 계획을 고르는 것은 가리키는 말(프리모템, 중간 점검, 이 계획, 실행, 군더더기)뿐이고, `check-in`을 포함한 다른 낱말이 있으면 자기 요청으로 봅니다.

새 명령은 `/lit-crucible`, `/lit-init`, `/lit-commit`, `/lit-burnoff`, `/lit-burnoff-file`,
`/lit-korean`, `/lit-fetch`, `/lit-code`, `/litgoal`(이전 `durable-litgoal`)입니다. 이전 이름은 한 릴리스 동안 새 명령으로
연결되며, 이름 변경 안내가 한 줄 표시됩니다. 다음 마이너 버전에서 이전 이름을 제거합니다.
설치·업데이트는 새 복사본을 검증한 뒤 설치 도구가 관리하는 이전 이름의 스킬 디렉터리를
제거합니다. 사용자 소유 파일은 보존합니다. 자세한 내용은 [마이그레이션 안내](migration.md#skill-id-renames)를 참고하세요.

## 문서

- [빠른 시작](../README-Ko-KR.md)
- [English reference](reference.md)
- [Changelog](../CHANGELOG.md)
- [마이그레이션](migration.md)
- [터미널 마크](lit-mark.md)
- [출시 담당자 체크리스트](release-checklist.md)


## 설치된 원본 스킬 파일

`lit-handoff`의 원본은 선택한 OpenCode 설정 루트의
`skills/<id>/canonical/`에 그대로 설치합니다. 먼저 native 스킬의 `SKILL.md`를 읽고,
그 파일의 디렉토리를 기준으로 `exact_source_root`를 해석하세요. 슬래시 명령과
bare 경로도 같은 native 스킬 위치를 사용합니다. 프로젝트나 command 디렉토리를
기준으로 원본을 찾으면 안 됩니다. 패키지 설치에는 참조 파일 전체가 포함되며
개발자의 checkout이 필요하지 않습니다.

Doctor는 패키지 원본뿐 아니라 설치된 파일 목록과 해시도 확인합니다. 설치 파일
누락은 무결성 오류이며, 이 검사는 아무것도 설치하지 않습니다.

재설치할 때 생성 표시가 없는 사용자 스킬은 보존합니다. 생성된 wrapper의 새
canonical 하위 트리는 패키지의 파일 목록과 해시가 일치할 때만 교체합니다.
수정·추가·누락된 파일이나 심볼릭 링크가 있으면 거부합니다. 변경한 파일은 관리
트리 밖에 백업한 뒤 다시 시도하세요. 이 하위 트리가 없는 이전 flat wrapper에는
누락된 원본을 추가할 수 있습니다. 기존에 생성된 wrapper와 배포 파일은 계속
설치 도구의 관리 대상이므로 교체될 수 있습니다. 모든 생성 파일의 편집 내용을
보존한다는 뜻은 아닙니다.


과학 스킬의 Python 모듈을 일반적으로 import하면 `__pycache__` 파일이 생길 수
있습니다. Doctor는 해당 경로를 `canonicalCacheFiles`에 표시합니다. 정상 파일인
CPython/PyPy 태그의 `.pyc`(최적화 태그 포함)가 해시가 그대로인 관리 대상 `.py`에
대응하는지 확인하며, 바이트코드를 실행하거나 그 내용을 신뢰하지 않습니다.
그 밖의 추가 파일, 원본 누락·수정, 파일이나 디렉토리의 심볼릭 링크는 계속 거부합니다.

캐시가 생긴 상태에서 재설치하면 이전 스킬 트리 전체를 native 스킬 탐색 범위 밖인
`<config-root>/.litopencode-canonical-backups/<unique-id>/skill`에 보관합니다.
`prepared.json`은 이동 전 기록이고 `receipt.json`은 보관 완료 기록과 캐시별
SHA-256을 담습니다. 실제로 사용할 위치에는 원본을 새로 복사하므로 보관한
바이트코드가 새 원본보다 먼저 실행되지 않습니다. 캐시 없는 재설치와 이전 flat
wrapper 이전에는 보관 사본이 필요하지 않습니다. 교체나 안전한 복귀가 실패하면
안내된 복구 경로를 보존하고 확인하세요. 설치 성공으로 간주하면 안 됩니다.
이 검사는 일반적인 사용과 감지한 경로 변경을 다루며, 적대적인 동시 파일 변경까지
막는다는 보장은 아닙니다.

## 심볼릭 링크된 native 스킬 루트와 다른 위치의 같은 이름 스킬

Install은 `<root>/skills`가 심볼릭 링크여도(예: `~/.config/opencode/skills`가 다른
디렉토리를 가리키는 경우) 의도적으로 그 링크를 따라가며, 이 경우에도 설치는
성공합니다. `install`과 `doctor` 모두 이제 이 링크를 보고하므로 조용히 다른 곳에
쓰는 일이 없습니다: 링크 경로, 실제로 해석된 대상 경로, 그리고 그 대상이 git
작업 트리 안에 있다면 저장소 루트까지 알려줍니다. 관리 대상 스킬 디렉토리가 그
저장소 안에 나타나기 때문입니다. 스킬 디렉토리가 개인 git 저장소를 가리키는
사용자라면 설치 후 그 저장소 안에 수십 개의 새 디렉토리가 생기는 것을 예상해야
합니다. 이 경고는 설치 실패가 아니라 링크를 다시 정리하라는 안내로 받아들이세요.

`doctor`는 이에 더해 `install.nativeSkills.shadowedSkills`를 보고합니다. 관리 대상
스킬 id마다, OpenCode가 함께 읽는 다른 스킬 루트에 같은 이름의 `<id>/SKILL.md`
사본이 있는지 확인합니다 — 사용자 수준의 `~/.agents/skills`, `~/.claude/skills`,
그리고 현재 작업 디렉토리 기준 프로젝트 수준의 `.opencode/skills`, `.claude/skills`,
`.agents/skills`가 대상입니다. OpenCode는 둘 중 어느 사본이든 불러올 수 있으며, 이
문서는 어느 쪽이 우선하는지 단정하지 않습니다. 해석한 경로가 관리 대상 native
스킬 루트와 같으면 같은 트리이므로 shadow로 표시하지 않고 제외합니다. Shadow
표시는 안내용이며 `nativeSkills.ok`나 doctor 전체의 `install.ok`를 바꾸지 않습니다.
보고된 shadow를 해결하려면 관리되지 않는 사본을 지우거나 이름을 바꾸세요. 그대로
두면 OpenCode가 LitOpenCode가 관리하는 사본 대신 그 사본을 불러올 수 있습니다.

## 옮긴 콘텐츠 스킬

`lit-pptx`, `lit-docx`, `lit-xlsx`, `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization`, `frontend-ui-ux`, `visual-qa`, `lit-typographic-motion`, `readme-studio`는 별도 모음인 wjgoarxiv-skills로 옮겼습니다(계열은 `decks`, `documents`, `sheets`, `figures`, `design`, `video-covers`). 각 id는 같은 이름의 네이티브 스킬로 남고, 설치되는 폴더에는 `SKILL.md` 하나만 있습니다. 경로는 그대로 동작합니다. 네이티브 스킬 선택기, 범위가 분명한 `lit` 발표자료·보고서·다이어그램·P&ID·영상 요청, `frontend-ui-ux`와 `visual-qa` 채팅 경로, 화면 파일 수정 뒤의 안내, `/lit-scientific-visualization`이 모두 이 안내로 이어집니다. 안내는 모음 안의 경로를 알려 주고 설치 줄 네 개를 줍니다. OpenCode가 읽는 같은 이름의 폴더(`~/.config/opencode/skills`, `~/.agents/skills`, `~/.claude/skills`)를 읽기만 하는 `ls -d`, 안내 폴더를 통째로 `~/.config/opencode/extension-backups/<YYYYmmdd-HHMMSS>/`로 옮기는 줄(OpenCode 1과 2 모두 그곳에서 스킬을 읽지 않고, 지우는 것은 없습니다), 사용자가 받아 둔 사본의 `variants/litopencode/<id>/`를 넣는 `cp -R`, 그 안에 설치 기록 `.litfamily-extension.json`(`id`, `source`, `variant`, `installed_at`)을 남기는 줄입니다. 업데이트는 같은 네 줄을 다시 실행하고, 제거는 옮기는 줄만 실행합니다. `litopencode extensions`가 같은 일을 코드로 합니다(아래). 사본의 `SKILL.md`에는 LitOpenCode 생성 표시가 없으므로 설치기는 이 폴더를 설치 기록과 함께 사용자 소유로 보고 보존하며, doctor는 `preserved`로 표시합니다. 옮긴 스킬의 런타임은 LitOpenCode에 없습니다. `motion-runtime` 명령, Office·그림 의존성 점검, 설치 때의 미리 받기가 모두 빠졌습니다.

### `litopencode extensions`

`litopencode extensions <동사>`는 열일곱 개 스킬(위의 열 개와 안내 폴더가 없는 `3dscenes` 일곱 개: `3d-director`, `3d-build`, `3d-lookdev`, `3d-assets`, `3d-web`, `3d-review`, `3d-plant`)에 대해 네 줄이 하는 일을 코드로 합니다. 3D 스킬은 안내 폴더가 없어서 제거해도 되돌릴 것이 없고, `update --all`은 설치된 확장 전체를 뜻합니다. `list`(읽기 전용, `--json`)는 스킬마다 상태를 보여 줍니다. 상태는 `not-installed`(LitOpenCode 안내 폴더가 있으면 `pointer: true`), `installed`(`id`가 맞는 `.litfamily-extension.json`이 있음, 기록의 variant, `installed_at`, source를 함께 표시), `user-managed`(설치 기록도 생성 표시도 없는 폴더), `unsafe`(심볼릭 링크) 중 하나입니다. `competing`에는 `~/.agents/skills`, `~/.claude/skills`, 현재 프로젝트의 `.opencode/`, `.agents/`, `.claude/` 스킬 폴더에 있는 같은 이름의 `SKILL.md` 폴더 경로가 들어갑니다.

`check`(읽기 전용, `--json`)는 손볼 것이 있으면 1로 끝나고, 찾은 것마다 고치는 줄을 하나씩 출력합니다. 같은 이름 사본, 설치 기록이 없는 폴더, source 경로가 사라진 기록, 안전하지 않은 대상, 다른 LitOpenCode 버전의 안내 폴더가 그 대상입니다. `extension-backups/` 아래 백업 개수와 전체 크기, 아직 전달되지 않은 확장 안내는 참고로만 보여 주고 실패로 치지 않습니다.

`install <id...>|--family <이름>|--all`, `update [<id...>|--all]`, `remove <id...>`는 `--yes` 전까지 할 일만 출력합니다. 터미널(stdin과 stdout이 TTY이고 `CI`가 없을 때)에서는 할 일을 보여 준 뒤 `Install now? [y/N]`(`Update now?`, `Remove now?`)을 묻고, `y`나 `yes`일 때만 실행합니다. `--yes`, `--dry-run`, CI, 파이프는 묻지 않습니다. install은 같은 이름 사본이 있으면 멈추고, `--allow-shadow`를 주면 경고만 하고 진행합니다. 그 사본에는 아무것도 쓰지 않습니다. `variants/litopencode/<id>/`를 `skills/` 아래 임시 폴더에 복사하고, 설치 기록(`id`, `source`, `variant`, `installed_at`, 그리고 설치 기록과 Python 바이트코드를 뺀 트리의 해시 `sha256`)을 쓰고, 원본 해시와 대조합니다. 그다음 기존 폴더를 통째로 `extension-backups/<YYYYmmdd-HHMMSS>[-n]/<id>`로 옮기고 임시 폴더를 제자리로 바꿉니다. 바꾸다 실패하면 옛 폴더를 되돌려 놓습니다. 원본에 심볼릭 링크나 특수 파일이 있거나, 대상이나 백업 폴더가 심볼릭 링크이거나, `variants/litopencode/<id>/SKILL.md`가 없으면 아무것도 쓰기 전에 멈춥니다. update는 내용 해시만 비교합니다. 원본 해시가 기록과 다를 때만 다시 설치하고, 같으면 `current`라고 출력합니다. 해시는 같은데 원본 경로만 바뀌었으면(`--from <사본>`과 캐시 사본을 오갈 때 등) 백업이나 복사 없이 설치 기록의 `source` 값만 고쳐 씁니다. remove는 설치 기록이 있는 폴더만 백업으로 옮기고, 직접 넣은 폴더는 경로를 알려 주며 거절합니다. 그 뒤 `litopencode install`이 안내 폴더를 되돌려 놓습니다. `prune-backups [--older-than <일수>]`는 날짜 폴더와 크기를 보여 주고, `--yes`가 있을 때만 `extension-backups/` 바로 아래 폴더를 지웁니다.

`--from <clone>`이 없으면 모음은 `$XDG_CACHE_HOME/litopencode/extensions-src`(기본 `~/.cache/litopencode/extensions-src`)에 `variants/litopencode`만 받는 얕은 sparse git 클론으로 둡니다. 임시 폴더에 받은 뒤 다 받으면 이름을 바꾸고, 실제로 쓰는 `install --yes`와 `update --yes`는 먼저 다시 받아 오므로 모음보다 오래된 캐시가 새 스킬을 가리지 않습니다. 드라이런에서 캐시에 없는 스킬은 실패하지 않고 받아 온 뒤에 정해진다고 알려 줍니다. git이 없거나 오프라인이면 `update`는 `--from` 안내와 함께 멈추고, `install`은 캐시에 요청한 스킬이 모두 있을 때만 그 캐시로 계속하며 그렇다고 알립니다. 아무것도 설치하지 못하면 멈춥니다. doctor는 `extensions` 항목을 더하고, 그 `line`은 `EXTENSIONS: <n> installed, <n> pointers, <n> need a look` 꼴입니다. 확인할 것이 있으면 설치 안내에 `litopencode extensions check`를 가리키는 줄이 하나 붙습니다. 저절로 바뀌는 것은 없습니다.

### 확장 스킬 손으로 설치하기

모음을 한 번 내려받고 스킬마다 아래 네 줄을 실행합니다. 첫 줄은 같은 이름의 폴더를 보여 주기만 하고, 나머지 세 줄이 옮겨 두기, 복사, 설치 기록을 맡습니다. 업데이트할 때는 네 줄을 다시 실행하고, 빼고 싶을 때는 둘째 줄만 실행하세요. `XDG_CONFIG_HOME`을 설정했다면 `~/.config/opencode/` 대신 `$XDG_CONFIG_HOME/opencode/`를 씁니다.

```sh
ls -d ~/.config/opencode/skills/<skill> ~/.agents/skills/<skill> ~/.claude/skills/<skill> 2>/dev/null
d=~/.config/opencode/extension-backups/$(date +%Y%m%d-%H%M%S); [ ! -e ~/.config/opencode/skills/<skill> ] || { mkdir -p "$d" && mv ~/.config/opencode/skills/<skill> "$d/"; }
mkdir -p ~/.config/opencode/skills && cp -R "<path to your wjgoarxiv-skills clone>/variants/litopencode/<skill>" ~/.config/opencode/skills/<skill>
printf '{"id":"%s","source":"%s","variant":"litopencode","installed_at":"%s"}\n' <skill> "<path to your wjgoarxiv-skills clone>/variants/litopencode/<skill>" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > ~/.config/opencode/skills/<skill>/.litfamily-extension.json
```
