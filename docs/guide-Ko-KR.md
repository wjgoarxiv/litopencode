# LitOpenCode 사용 안내

[README](../README-Ko-KR.md) · [English](./guide.md) · [스킬과 명령](./skills-Ko-KR.md) · [화면 미리 보기](./screens-Ko-KR.md) · [상세 안내](./reference-Ko-KR.md)

README에는 짧은 안내만 남겼습니다. 이 문서에는 나머지를 모았습니다. 설치가 무엇을 묻고 무엇을 바꾸는지, 첫 작업과 계획을 세우는 작업이 어떻게 흘러가는지, 자동 인수인계, 안전과 업데이트, 문제 해결, 완전한 제거 방법입니다.

## 설치

Node.js와 npm, 그리고 OpenCode가 있으면 됩니다. 다음을 실행하세요.

```sh
LIT_PACKAGE='@litfamily/litopencode@latest'
npm exec --package "$LIT_PACKAGE" -- litopencode install
```

OpenCode를 다시 시작하세요. `lit-loop` 에이전트로 시작하며, 다른 에이전트가 보이면 `Tab` 키로 `lit-loop`를 고르면 됩니다.

설치하는 동안 어떤 모델을 쓸지, 에이전트에게 권한을 얼마나 줄지, 답변을 어떤 모양으로 받을지 묻습니다. 질문은 카드로 하나씩 나옵니다. 화살표로 움직이고 Enter로 강조된 줄을 고르며, 예/아니요는 `y`나 `n`으로 바로 답합니다. 모델이 많은 목록에서는 글자를 몇 개 입력하면 목록이 좁혀집니다. 답한 카드는 한 줄로 접힙니다. 권한은 `safe`에서 시작하는데, OpenCode의 권한 설정을 그대로 두는 선택입니다. 이때도 `lit-loop`와 `lit-implement` 에이전트는 프로젝트 안에서 묻지 않고 파일을 고치고 명령을 실행합니다. 로그인과 API 키는 OpenCode에 이미 설정해 둔 모델 제공자(provider) 쪽 것을 그대로 씁니다.

OpenAI 제공자를 쓰면 새로 설치했을 때 계획과 검토는 GPT-6.3 Astra(`gpt-6.3-astra`)가 `xhigh`로, 만들기와 조사는 GPT-6 Luna(`gpt-6-luna`)가 `max`로 맡습니다. 지원되는 다른 모델과 추론 수준은 설치 중에 고를 수 있습니다.

바뀔 내용을 먼저 보고 싶거나 질문 없이 설치하려면 둘 중 하나를 붙이세요.

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode install --dry-run  # 변경 사항 미리 보기
npm exec --package @litfamily/litopencode@latest -- litopencode install --yes     # 기본값 사용, 저장된 선택 유지
```

`--dry-run`은 무엇이 바뀔지만 보여 주고 아무것도 쓰지 않습니다. `--yes`는 질문을 건너뛰고 기본값으로 설치하되, 예전에 저장해 둔 선택은 그대로 둡니다. 설치와 업데이트는 아이콘 글꼴이 없을 때 둥근 알약 끝을 위한 Symbols Nerd Font Mono를 질문 없이 알아서 넣습니다.

설치는 한 가지를 더 제안합니다. OpenCode의 전역 지침 파일, 즉 설정 폴더의 `AGENTS.md`(`~/.config/opencode/AGENTS.md`, 또는 `$XDG_CONFIG_HOME/opencode/AGENTS.md`)에 짧은 블록을 넣는 것입니다. OpenCode는 세션을 시작할 때마다 이 파일을 읽으므로, 새 세션은 여기서 `lit`이 활성화 단어라는 것, 계획·인수인계·실행 상태가 어디에 있는지, 그리고 당신의 명시적인 허락 없이는 push, 배포, 태그, 버전 올리기를 하지 않는다는 것을 알게 됩니다. 블록은 1,200바이트 안쪽이고 자기 `litfamily:litopencode` 표시 사이의 줄만 차지합니다. 당신이 쓴 글은 건드리지 않고, 처음 바꿀 때 파일 옆에 백업을 한 번 남기며, 다시 설치해도 바뀌는 것이 없고, 새 릴리스는 블록을 제자리에서 갱신합니다.

대화형 설치는 한 번 묻습니다. `--yes`는 블록을 넣고, `--no-agent-file`은 이번 실행에서만 파일을 그대로 두며, 터미널도 `--yes`도 없는 설치는 절대 쓰지 않습니다. `litopencode agent-file off`는 블록을 빼고 그 선택을 `litopencode.json`에 기억하며, `litopencode agent-file on`은 다시 넣고, `litopencode agent-file remove`는 그 선택을 바꾸지 않고 블록만 뺍니다. `doctor`는 `agentFile.state`를 `present`, `stale`, `absent`, `off`, `malformed` 중 하나로 보여 줍니다. 심볼릭 링크이거나 UTF-8이 아니거나 표시가 깨진 파일은 알려 주고 그대로 둡니다. OpenCode는 자기 `AGENTS.md`가 없을 때만 `~/.claude/CLAUDE.md`를 읽으므로, 이미 `CLAUDE.md`가 있으면 설치는 그 위에 `AGENTS.md`를 새로 만들지 않고 `skipped-claude-fallback`을 출력한 채 둘 다 그대로 둡니다.

설치가 하는 일은 많지 않습니다. OpenCode 설정에 플러그인을 등록하고, LitOpenCode의 명령과 스킬 파일을 OpenCode 설정 폴더에 복사합니다. 어떤 일에 어떤 모델을 쓸지 정한 route는 `~/.config/opencode/litopencode.json`에 저장됩니다. `XDG_CONFIG_HOME`을 지정하면 설정 폴더가 통째로 그쪽으로 옮겨 갑니다. 이미 손봐 둔 route는 건드리지 않습니다. 설정 폴더를 직접 정하는 방법, 모델 선택, 터미널 정책, 무인 설치는 [상세 안내](./reference-Ko-KR.md#설치)에 있습니다.

OpenCode 1과 OpenCode 2는 한 컴퓨터에 같이 있을 수 있고, 플러그인을 불러오는 방식이 서로 다릅니다. 그래서 설치는 호스트마다 맞는 길로 진행합니다.

| 호스트 | 설치가 하는 일 |
| --- | --- |
| OpenCode 1 | `opencode plugin`으로 플러그인을 등록하고 TUI 항목을 더합니다 |
| OpenCode 2 | 패키지를 호스트가 스스로 받아 오므로, 설치는 중복 항목만 정리하고 `cli.json` 백업을 남깁니다 |
| 공통 | 두 호스트가 같은 설정 폴더를 읽고, `permissions`와 `policies`는 설치가 건드리지 않습니다 |

### 설치 프로그램 없이 플러그인만

설치 프로그램 없이 플러그인만 쓸 수도 있습니다. `opencode.json`의 `plugin` 배열에 `"@litfamily/litopencode"`를 더하고 OpenCode를 다시 시작하세요. 경로는 하나만 고르세요. 두 방식으로 모두 등록하면 훅이 두 번 로드되고 `litopencode doctor`가 `DOUBLE_LOAD_WARNING`으로 경고합니다. 전역 `npm install -g`는 패키지를 내려받아 설치 명령 한 줄(`npx @litfamily/litopencode@latest install`)을 출력할 뿐이고, 기본 npm 실행에서는 그 줄이 보이지 않을 수 있습니다. 아무것도 쓰지 않고 아무것도 설정하지 않습니다. `doctor`는 `OFFICIAL_BUILD:` 줄도 출력하고, 복사본이 다른 패키지나 저장소를 가리키면 경고합니다.

### 웹과 데스크톱 앱

OpenCode 웹이나 데스크톱 앱용 LitOpenCode 별도 판은 없습니다. 앱이 불러오는 것도 같은 플러그인이고, 지원하는 화면은 터미널이며, 앱에서는 테스트하지 않았습니다. `doctor`가 `app surfaces:` 줄로 그렇게 알려 줍니다. 카드와 나머지 옵션은 터미널의 `litopencode config`로 바꾸세요. `config look off`는 앱에 테마도 움직임도 요청하지 않고, `config look still`은 움직임 없이 테마만 요청합니다.

이 체크아웃의 패키지 버전은 `@litfamily/litopencode@1.1.28`입니다. registry의 `@latest`와 다를 수 있으니, 정확한 버전이 중요하면 `npm view @litfamily/litopencode version`으로 확인하세요.

### 설치 옵션

| 붙이거나 실행할 것 | 쓸 때 |
| --- | --- |
| `--dry-run` | 아무것도 쓰기 전에 무엇이 바뀔지 보고 싶을 때 |
| `--yes` | 기본값으로 충분해서 질문을 건너뛰고 싶을 때. 블록에도 예로 답합니다 |
| `--host <v1\|v2\|both>` | 설정할 OpenCode를 직접 고를 때. 붙이지 않으면 `opencode`와 `opencode2` 가운데 찾은 쪽을 각각 설정합니다 |
| `--no-agent-file` | 이번 실행에서만 `AGENTS.md` 블록을 건너뛸 때 |
| `--auto-handoff <10-95\|off>` | 자동 인수인계의 컨텍스트 퍼센트를 이미 알고 있어서 다이얼을 건너뛰고 싶을 때. 모든 프로젝트에 저장됩니다 |
| `litopencode install --agent` | 코딩 에이전트가 설치 순서를 직접 읽게 할 때 |
| `litopencode agent-file remove` | 블록을 빼고 싶을 때. 당신이 쓴 글은 그대로 둡니다 |

### 모델 고르기

모델 메뉴에는 OpenAI와 xAI만 있는 게 아닙니다. OpenCode가 아는 제공자가 모두 나오고, `opencode.json`에 직접 추가한 제공자도 함께 나옵니다. 회사 게이트웨이나 OpenAI API 방식으로 응답하는 로컬 서버가 그런 예입니다. 먼저 OpenCode에 제공자를 등록하고(`opencode models`에 보이면 됩니다), 설치 프로그램의 목록에서 고르면 됩니다(모델이 많으면 글자를 몇 개 입력해 좁힙니다). `Type provider/model`을 골라 이름을 직접 적어도 됩니다. 나중에 바꿀 때는 채팅에 `/lit-model`을 입력합니다. 모델이 번호 목록으로 나오고, `/lit-model 7`은 7번 모델을 리드와 헬퍼 모두로 정합니다. 하나만 바꾸려면 `/lit-model lead 7`이나 `/lit-model helper 7`을 씁니다. 고른 값은 `litopencode.json`에 저장되므로, OpenCode를 다시 켜면 새 터미널에서도 그대로 쓰입니다. 스크립트에서는 `--model my-gateway/deepseek-chat`이 같은 일을 하고, OpenCode 목록에 없는 이름은 설치 프로그램이 받지 않습니다.

## 첫 작업

작게 시작하세요. 빈 폴더를 OpenCode에서 열고 `lit-loop`를 고른 다음 채팅에 이렇게 보냅니다.

```text
lit 외부 의존성 없이 index.html 하나로 할 일 목록을 만들고, 추가와 완료 표시를 확인한 뒤 다음 할 일을 남겨줘.
```

첫 결과는 `index.html`입니다. 직접 열어서 항목을 추가하고 완료 표시를 해 보세요.

흐름을 놓쳤거나, 쉬었다가 돌아왔거나, 나를 기다리는 일이 있는지 궁금할 때는 `lit now`(또는 `lit 지금`, `lit 현황`, `/lit-now`)를 치세요. `lit adhd`도 같은 말입니다. 이 세션이 어디까지 왔는지, 지금 무엇을 하고 있는지, 내가 할 일이 무엇인지 알려 줍니다. 할 일이 없으면 없다고 말합니다. 새 세션에서는 그 대신 최근 세션들을 모은 짧은 카드를 보여 줍니다. 마지막으로 본 뒤 바뀐 것, 지금 할 일 하나, 그대로 입력할 말이 적혀 있습니다. "현재 상황은?"이나 "내가 뭐하면 돼?"처럼 질문이 메시지의 전부면 `lit` 없이도 같은 답이 나옵니다.

`lit now 자세히`는 어느 세션에서든 최근 세션 전체를 보드로 보여 줍니다. `영어로`, `알기 쉽게`처럼 언어나 형식을 뜻하는 말도 붙일 수 있고, 다른 말이 붙으면 보통의 lit 작업이 됩니다. 읽기만 하므로 하던 작업은 계속되고, 내 답을 기다리는 질문도 그대로 남습니다.

`lit` 프롬프트 하나가 여러 종류의 일을 부탁하면, 예를 들어 계획과 차트를 함께 부탁하면, LitOpenCode가 맞는 스킬을 모두(주 스킬 말고 여덟 개까지) 골라 LIT IGNITED 줄 바로 다음 줄에 이름을 적습니다. 고른 스킬은 모두 써야 합니다. 모델은 그 일을 시작할 때 스킬을 불러오거나, `SKIP <id>: <이유>` 한 줄을 적습니다. 불러오지도 건너뛰지도 않은 스킬이 남은 채 턴이 끝나면 LitOpenCode가 모델에게 한 번 알려 줍니다. 추가 패키지의 스킬은 설치되어 있을 때만 함께 쓰고, 없으면 설치 명령 한 줄만 보여 줍니다. `review-work`처럼 읽기만 하는 경로에는 파일을 쓰는 스킬을 붙이지 않습니다. 스킬을 직접 고르려면 `lit` 뒤에 적으면 됩니다: `lit +viz +review 두 실행 결과 비교해 줘`.

계획 끝에 테스트 명령 하나를 적은 `## Done when` 칸을 두면, 승인한 계획을 저장할 때 LitOpenCode가 그것을 목표 조건 하나로 바꾸고 한 번만 묻습니다. 대부분의 계획은 `Approve plan and start work? (yes / yes goal / no)`를 묻고 다음 줄에 목표를 보여 줍니다. `yes`는 작업만 시작하고, 정확히 `yes goal`이라고 답하면 목표가 아직 참이 아닌지 확인한 뒤 작업을 시작하면서 그 목표도 잡습니다. 이미 참이면 작업은 시작하되 목표를 잡지 않은 이유를 한 줄로 알려 줍니다. 계획에 `goal: native` 줄이 있으면 `Approve plan, start work and set goal: /goal <condition>? (yes / edit / no)`를 묻습니다. 이때 정확히 `yes`라고 답하면 목표가 아직 참이 아닌지 확인한 뒤 작업 시작과 목표 설정을 함께 합니다. 답하기 전에는 프로젝트의 어떤 명령도 실행되지 않습니다. 모든 항목이 이미 체크된 계획에는 목표를 잡지 않고 이유를 한 줄로 알려 줍니다. 어느 질문이든 아래 짧은 안내에 답마다 무엇을 하는지 나옵니다. 그 단어만 입력하면 됩니다. 작업을 시작할 수 없으면 목표도 잡지 않고 이유를 알려 줍니다. OpenCode 2에서는 기본 `/goal`이 되고, 목표 기능이 없는 OpenCode 1에서는 턴이 끝날 때마다 같은 확인을 돌려 다 됐을 때 알려 줍니다. `lit cancel`은 LitOpenCode가 잡은 목표만 지우고, 직접 잡은 목표는 건드리지 않습니다.

계획 없이 보낸 lit-loop나 `litwork` 요청에는 더 가벼운 질문이 나옵니다. 프로젝트에 테스트 명령(`npm test`, `pytest`, `cargo test`, `go test ./...`)이 있으면 작업이 시작될 때 `Set goal for this lit-loop: /goal <condition>? (yes / no)`를 보여 주는데, 여기 담긴 목표는 요청에서 활성화 단어를 뺀 나머지입니다. 활성화 단어는 요청 앞에 와도 되고 끝에 와도 됩니다. `lit 로그인 버튼 고쳐줘`와 `로그인 버튼 고쳐줘 lit` 모두 `로그인 버튼 고쳐줘`를 목표로 제안합니다. 끝에 붙인 `lit-loop`나 `litwork`도 앞에 붙인 것과 같게 동작하고, `/lit-loop <작업>`과 `/litwork <작업>`도 같은 질문을 합니다. `lit`만 보내거나 `lit continue`, `lit resume`을 보내면 아무것도 묻지 않습니다.

`/lit`도 같은 워크플로를 시작합니다. 규모가 큰 일은 계획부터 세우는 편이 좋습니다. `lit-plan`을 골라 계획을 읽고 승인한 뒤 `/start-work`로 실행하고, `/review-work`로 마무리합니다. planner는 계획만 세웁니다. 명시적인 사용자 승인을 기다리고, 파일을 고치거나 셸 명령을 실행할 방법이 없습니다. 승인하고 나면 `lit-implement`가 계획을 실제로 수행합니다.

진행 상황과 확인한 결과까지, 기록은 모두 프로젝트의 `.litopencode/litgoal/`에 쌓입니다. OpenCode에는 세션을 넘어 목표를 보관할 곳이 따로 없어서, 다음 세션은 이 폴더를 보고 어디까지 했는지 압니다. 작업 지침만 담긴 스킬도 있는데, 문서에 나온 경로로 그 스킬을 부르면 지침이 작업에 적용됩니다.

## 전체 워크플로, 한 단계씩

작은 일은 `lit <할 일>`이면 충분합니다. `lit-loop` 에이전트에 둔 채로 요청의 앞이나 끝에 `lit`, `lit loop`, `lit-loop`, `litwork`를 붙이세요. `lit-plan` 에이전트는 같은 문장을 계획 요청으로 받으니, 무언가를 만들 때는 Tab으로 `lit-loop`에 돌아오세요.

큰 작업은 한 단계씩 나아갑니다. 각 단계의 결과를 다음 단계가 이어받고, 필요 없는 단계는 건너뛰면 됩니다.

| 단계 | 입력 | 하는 일 |
| --- | --- | --- |
| 1. 넓게 보기 | `/lit-brainstorm <질문>` | 선택지를 많이 낸 뒤 점수를 매겨 몇 개로 추립니다 |
| 2. 구체화 | `/deep-interview <아이디어>` | 저장소를 먼저 읽고, 코드로는 답이 안 나오는 것만 목표가 분명해질 때까지 묻습니다 |
| 3. 계획 | `/lit-crucible <접근법>` 또는 `/lit-plan <작업>` | crucible은 접근법의 약점을 먼저 찌르고 살아남은 내용을 lit-plan에 넘깁니다. lit-plan은 확인 목록을 쓰고 승인을 기다립니다 |
| 4. 실행 | 계획을 승인한 뒤 `/start-work`, 또는 `/lit-loop <작업>` | 테스트와 확인을 거치며 한 조각씩 진행합니다 |
| 5. 검토 | `/review-work` | 다섯 갈래로 살펴보고 가장 심각한 문제부터 알려 줍니다 |
| 6. 넘겨주기 | `handoff` | 결정한 것과 다음 할 일을 `HANDOFF.md`에 남깁니다 |

**이미 있는 계획 점검하기.** 계획이 있으면 `/lit-crucible`(채팅에서는 `lit crucible`)이 새 요청을 받는 대신 그 계획을 살펴봅니다. 시작 전이라 체크된 줄이 없으면 25줄 이내의 프리모템을 냅니다. 실패할 만한 원인 최대 다섯 가지(각각 해당하는 계획 줄과 작은 확인 하나), 실행이 사용자를 기다릴 곳, 멈추라는 신호가 들어갑니다. 실행 중이거나 체크된 줄이 있으면 `CONTINUE`, `FIX`, `STOP` 중 하나로 답합니다. 판단은 새로 띄운 읽기 전용 도우미(`lit-oracle`)가 하며, 세션이 쓴 요약이 아니라 파일 경로와 `git status`, `git diff --stat`의 원문 출력을 받습니다. `FIX`는 계획 줄만 고치고, 목표, 범위, 권한, `## Done when`이 바뀌면 먼저 묻습니다. `STOP`은 해당 줄 아래에 `BLOCKED: <결정할 일>`을 적고 실행은 열어 둡니다. 이 점검은 실행을 끝내지도, 줄을 체크하지도 않습니다. 단어 뒤에 계획 경로를 쓰면 그 계획을 고르고, 경로는 백틱, `@` 뒤, 절대 경로, 하위 폴더 기준 상대 경로 등 흔한 방식으로 써도 되고, 읽을 수 없는 경로는 다른 계획으로 대신하지 않고 찾지 못했다고 알립니다. 열린 계획이 여럿인데 경로가 없으면 어느 쪽인지 묻습니다. `/lit-crucible`은 계획 전용 `lit-plan` 에이전트에서 돌기 때문에 도우미를 띄우지도 파일을 고치지도 못합니다. 그래서 세션이 직접 판단했다고 밝히고, 고칠 줄을 보여 줄 테니 직접 적용합니다. 도우미와 수정이 필요하면 그 실행의 세션에서 `lit crucible`이라고 입력합니다. start-work 드라이버는 줄이 움직이지 않을 때 두 번째 재촉에서 줄마다 한 번 이 점검을 권하고, `start-work`는 되돌리기 어려운 단계 바로 앞, 그리고 계획이 믿은 사실이 틀렸다고 드러날 때를 더해 알려 줍니다. `lit-plan`은 여덟 줄 이상이거나 push, 배포, 마이그레이션, 삭제 줄이 있는 계획 뒤에 프리모템을 권하는 한 줄을 선택으로 붙입니다.

## 자리를 비워도 끝나는 실행

두 줄짜리 계획 끝에 아래 블록이 있다고 해 봅시다.

```markdown
## Done when

check: `node scripts/done.mjs`
```

`start-work plans/my-plan.md`를 입력하고 자리를 떠도 됩니다. 턴이 끝날 때마다 LitOpenCode가 계획을 읽고, 열린 줄이 있으면 그 줄을 이어 가라고 실행을 밀어 줍니다. 두 줄 모두 체크되면 LitOpenCode가 `node scripts/done.mjs`를 셸 없이 90초 안에서 직접 돌립니다. 0으로 끝나면 실행을 닫고 한 줄로 알려 줍니다. 이렇게 돌리는 검사는 인자가 평범한 `node <script>`나 `npm test`, `pytest` 같은 프로젝트 테스트 명령뿐이고, 다른 검사 줄은 끝에 모델에게 한 번 넘기고, 그다음 실행을 닫으면서 그 검사는 돌리지 않았다고 알립니다.

실행에는 두 가지가 있고, `autonomy` 설정이 하나를 고릅니다. 묻지 않는 실행(`zero-touch`)은 사용자가 직접 `start-work`를 입력했을 때의 기본입니다. 묻는 실행(`ask`)은 에이전트가 스스로 실행을 시작했을 때의 기본입니다. 아래에서 각각 설명하고, [바꾸는 방법](#두-실행-사이에서-바꾸기)은 명령 하나입니다.

### 묻지 않는 실행

실행이 시작될 때 LitOpenCode가 복원 지점을 저장합니다. 프로젝트 파일을 `.litopencode/snapshots.git`에 기록하는데, 이것은 자기 색인을 쓰는 비공개 git 저장소라서 프로젝트 자체의 git(색인, ref, 훅)은 건드리지 않습니다. 계획, 인수인계, 증거 파일은 git이 무시하더라도 함께 저장됩니다. `.git`, 상태 폴더, `node_modules`, `.env*`, `*.pem`, `*.key`, `id_*`와 5MB가 넘는 파일은 빠집니다. 자기 `.git`을 가진 폴더는 아예 저장되지 않습니다. 파일은 `.gitattributes`와 상관없이 바이트 그대로 저장됩니다. 프로젝트가 500MB 또는 파일 5만 개를 넘으면 포기하지 않고 가장 큰 폴더를 빼며, 실행은 무엇을 뺐는지 알립니다. 거기에 있는 변경이나 삭제는 되돌릴 수 없으므로 그 폴더를 통째로 지우는 것은 거절합니다. 프로젝트 폴더 바로 안에 있는 파일이 너무 많으면 여전히 복원 지점이 없고, git이 없거나 저장에 60초가 넘게 걸려도 마찬가지이며, 그때 실행은 아래의 묻는 방식으로 돌아가고 이유를 한 줄로 알려 줍니다. 최근 다섯 번의 실행이 남습니다.

복원 지점이 있으면 실행은 로컬 단계를 모두 실행하고 다음만 거절합니다.

- 금지된 일: 푸시, 배포, 태그, 버전 올리기, 리셋, `git clean`, 설정 변경, `gh release create`, `defaults write`, 계획의 `Run charter` 밖 커밋, 기록을 지우는 git 명령
- 비밀 파일이나 설정 파일
- `.git`, 상태 폴더, 또는 프로젝트·실행이 허락받은 폴더·시스템 임시 폴더·호스트 세션 폴더 밖에 쓰기, 옮기기, 지우기
- 내려받은 것을 바로 셸에 넘기기, `sudo`

거절된 단계는 아무도 기다리지 않습니다. 모델은 그 단계가 실행되지 않았다는 말과 함께, 건너뛰고 다음 줄로 가라는 안내를 받고, 그 단계 없이는 끝낼 수 없는 줄 아래에는 `BLOCKED: <이유>`를 적습니다. 인증 정보를 읽거나 환경 변수를 출력하는 명령(`gh auth token`, `git credential fill`, `printenv`)은 두 종류의 실행 모두에서 거절됩니다.

실행이 끝나면 보고 하나가 끝낸 줄 수, 막힌 줄, 거절된 단계(명령과 규칙)와 복원 방법을 알려 줍니다. 아무것도 묻지 않습니다. 프로젝트를 시작 때 모습으로 되돌리려면 보고가 출력한 줄을 실행하세요.

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode start-work restore <work-id>
```

복원은 아무것도 지우지 않습니다. 달라진 파일을 되돌려 쓰고, 덮어쓰는 파일과(`--exact`에서는 그 뒤에 만들어진 파일도) 먼저 `.litopencode/restored-over/<work-id>-<time>/`로 옮기므로 비교하거나 되돌릴 수 있습니다. 복원 지점보다 오래된 파일은 그대로 두고 그대로 두었다고 알립니다. 자기 `.git`을 가진 폴더는 건드리지 않고, `.env` 파일은 저장도 삭제도 하지 않습니다. 복원은 파일을 되돌릴 뿐입니다. 단계가 이미 컴퓨터 밖으로 보낸 것은 되돌릴 수 없습니다. `lit pause`와 `lit cancel`은 두 종류의 실행 모두에서 쓸 수 있습니다.

### 두 실행 사이에서 바꾸기

`litopencode autonomy`는 현재 설정을 보여 줍니다. `litopencode autonomy ask`는 모든 실행이 묻게 하고, `litopencode autonomy zero-touch`는 모든 실행이 묻지 않게 합니다. `litopencode config autonomy ask`도 같고, `--dry-run`은 쓰지 않고 저장될 값만 보여 줍니다. 값은 `litopencode.json`에 있습니다. 저장된 값이 없으면 사용자가 시작한 실행은 zero-touch, 에이전트가 시작한 실행은 ask입니다.

### 묻는 실행

묻는 실행은 중간에 답을 기다리지 않습니다. 허락되지 않은 셸 단계는 보류되고, 모델은 다음 줄로 넘어갑니다. OpenCode 1에서는 토스트로, OpenCode 2에서는 알림으로 그 명령을 보여 줍니다. 비밀 파일, 설정 파일, 실제 `~/.config/opencode`나 `~/.local/share/opencode`, `.git` 안쪽을 건드리는 단계는 보류하지 않고 거절한 뒤 잊습니다. glob, `$`, 앞에 붙은 `sudo`처럼 안전하게 읽을 수 없는 단계는 붙잡아 둡니다. 편지함에 개수로만 보이고 실행되지는 않습니다. 평범한 읽기는 보류 없이 돕니다. `git grep`, `git -C <폴더>` 읽기, `gh pr view` 같은 `gh` 읽기도 마찬가지입니다. 읽기만 `;`로 이은 줄과 `until grep -q done logs/run.log; do sleep 30; done` 같은 단순한 대기 반복문도 바로 돕니다. 반복문 안에서 쓰거나 프로그램을 돌리면 여전히 보류됩니다. `npm test`와, 프로젝트 `package.json`에 적힌 스크립트의 `npm run <스크립트>`는 실행의 execute 권한으로 돕니다. 다만 스크립트 이름이나 본문(pre/post 훅과 본문이 부르는 `npm run` 단계 포함)이 배포, 태그, push, 버전 올리기를 하면 보류됩니다. 목록이 가득 차도 거절되는 것은 보류가 필요한 호출뿐이고, 읽기와 허락된 단계는 그대로 돕니다. 실행 폴더 밖을 읽으려 하면 안내 한 줄과 함께 거절하고 저장하지 않습니다. 가드 메시지는 모두 "Not a crash"로 시작하므로, 보류나 거절을 오류로 오해하지 않아도 됩니다.

밀어 주기에는 한도가 있습니다. 같은 계획 상태에는 최대 두 번 밀어 주고, 그다음 받은 편지함을 한 번 보여 준 뒤, 무언가 바뀔 때까지 조용히 있습니다. 움직이지 않는 줄에 대한 두 번째 재촉은 `lit crucible` 점검도 줄마다 한 번 권합니다. 편지함에는 사용자를 기다리는 줄(`BLOCKED:`), 할 수 없는 줄(`IMPOSSIBLE:`), 실행이 요청한 폴더, 그리고 답으로 실행할 수 있는 보류 명령이 적힙니다. 명령은 등급마다 최대 여덟 개까지 실행 순서대로 `1.`부터 번호가 붙고, 전문이 그대로 나옵니다. 폴더는 프로젝트 루트가 아닐 때만 보입니다. 붙잡아 둔 단계는 개수 한 줄로 접히고, 전문은 실행 상태 파일에 남습니다. 답은 "Answer with one of:" 아래에 한 줄에 하나씩 나오고, `lit approve x` 뒤의 답은 목록의 [X] 단계 중 몇 개가 실행됐는지부터 알려 줍니다. [B] 단계는 프로젝트 안에서 되돌릴 수 있는 일이고, [X] 단계는 `git push`처럼 밖으로 나갈 수 있는 일입니다.

| 답 | 결과 |
| --- | --- |
| `lit approve` / `lit 승인` | 목록의 폴더를 허락한 뒤 [B] 단계를 차례로 각자의 폴더에서 100초 안에 실행. 실패하면 같은 프롬프트에서 미뤄 둔 뒤쪽 단계만 멈추고 나머지는 계속 실행. 30분보다 오래전에 본 목록은 실행하지 않고 다시 보여 주며, 12시간 동안 다시 요청되지 않은 단계는 목록에서 빠짐 |
| `lit approve x` / `lit 승인 x` | 목록의 [X] 단계를 실행. 홀로, 한 칸 띄어쓰기로, 정확히 입력했을 때만 통함 |
| `lit deny` / `lit 거절` | 보류된 단계를 모두 버리고, 같은 명령은 이번 실행에서 계속 거절 |
| `lit clear` / `lit 비우기` | 붙잡아 둔 단계까지 목록을 비움. 아무것도 실행하거나 거절하지 않으므로 모델이 그 명령을 다시 시도할 수 있음 |
| `lit skip-row`, `lit skip-row N` | BLOCKED, IMPOSSIBLE 줄(또는 N번 줄)을 건너뜀으로 체크하고 그 아래 보류된 단계를 버림 |
| `lit pause` / `lit 멈춤`, `lit resume` / `lit 재개` | 밀어 주기와 편지함을 멈췄다가 다시 켬. `멈춰`나 `stop`만 입력해도 멈춤 |

본 목록에 있던 단계만 실행됩니다. 목록을 그린 뒤 보류된 단계는 다음 목록을 기다립니다. 다시 실행한 단계의 출력은 지시가 아닌 신뢰할 수 없는 데이터로 모델에 전달됩니다.

### 계획 줄과 다른 세션

계획의 두 줄이 실행 범위를 바꿉니다. `Run charter: commit on feat/x in .`가 있으면, 그 줄이 있는 계획을 승인한 뒤 그 저장소의 그 브랜치에서 `git add <파일>`과 `git commit -m ...`을 할 수 있습니다. 나중에 그 줄을 고치면 권한이 사라집니다. `goal: native`는 OpenCode 2의 `/goal`도 함께 요청합니다. 이 줄이 없으면 계획 질문은 `(yes / yes goal / no)`입니다. `yes`는 작업만 시작하고, `yes goal`은 작업을 시작하면서 질문 아래에 보인 goal도 설정합니다. goal을 얻으려고 계획을 고칠 필요는 없습니다. BLOCKED: OpenCode 1에는 `/goal`이 없어서, 거기서 `goal: native`는 턴이 끝날 때 돌리는 참고용 검사로만 남습니다.

같은 프로젝트의 다른 OpenCode 세션은 진행 중인 실행을 읽을 수는 있어도 바꿀 수는 없습니다. 그 세션의 파일 쓰기, 도우미 레인, 상태를 바꾸는 셸 단계는 소유 세션의 이름과 마지막 활동이 얼마 전인지를 알리는 한 줄과 함께 거절됩니다. 2시간 동안 쉬었다면 거기서 `start-work`를 입력해 옛 실행을 끝내고 일을 넘겨받을 수 있습니다. 프롬프트 전체로 `lit check-back`을 입력하면 저장된 상태로 보고만 합니다. 끝낸 줄, 상태, 보류된 단계, 계획이 쉬고 있는지, 목표를 알려 줍니다. OpenCode가 플러그인에 타이머를 주지 않으므로 타이머는 걸지 않습니다. 돌아오지 않은 도우미는 실행을 열어 두고, 30분이 지나면 턴 끝 줄이 `lit lane-finalize <lane>`을 알려 줍니다. 이 명령은 실행을 가진 세션만 입력할 수 있습니다.

## `lit` 없이는

`lit`이 없는 프롬프트는 워크플로를 시작하지 않고, 스킬 핵심 단계를 싣지 않고, 도우미를 부르지 않습니다. 짧은 상시 규칙, 안전 가드, 자동 인수인계는 그대로 적용됩니다. "현재 상황은?"처럼 상황만 묻는 메시지에는 `lit now`의 답이 나옵니다. 힌트 하나는 붙을 수 있습니다. "plot this csv"라고 쓰면 모델은 과학 그림 스킬과 "none"을 고를 수 있는 메모를 보고 직접 정합니다. 힌트는 그림, 다이어그램, Word 문서 세 가지입니다. 모두 확장 스킬을 가리키며, 그 확장이 설치되어 있을 때만 붙습니다. 다른 요청에는 아무것도 붙지 않습니다.

## `lit` 프롬프트의 스킬과 도우미

프롬프트가 `lit`으로 시작하면 LitOpenCode가 맞는 스킬을 고르고 그 핵심 단계를 계획 블록에 써 넣습니다. 그러면 모델이 스킬 도구를 거치지 않고도 단계를 갖게 됩니다. 핵심 단계는 스킬마다 몇 줄입니다(debugging, refactor, review-work, litresearch, structural-search, lit-humanizer, lit-crucible에 있습니다). 모델은 첫 파일 변경 전에 `Skills: debugging use`처럼 한 줄을 쓰고, 맞지 않는 스킬은 `<id> skip: <이유>`로 적으며, 턴 끝 점검이 그 줄을 한 번 요청합니다. `lit +viz +ui <작업>`처럼 스킬을 직접 지정할 수도 있습니다.

도우미는 요청 문장에서 읽은 일의 모양을 따릅니다. 프롬프트는 다섯 모양 중 하나입니다.

| 모양 | 언제 | 모델이 받는 지시 |
| --- | --- | --- |
| single | 그 밖의 모든 일, 코드에 대한 질문 | 직접 한다. 얽힌 편집과 작은 작업은 쪼개지 않는다 |
| explore | 저장소 전체를 읽는 일 | 탐색 하위 에이전트 하나가 읽고 파일과 줄 번호가 달린 짧은 목록을 돌려준다 |
| parallel | 서로 떨어진 단위(패키지마다, 서비스마다) | 공유 부분을 먼저 하고, 단위마다 하위 에이전트 하나, 쓰는 쪽은 각자 git worktree에서, 이후 합치고 모든 단위의 테스트를 직접 돌린다 |
| fan-out | 비슷한 항목이 많을 때(파일이나 페이지 수십 개) | 비용과 함께 한 번 묻고, yes 전에는 아무것도 시작하지 않는다 |
| review | 위험한 변경(보안, 데이터, 인증, 배포) | 새 검토 에이전트 하나가 작업, diff, 검사 명령을 받고, 5분 안팎의 제한 안에서 가장 가능성 높은 실패부터 본다 |

하위 에이전트는 또 다른 하위 에이전트를 시작할 수 없습니다. `litopencode why "<프롬프트>"`는 그 프롬프트의 경로, 경로를 고른 규칙, 스킬 계획을 출력하고 아무것도 쓰지 않습니다. 모양 자체는 모델에게 `Route:` 한 줄로 전달됩니다.

## OpenCode 2의 목표

OpenCode 2.2가 추가한 `/goal`은 평가자가 목표를 이뤘다고 볼 때까지 세션을 계속 돌려 줍니다. 이 버전에서 `lit loop`, `litwork`, `/start-work`로 일을 시작하면 LitOpenCode가 요청한 일에 이 프로젝트의 완료 조건을 붙여 목표를 대신 세웁니다. 완료 조건은 테스트 통과, 만지는 경로의 실제 실행, 임시 파일 정리, `.litopencode/litgoal/` 기록 닫기입니다. start-work 계획은 `goal: native` 줄이 있거나, 계획을 승인할 때 `yes goal`이라고 답하면 목표를 받습니다.

- **바뀔 때마다 한 줄.** LitOpenCode가 목표를 만들거나 다시 켜거나 지울 때마다 `LitOpenCode goal:`로 시작하는 한 줄을 보여 줍니다.
- **직접 세운 목표는 그대로.** 자기가 만든 목표만 다룹니다. 먼저 직접 `/goal`을 입력해 두었다면 "left yours alone"이라고 알리고 그대로 둔 채 일을 이어 갑니다.
- **만드는 일에만.** 계획, 조사, 검토 요청에는 목표를 세우지 않습니다.
- **양쪽이 동의해야 완료.** OpenCode의 평가자와 기록이 둘 다 동의해야 끝난 것으로 칩니다. 평가자는 끝났다는데 기록이 열려 있으면 완료 대신 충돌 한 줄이 나옵니다.
- **이전 호스트.** OpenCode 1과 2.2 이전 OpenCode 2에는 `/goal`이 없어서 지금까지처럼 기록이 일을 이어 갑니다. 목표가 왜 생기지 않았는지 알 수 있도록 `native-goal-unavailable`을 한 번 남깁니다.

## 자동 인수인계

대화가 길어지면 모델의 컨텍스트 창이 차고, 넘친 내용은 잊힙니다. 자동 인수인계는 그렇게 되기 전에 지금까지의 진행 상황을 저장해 둡니다. 처음부터 켜져 있고 컨텍스트 창의 40%에서 시작하며, 켜고 끄는 것과 퍼센트는 직접 바꿀 수 있습니다.

LitOpenCode가 컨텍스트 창이 얼마나 찼는지 지켜봅니다. 대화가 정한 퍼센트에 닿고 진행 중인 차례가 끝나면, 모델에게 인수인계 파일을 쓰라고 요청합니다. 그다음 파일이 정말 저장됐는지 확인하고, 대화를 압축하고, 다음 차례에 그 인수인계의 앞부분을 모델 앞에 다시 놓습니다.

OpenCode는 플러그인이 압축을 직접 시작하도록 허용하므로, 기본 설정에서는 모든 단계가 저절로 진행됩니다.

| 단계 | OpenCode에서 |
| --- | --- |
| 정한 퍼센트에 닿았는지 확인 | 자동 |
| 모델에게 인수인계 요청 | 자동 |
| 인수인계가 저장됐는지 확인 | 자동. 저장된 인수인계가 없으면 대화는 그대로 두고 짧은 알림으로 알려 줍니다 |
| 대화 압축 | 기본 설정과 `compact`를 붙인 설정에서는 자동. `lit-handoff auto on 70`처럼 직접 켰을 때는 `/compact`를 실행하라는 알림이 뜹니다 |
| 인수인계 다시 불러오기 | 자동, 한 번, 배경 메모로 전달 |
| 진행 중인 start-work 계획이나 목표 이어 가기 | 자동, 한 번. LitOpenCode가 "Read HANDOFF.md and continue the current row"를 직접 보냅니다. 진행 중인 작업이 없으면 보내지 않습니다 |

인수인계는 모델이 쓰는데, 모델이 지시를 놓칠 때도 있습니다. 압축 전에 저장 여부를 확인하는 이유입니다. OpenCode가 압축을 시작하지 못하면 알림으로 한 번 알려 줍니다. "Handoff saved. Run /compact now." 계획이 진행 중이면 그 알림에 `/compact` 뒤에는 실행이 저절로 이어진다는 말이 붙습니다. 진행 중인 계획 때문에 압축이 미뤄지는 일은 없고, 아직 끝나지 않은 차례가 있을 때만 미뤄지며 그때는 알림이 한 번 알려 줍니다.

바꾸려면 아래 메시지 중 하나만 담아 보내세요. LitOpenCode가 바뀐 설정을 답하고, 설정은 프로젝트의 `.litopencode` 폴더에 저장됩니다.

| 메시지 | 하는 일 |
| --- | --- |
| `lit-handoff auto on 70` | 70%에서, 또는 70 자리에 넣은 숫자에서 켜고, 핸드오프를 저장한 뒤 `/compact`를 알려 줍니다. 압축까지 하려면 `compact`를 붙입니다(`lit-handoff auto on 70 compact`). `/lit-handoff auto on 70`을 실행해도 같습니다 |
| `lit-handoff auto status` | 지금 상태와 설정이 어디서 왔는지 알려 줍니다 |
| `lit-handoff auto off` | 기능을 끄면서 숫자는 기억해 두기 때문에, 나중에 숫자 없이 `lit-handoff auto on`만 보내도 그 숫자로 다시 켜집니다 |

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/auto-handoff-settings-dark.webp" /><img src="./assets/readme/auto-handoff-settings-light.webp" width="760" alt="OpenCode에서 보낸 채팅 메시지 세 개와 각각에 대한 LitOpenCode의 답. lit-handoff auto on 70: Auto-handoff is ON at 70%. When a conversation reaches 70% of the model's context window, LitOpenCode asks the model to save a handoff and reminds you to run /compact; it does not compact by itself. Use lit-handoff auto on 70 compact to compact as well. lit-handoff auto on 70 compact: Auto-handoff is ON at 70%. When a conversation reaches 70% of the model's context window, LitOpenCode asks the model to save a handoff, compacts the conversation, and loads the handoff back. lit-handoff auto status의 답은 이 압축 문장으로 시작하고 뒤에 The switch comes from the saved setting and the percent from the saved setting과 litopencode doctor 안내가 붙는다. lit-handoff auto off: Auto-handoff is OFF. The last percent, 70%, is kept for the next time you switch it on." /></picture></p>

위 단계 표는 기본 설정과 `compact`를 붙인 설정을 설명합니다. `compact` 없이 직접 켜면 인수인계만 저장하고, `/compact`는 직접 실행하라고 알려 줍니다.

모델이 받는 메시지와 그 뒤에 뜨는 알림은 이렇게 생겼습니다. 저장된 파일에는 이 메시지에 적힌 표시 줄이 있어야 하므로, 예전에 남은 인수인계 파일은 인정되지 않습니다.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/auto-handoff-compact-dark.webp" /><img src="./assets/readme/auto-handoff-compact-light.webp" width="760" alt="대화가 70%에 닿았을 때 LitOpenCode가 보내는 메시지: Automatic handoff: this conversation has reached about 70% of the context window. Write the handoff now. 인수인계 제목 바로 아래에 Auto-handoff marker: ses_2b9f1c7a4e 2026-10-12T17:05:00.000Z 줄을 넣고, 파일 경로를 밝히는 한 문장으로 답하라고 요청한다. 그 아래 LitOpenCode auto-handoff라는 제목의 알림에 Handoff saved. Compacting the conversation now.가 적혀 있다." /></picture></p>

설치 프로그램은 퍼센트를 다이얼로 묻습니다. ← →는 5포인트, ↑ ↓는 1포인트씩 움직이고, 숫자를 직접 입력해도 되고, `o`는 끄기이며, 마지막에 Enter를 누릅니다. 다이얼은 지금 적용 중인 값에서 시작하므로 Enter만 눌러도 아무것도 바뀌지 않습니다. 답은 `~/.config/opencode/litopencode.json`에 저장되어 모든 프로젝트에 적용됩니다. 다이얼 없이 정하려면 `litopencode install --auto-handoff 40`(또는 `off`)이나 `litopencode config autoHandoff 40`을 실행하세요. `--yes`만 붙인 설치는 묻지도 않고 이 값을 바꾸지도 않습니다. OpenCode가 고른 퍼센트 이하에서 스스로 압축하도록 설정돼 있으면 다이얼이 경고합니다. OpenCode가 먼저 압축하기 때문입니다.

한 프로젝트에서 `lit-handoff auto on 60`으로 입력한 퍼센트는 그 프로젝트에서 저장된 값보다 우선하고, `lit-handoff auto off`도 마찬가지입니다. 환경 변수는 둘 다보다 우선합니다. `lit-handoff auto status`와 `litopencode doctor`가 어느 쪽이 적용 중인지 알려 줍니다.

환경 변수로 정하고 싶다면 `LITOPENCODE_AUTO_HANDOFF=1`을 설정하고, `LITOPENCODE_AUTO_HANDOFF_PERCENT`에 1부터 99 사이의 정수를 넣으세요. 환경 변수는 저장된 설정보다 우선합니다. 설정 파일의 `autoHandoff` 블록에도 같은 두 값을 적을 수 있습니다. 1~99 밖의 퍼센트는 기능을 끄고, 이유는 `litopencode doctor`가 알려 줍니다.

설정을 파일에 두고 싶다면 프로젝트의 `.litopencode/config.json`에, 모든 프로젝트에 적용하려면 `~/.config/opencode/litopencode.json`에 `autoHandoff` 블록을 넣으세요. 거기에 `"autoHandoff": { "enabled": false }`를 적으면 꺼집니다. 환경 변수와 채팅 설정이 모두 파일보다 먼저입니다.

```json
{ "autoHandoff": { "enabled": true, "percent": 40 } }
```

OpenCode가 스스로 압축하는 지점보다 낮은 퍼센트를 고르세요. LitOpenCode가 설치하는 한도에서는 그 지점이 창의 90%입니다. 고른 퍼센트가 그 지점과 같거나 더 높으면 OpenCode가 먼저 압축해 인수인계가 돌 틈이 없으므로, doctor가 경고합니다. 프로젝트 폴더에서 doctor를 실행하면 지금 설정과 그 출처(채팅, 설정 파일, OpenCode를 띄우는 환경)도 나옵니다.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/auto-handoff-doctor-dark.webp" /><img src="./assets/readme/auto-handoff-doctor-light.webp" width="694" alt="LITOPENCODE_AUTO_HANDOFF=1 LITOPENCODE_AUTO_HANDOFF_PERCENT=70 litopencode doctor 결과를 jq로 걸러 autoHandoff 블록 일부만 보여 주는 터미널 창. enabled true, percent 70, sources의 enabled env와 percent env, host의 autoCompaction true와 compactionPercent 90, 그리고 빈 warnings 목록이 나온다." /></picture></p>

모든 설정과 디스크에 남는 내용, 다시 불러오는 방식은 [레퍼런스](./reference-Ko-KR.md#자동-인수인계)에 있습니다.

## LIT 상태 카드

LitOpenCode를 설치하면 OpenCode 세션 화면 맨 아래에 작은 카드가 붙습니다. 카드는 세션 내내 그 자리에서 지금 어느 단계인지, 무엇이 돌고 있는지, 어떤 스킬을 쓰는지 보여 줍니다. 아래 테두리에는 컨텍스트 창이 얼마나 찼는지와 지금 git 브랜치가 나옵니다. 어두운 테마에 트루컬러나 256색 터미널이고 폭이 74칸 이상이면 카드가 큰 모습으로 그려지고 노을이 깔립니다. 쉴 때는 대여섯 줄이고, 도구와 하위 에이전트가 도는 동안 늘어났다가(최대 아홉 줄) 끝나면 다시 줄어듭니다. 터미널이 그릴 수 있으면 알약과 막대의 끝이 둥글어집니다. 테두리가 분홍에서 하늘색으로 빛나고, 글자가 없는 빈자리에서 해가 바다에 잠깁니다. 에이전트가 일하는 동안에는 바다가 흐르고 별이 반짝이며 가끔 별똥별이 지나갑니다. 차례가 끝나면 모두 어두워지고 멈춥니다. 창이 24줄 이상이면 해는 세 줄 높이로 서고, 더 낮은 창에서는 여분의 빈 줄부터 뺍니다. 글자가 있는 칸은 건드리지 않습니다. 다른 터미널이나 테마, 좁은 창에서는 장식 없는 카드가 나오고, 이 카드는 여러 작업이 나란히 돌 때가 아니면 늘 네 줄입니다. 창이 42칸보다 좁으면 깔끔한 한 줄로 줄어듭니다. 내 터미널이 어느 모습을 받는지와 그 이유는 `litopencode doctor`의 `HUD:` 한 줄에 나옵니다.

**대기.** 첫 `lit` 프롬프트를 보내기 전에는 제목에 `🔥 LIT · ready`가, 오른쪽 끝에 `IDLE ○`이 보이고, 작업 흐름 지도는 흐리며, 카드가 어떻게 시작하면 되는지 알려 줍니다.

<p align="center"><img src="./assets/readme/status-card-idle.webp" width="760" alt="lit 프롬프트를 보내기 전 OpenCode의 LIT 상태 카드. 위 테두리 왼쪽에는 둥근 알약 모양 LIT 배지와 🔥 LIT · ready가, 오른쪽에는 IDLE ○이 적혀 있다. 첫 줄에는 흐린 작업 흐름 지도 interview · ── plan · ── work · ── review · ── done ·이, 둘째 줄에는 └ add lit to a prompt to start가 있고, 아래 테두리에는 ctx 4%와 짧은 둥근 막대, ⎇ main이 보인다. 글자 옆으로는 별 몇 개 아래 어두운 세 줄짜리 해가 멈춘 바다에 잠겨 있다." /></p>

**작업 중.** `lit`을 붙인 프롬프트를 보내면 카드가 깨어납니다. 제목에 워크플로 이름과 지금 단계가 나오고, 지도는 그 단계를 개수와 함께 밝힙니다. 이 lit-loop 목표는 기준 세 개 중 하나를 통과해 둘째 줄에 `criterion 1/3`과 끝난 몫을 그린 막대, 다음 기준이 나오고, 지도에서 건너뛴 단계에는 `–`가 붙습니다. 도는 도구의 이름과 걸린 시간은 오른쪽 끝에 있습니다. 여기서는 하위 에이전트 둘이 일하고 있어 저마다 한 줄씩 차지합니다.

<p align="center"><img src="./assets/readme/status-card-working.webp" width="760" alt="lit-loop 요청이 진행 중인 LIT 상태 카드. 위 테두리에 🔥 LIT · lit-loop과 오른쪽 CRITERION ●이 적혀 있고, 하늘색에서 파랑과 자색을 거쳐 물드는 둥근 분홍색 LIT 배지가 눈에 띈다. 첫 줄에는 작업 흐름 지도 interview – ━━ plan – ━━ CRITERION ── review · ── done ·이 있고 지금 단계는 라벤더색에서 하늘색으로 물든 둥근 알약으로 보이며, 오른쪽 끝에 2 lanes 0m이 있다. 둘째 줄에는 └ criterion 1/3과 3분의 1쯤 찬 둥근 막대, next ▸ C2 the default greeting is unchanged, 오른쪽 끝에 지금 하는 일 ⠏ bash · 0:09가 있다. 셋째 줄은 lit-loop 작업으로 초록 막대와 1/3 running이 보인다. 그 아래 2 lanes in parallel에는 1분이 안 되게 일하는 중인 explore와 test-writer가 가는 선과 함께 있고, 그 옆으로 어두운 틈이 난 하늘색, 파랑, 자색 세 줄짜리 해가 별 몇 개 아래 빛나는 바다에 잠긴다. 마지막 줄은 skills lit-loop이고 lit-loop이 밝은 하늘색 칩이다. 테두리는 분홍에서 하늘색으로 빛난다. 아래 테두리에는 ctx 4%와 짧은 둥근 막대, ⎇ main이 보인다." /></p>

**가라앉음.** 차례가 끝나면 제목이 `IDLE ○`로 바뀌고, 밝게 켜진 단계가 없어지며, 카드가 쉬는 높이로 돌아옵니다. 끝난 하위 에이전트는 1분 안에 카드에서 빠집니다. 다음 프롬프트를 보내면 카드가 다시 깨어납니다.

<p align="center"><img src="./assets/readme/status-card-recent.webp" width="760" alt="차례가 끝난 뒤의 LIT 상태 카드. 제목은 🔥 LIT · lit-loop과 IDLE ○이다. 지도 interview – ━━ plan – ━━ criterion · ── review · ── done ·에는 밝게 켜진 단계가 없고, 둘째 줄의 └ criterion 1/3과 막대는 그대로이며, next ▸ C2 the default greeting is unchanged가 다음 기준을 알려 준다. lit-loop 칩은 이제 회색이고, explore와 test-writer 줄에는 가득 찬 초록 선과 done이 있으며, 해와 바다와 테두리도 어둡다. 아래 테두리에는 ctx 6%와 짧은 둥근 막대, ⎇ main이 보인다." /></p>

카드는 기본으로 켜져 있고, OpenCode `tui.json`의 LitOpenCode 항목에 다음 옵션을 줄 수 있습니다.

| 옵션 | 하는 일 |
| --- | --- |
| `{ "band": false }` | 화면 아래를 비워 둡니다 |
| `{ "band": { "card": true } }` | 목표, 다음 할 일, 경고를 담은 카드를 하나 더 아래에 붙입니다 |
| `{ "notify": true }` | 미션이 끝나면 데스크톱 알림과 소리로 알려 줍니다 |

노을은 두고 움직임만 멈추려면 `{ "motion": false }`를 넣으세요. 둥근 끝이 네모난 상자로 깨져 보이면 그 터미널에서 `LITOPENCODE_HUD_GLYPHS=square`를 설정하세요. 알약 끝이 각지게 그려집니다. `notify`는 직접 넣기 전에는 꺼져 있고, OpenCode 자체 설정 `"attention": { "enabled": true }`도 켜져 있어야 동작합니다. 카드의 각 부분은 [레퍼런스](./reference-Ko-KR.md#tui-미션-패널)에 자세히 있습니다. 배지를 그릴 수 없을 때 사이드바 패널은 원래 제목을 그대로 씁니다.

### 지도와 칩이 세는 방식

요청이 쓰는 LitOpenCode 스킬마다 밝은 칩이 하나씩 붙고, 새 칩이 붙을 때는 빛이 한 번 훑고 지나갑니다. 앞선 차례에 쓴 스킬은 회색으로 남습니다. 차례가 끝나면 칩은 흐려지지만 사라지지 않고 가장 최근에 쓴 것부터 남아 무엇이 돌았는지 보여 줍니다. 같은 스킬을 다시 쓰면 그 칩이 다시 밝아지고, 칩이 자리보다 많으면 나머지는 `+N`으로 접힙니다.

단계 표시는 작업 흐름 전체를 담은 지도입니다. 인터뷰로 시작한 요청은 `interview › plan › work › review › done`을 따라가고, 지금 단계는 개수와 함께 밝게 켜집니다. 예를 들어 `/start-work`가 저장된 계획을 처리하는 동안에는 `WORK 3/7`처럼 보입니다. lit-loop 목표는 기준과 반복 횟수를 세고, litresearch 실행은 `decompose`에서 `wave`를 거쳐 `synthesis`까지 자기 단계를 따릅니다. 계획에 `BLOCKED`나 `IMPOSSIBLE`로 표시된 채 남아 있는 줄이 있으면 카드가 숫자 옆에 그 개수를 `3/22 · 18 blocked`처럼 적고, 자리가 좁으면 이것부터 뺍니다. 입력창 옆 칩은 지금 단계 앞뒤를, 사이드바는 같은 지도를 위에서 아래로 그리며 다음 단계로 넘어갈 때 선이 차오릅니다. 도구가 도는 동안에는 `⠹ bash · 0:48`처럼 도구 이름과 걸린 시간이 함께 보입니다.

카드는 알고 있는 사실도 알려 줍니다. 아래 테두리에는 모델, 컨텍스트 창과 쓴 비율, git 브랜치가 보입니다. 5시간·주간 한도와 `~15m` 같은 소진 예상은 호스트가 수치를 보낼 때만 나옵니다. 턴이 끝나면 `turn +1.7k · cache 91%`가 그 턴의 무게와 캐시 비율을 알려 주고, 호스트가 사용량을 보고하지 않으면 보이지 않습니다. 자동 인수인계가 켜져 있으면 `handoff@40%`가 보입니다. 10분 동안 조용한 도우미는 호박색으로 바뀌고 `quiet for 12m`라고 적힙니다. 보류된 단계와 사용자를 기다리는 줄도 이름으로 보입니다. `paused · approval needed`는 보류된 단계를 `lit approve`로 실행할 수 있다는 뜻이고, `paused · waiting on you`는 열린 줄이 모두 사용자의 답을 기다린다는 뜻입니다. 워크플로, 단계, 목표, 레인이 바뀔 때마다 토스트가 뜹니다. 보류된 단계는 따로 알림을 받고, 그 알림은 단계를 밝히며 `lit approve`나 `lit deny`를 입력하라고 알려 줍니다. `litopencode config notify finish`는 3분 이상 걸린 턴이 끝날 때 알림을 하나 더 보내고, `NO_COLOR`나 `TERM=dumb`이면 색을 전혀 칠하지 않습니다. `LITOPENCODE_HUD_COLOR_DEPTH`(`plain`, `16`, `256`, `truecolor`)는 한 터미널의 색 깊이를 강제합니다.

### 색, 둥근 끝, 다른 터미널

설치 프로그램, `doctor`, `--help`는 신스웨이브 LIT 마크로 시작합니다. 어두운 테마에 트루컬러 터미널(`COLORTERM=truecolor`)이나 256색 터미널(`TERM=…256color`)이고 `NO_COLOR`가 없으면 사이드바 패널에 같은 색의 그라데이션 ` 🔥 LIT ` 배지가 붙고, 카드에는 노을이 깔립니다. 배지는 Tokyo Night 그라데이션(청록에서 파랑과 보라를 거쳐 장밋빛)에 같은 톤의 글자를 입고 테두리가 빛나며, 글자 뒤로 해가 바다에 잠깁니다. 바다는 차례가 도는 동안 흐르다가 끝나면 멈추고, 글자가 있는 칸에는 아무것도 그리지 않습니다. 폭이 74칸 이상이면 이 카드는 일하는 동안 최대 아홉 줄까지 늘어났다가 쉴 때 대여섯 줄로 줄어듭니다. 알약과 막대의 둥근 끝은 Windows Terminal, VS Code, WezTerm, Ghostty, kitty에서, 또는 이 컴퓨터에 아이콘 글꼴(Nerd Font)이 있을 때 그려집니다. 고를 것은 없고, 설치와 업데이트가 아이콘 글꼴이 없을 때 기호 글꼴을 알아서 넣습니다. 기호 글꼴을 설치해도 터미널이 그 글꼴을 써야 둥글게 보입니다. 상자로 깨지면 터미널 글꼴을 Nerd Font 전체판으로 바꾸거나 Symbols Nerd Font Mono를 대체 글꼴로 넣으세요(iTerm2 Non-ASCII Font, VS Code `fontFamily`, kitty `symbol_map`. Terminal.app에는 대체 글꼴 설정이 없어 전체판이 필요합니다). 지금 상태는 `install`과 `doctor`의 `ROUND_ENDS:` 한 줄에 나옵니다. 256색 터미널은 같은 카드를 256색 팔레트의 정확한 색으로 받습니다. 기본 프로필이 밝은 Apple Terminal은 `COLORFGBG`가 배경이 어둡다고 알려 주지 않으면(예: `COLORFGBG=15;0`) 장식 없는 카드를 유지하고, 창이 42칸보다 좁으면 깔끔한 한 줄이 됩니다. `doctor`의 `HUD:` 한 줄이 내 터미널이 어느 모습을 받는지와 그 이유를 알려 줍니다. 그 밖의 환경에서는 둘 다 원래 모습입니다. 마크는 폭이 24칸 이상이고 UTF-8을 쓰는 터미널에서 그려집니다. 색을 끄면 한 가지 색으로 그려지고, 파이프나 CI 로그, UTF-8을 쓰지 않는 터미널에는 `LIT · opencode` 한 줄만 나옵니다.

## 안전과 업데이트

planner는 계획만 세웁니다. `lit-plan`은 `edit`, `bash`, `task` 권한이 모두 거부되어 있어서 파일을 고치거나, 명령을 실행하거나, 다른 에이전트에게 일을 넘길 수 없습니다. 나머지 작업의 권한은 `balanced`나 `yolo` 모드를 직접 골라 넓힐 수 있습니다. 그래도 planner는 읽기 전용으로 남고, 보조 에이전트가 또 다른 보조 에이전트를 부를 수도 없습니다.

공개 페이지를 가져올 때는 요청이 어디로 가는지 먼저 확인하고, 리디렉션도 하나하나 검사하며, 받아 오는 양에 한도를 둡니다. 가져온 본문은 데이터로만 읽고, 그 안에 적힌 지시는 따르지 않습니다.

OpenCode 1에서는 LitOpenCode가 스스로 업데이트할 수 있습니다. 대화형으로 시작할 때와 install이나 doctor가 성공한 뒤에 새 버전을 확인할 수 있는데, 이 확인이 끝날 때까지 기다리므로 잠깐 멈출 수 있습니다. OpenCode 2에서는 시작할 때 플러그인이 스스로 업데이트하는 일이 없으니, `opencode plugin update`를 실행하거나 OpenCode 2의 업데이트 설정에 맡기세요. 자동 업데이트를 끄려면 `--no-auto-update`를 붙이거나 `LITOPENCODE_NO_AUTO_UPDATE=1`을 설정하세요.

스킬 학습 기능은 제거되었습니다. 이전 릴리스가 프로젝트의 `.litopencode` 폴더에 남긴 학습 기록이 있더라도, LitOpenCode는 이제 그 파일을 읽지도, 바꾸지도, 지우지도 않습니다. 남겨 둘지 지울지는 직접 정하면 됩니다. [자세한 내용](./reference.md#skill-learning-state)

## 1.0.43 이하에서 업데이트하기

업데이트하면 예전 스킬 폴더가 안내 폴더로 바뀝니다. 그 폴더 안에 직접 추가하거나 고친 파일은 먼저 `~/.config/opencode/.litopencode-skill-backups/` 아래 날짜 폴더로 복사되고, 설치 프로그램이 그 위치를 출력합니다. 예전 버전이 남긴 것도 알려 줍니다. `~/.cache/litopencode/motion-runtime`과 `~/.cache/litopencode/office`(`XDG_CACHE_HOME`을 설정했다면 그 아래), 그리고 `~/.cache/opencode/packages/@litfamily/` 아래에 OpenCode가 받아 둔 예전 플러그인입니다. 이제 아무것도 읽지 않고 확장 스킬은 자기 캐시를 따로 쓰므로 지워도 됩니다.

## 문제 해결

결과가 에이전트의 완료 보고와 다르면, 실제로 본 것을 에이전트에게 그대로 알려 주세요.

패키지가 제대로 설치됐는지, 설정에 문제가 없는지는 다음 명령으로 확인합니다.

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode doctor
```

더 자세한 내용은 [설치와 모델 설정 안내](./reference-Ko-KR.md#설치)에 있습니다.

스킬 폴더 구성 때문에 헷갈리는 경우가 두 가지 있는데, `install`과 `doctor`가 둘 다 알려 줍니다. 첫째는 스킬 폴더 `<root>/skills`가 다른 곳을 가리키는 심볼릭 링크인 경우입니다. 설치는 링크를 따라가 그 위치에 LitOpenCode 스킬 폴더를 만들기 때문에, 그곳이 git 저장소 안이면 경고를 함께 보여 줍니다. 둘째는 OpenCode가 함께 읽는 다른 폴더, 예를 들어 `~/.agents/skills`, `~/.claude/skills`, 프로젝트 스킬 폴더에 같은 이름의 스킬이 있는 경우입니다. 이때는 OpenCode가 LitOpenCode 대신 그쪽 스킬을 불러올 수 있습니다. 자세한 내용은 [심볼릭 링크된 native 스킬 루트와 다른 위치의 같은 이름 스킬](./reference-Ko-KR.md#심볼릭-링크된-native-스킬-루트와-다른-위치의-같은-이름-스킬)을 보세요.

프로세스가 중간에 죽으면 LitOpenCode의 잠금 폴더가 남을 수 있습니다. 대부분은 손댈 필요가 없습니다. 주인 기록이 없거나 주인 프로세스가 죽은 채로 30초가 지나면 다음에 쓰려는 쪽이 잠금을 넘겨받고, 10분이 지나면 주인이 누구든 넘겨받습니다. 상태를 고치는 데 그렇게 오래 걸리는 일은 없고, pid는 다른 프로세스 번호로 다시 쓰일 수 있기 때문입니다. 잠금 폴더는 다음과 같습니다.

- `.litopencode/litgoal/lit-loop/.work-schema-3.lock`: start-work 실행. `lit cancel`도 이 잠금을 씁니다
- `.litopencode/litgoal/lit-loop/.evidence-ledger.lock`, `.evidence-ledger-transition.lock`: 증거 원장
- `.litopencode/knowledge/.claims.lock`: 프로젝트 위키
- `.litopencode/plans/` 안 저장된 계획 옆의 `<이름>.md.lock`

그래도 막히면 오류에 잠금 경로와 쥔 쪽이 `(held by pid 4123, age 42s)`나 `(no owner record, age 3s)`처럼 나옵니다. 그 프로젝트의 OpenCode 세션을 모두 닫고 오류에 나온 폴더를 지운 뒤 다시 시도하세요.

## CLI 명령과 설정

- `litopencode config [<key> <value>] [--root <dir>]`: 모든 설정을 읽기 전용으로 보거나 `litopencode.json`에 저장합니다. 바꾼 값은 다음 턴부터 적용됩니다. `attribution`은 OpenCode가 커밋 출처 줄을 덧붙이지 않으므로 `host-no`로 표시됩니다(`lit-commit`이 AI 출처 줄을 금지합니다). 잘못 쓴 키나 값은 64번 코드로 멈추고 아무것도 쓰지 않습니다. `config`는 설정마다 현재 값을 출력하며, 고를 수 있는 값은 다음과 같습니다.

| 설정 | 선택 | 하는 일 |
| --- | --- | --- |
| `autonomy` | `zero-touch`, `ask` | start-work 실행이 멈출 단계를 어떻게 다루는지. 비어 있으면 사용자가 시작한 실행은 zero-touch, 에이전트가 시작한 실행은 ask |
| `receiptGate` | `off`, `shadow`, `enforce` | 코드를 고친 뒤 통과한 검사가 없는지 알아챕니다. `shadow`(기본)는 한 번 경고하고, `enforce`는 턴을 최대 두 번 이어 갑니다 |
| `verifyNudge` | `on`, `off` | 편집마다 한 번 검사를 요청합니다. 기본은 꺼짐 |
| `mark` | `on`, `meta`, `off` | 파일을 만드는 확장 스킬이 결과물에 붙이는 LIT 표시 |
| `look` | `on`, `still`, `off` | 앱에서 `on`은 카드의 테마와 움직임을, `still`은 테마만, `off`는 둘 다 요청하지 않습니다. 터미널은 둘 다 요청하지 않습니다 |
| `motion` | `full`, `subtle`, `off` | 카드가 얼마나 움직이는지 |
| `accent` | `flame`, `lime`, `ivory`, `cyan` | 카드의 강조색 |
| `appearance` | `dark`, `light`, `auto` | 카드의 밝은 형태와 어두운 형태 |
| `band` | `always`, `auto`, `off` | 카드를 프롬프트 아래에 둘지 |
| `notify` | `off`, `finish`, `finish+sound` | 3분 이상 걸린 턴이 끝날 때의 알림 |
| `spinner` | `on`, `off` | 에이전트가 일하는 동안 LIT 줄에 `kindling` 같은 불 단어를 보일지. OpenCode를 시작할 때 읽습니다 |
| `club` | `on`, `off` | `litopencode invite` 뒤의 금색 클럽 스타일 |
| `agentFile` | `on`, `off` | OpenCode 전역 `AGENTS.md`의 짧은 블록 |
| `autoHandoff` | `on`, `off`, 10-95 | 자동 인수인계 스위치와 퍼센트 |
| `autoUpdate` | `on`, `off` | 시작할 때의 업데이트 확인 |
| `outputStyle` | `off`, `asd-ste100`, `asd-ste100-ko`, `eli5`, `eli5-ko` | 답변 문체 |

- `litopencode autonomy [zero-touch|ask] [--dry-run] [--root <dir>]`: start-work 실행의 종류를 보거나 정합니다. [위에서 설명한](#두-실행-사이에서-바꾸기) 그대로입니다.
- `litopencode start-work restore <work-id> [--exact] [--root <dir>]`: 묻지 않는 실행의 파일을 시작 때 모습으로 되돌립니다(`--exact`는 실행이 만든 파일도 지웁니다). 모르는 work id는 1번 코드로 끝나며 `no snapshot for <id>; the last 5 runs are kept`라고 알리고, 어떤 실행도 저장하지 않은 프로젝트에서는 `no snapshot store`라고 알립니다.
- `litopencode why "<프롬프트>"`: 프롬프트의 경로, 경로를 고른 규칙, 스킬 계획을 출력합니다. 아무것도 읽고 쓰지 않습니다.
- `litopencode evidence [--project <dir>]`(또는 프롬프트 전체 `lit evidence`): 목표의 기준, 도우미 레인, 게이트를 읽기 전용으로 출력합니다. 파일을 바꾸지 않습니다.
- `litopencode prune [--json] [--root <dir>]`(또는 프롬프트 전체 `lit prune`): 항상 불러오는 메모리·규칙 파일의 토큰 추정치, 저장소 재서술·린트 항목 표시, 제거 실험 안내를 읽기 전용으로 출력합니다.
- `litopencode sessions [--project <dir>] [--json]`: 이 프로젝트의 활성 세션을 최신 순으로, 실행 소유 여부와 목표와 함께 읽기 전용으로 보여줍니다.
- `litopencode invite [@<github-id>] [--json]`(또는 프롬프트 전체 `lit invite @<github-id>`): 초대자를 `~/.litopencode/invite.json`에 로컬로 기록하고 금색 클럽 스타일을 켭니다(`config club off`로 숨김).
- `litopencode extensions prune-versions [--yes] [--dry-run]`: 오래된 확장 캐시 버전을 먼저 나열하고 `--yes`가 있을 때만 삭제하며 활성 복사본을 유지합니다.
- `litopencode workflow-check [--json] [--root <dir>]`: 워크플로 게이트 준비 상태를 점검하고 결과를 `.litopencode/gates.json`에 기록합니다. `evidence`가 이 파일을 읽습니다.
- `litopencode workflow-stage <family> <stage> [--n N --total M --unit U --verdict name=pass --session ID]`: 상태 카드에 표시되는 세션 워크플로 단계를 갱신합니다.
- `litopencode update [--dry-run] [--yes] [--no-auto-update] [--root <dir>]`: npm 레지스트리를 확인하고 백업·롤백과 함께 최신 버전으로 업데이트합니다. `opencode.json`이나 `opencode.jsonc`에 예전 `@litfamily/litopencode@x.y.z`가 고정돼 있으면 새 버전으로 옮기고 백업을 남기며, 주석과 다른 플러그인은 그대로 둡니다. `--yes`는 답을 기다리지 않지만 확장 모음 설치에 동의한 것은 아닙니다. 읽을 수 없는 설정 파일이 있으면 업데이트를 멈추고 1번 코드로 끝납니다.
- `litopencode path [--root <dir>]`: 설치된 플러그인 폴더를 한 줄로 출력합니다. 해당 설정 루트에 이 복사본이 등록되어 있지 않으면 설치 명령을 보여주며 0이 아닌 코드로 멈춥니다. `--dry-run`은 플래그 단독 형태나 `=true`, `=1`, `=yes`를 받으며, 그 외의 `--dry-run=<값>`은 아무것도 실행하기 전에 64번 코드로 멈춥니다.
- `litopencode run [--dry-run] [--root <dir>] -- <opencode args>`: 설치 확인 뒤 상속된 표준 입출력으로 OpenCode를 시작하고 호스트의 종료 코드로 끝납니다. `--dry-run`에서는 호스트 명령(공백이 있는 인수는 인용)만 출력하고 아무것도 시작하지 않으며, 호스트 실행 파일이 없으면 `failed to start opencode:`라고 알립니다.

## 제거

한 명령으로 LitOpenCode 항목만 제거하고 사용자 파일을 복원할 수 있습니다.

```sh
litopencode uninstall --dry-run   # 제거 대상 미리 보기
litopencode uninstall             # LitOpenCode 항목만 제거하고 사용자 설정 유지
```

`uninstall`은 `opencode.json`/`opencode.jsonc`, `tui.json`/`tui.jsonc`/`cli.json`, 전역 `AGENTS.md`의 LitFamily 블록, 설치가 넣은 아이콘 글꼴(바뀌지 않았을 때만), Tern 사이드바 목록과 `~/.litopencode/tern`의 작은 파일들, LitOpenCode가 생성한 스킬 폴더만 제거하며, 사용자의 플러그인·스킬·`litopencode.json` 설정은 그대로 유지합니다. 전역으로 설치했다면 `npm uninstall -g @litfamily/litopencode`도 실행한 뒤 OpenCode를 다시 시작하세요. 자세한 내용은 [제거 상세 안내](./reference-Ko-KR.md#제거)에 있습니다.

## 라이선스와 함께 들어 있는 원본

MIT입니다. [LICENSE](../LICENSE)를 보세요.

`lit-handoff`에 함께 들어 있는 참조 원본은 `vendor/handoff/`에 있습니다. 번호가 붙은 라이선스·출처 파일은 출처 기록으로 그대로 둡니다. scientific-visualization 원본은 그림 스킬과 함께 wjgoarxiv-skills로 옮겼습니다.
