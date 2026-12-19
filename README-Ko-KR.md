<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="./docs/assets/cover-motion-still.webp" /><img src="./docs/assets/cover-motion.webp" width="100%" alt="LitFamily 모션 커버: 노을빛 터미널 화면입니다. LitOpenCode의 모서리가 둥근 카드가 단계 지도, 작업 게이지, 스킬 알약, 레인, 컨텍스트 게이지와 함께 화면을 두르고, 가운데는 픽셀 글자 LITFAMILY와 줄무늬 해가 채우며, 일곱 제품 이름 줄에서 LITOPENCODE가 켜지고, 아래에서는 /lit-loop 프롬프트가 기다립니다." /></picture></p>

# LitOpenCode

**LitOpenCode는 OpenCode에 붙여 쓰는 추가 기능입니다. 에이전트가 "다 됐어요"라고 말하기 전에 자기 작업을 직접 확인하게 하고, 다음 세션이 이번 세션이 멈춘 곳에서 바로 시작하도록 기록을 남깁니다.**

<p align="center">
<a href="https://www.npmjs.com/package/@litfamily/litopencode"><img src="./docs/assets/readme/badge-version.svg" alt="1.1.4" /></a>
<a href="https://www.npmjs.com/package/@litfamily/litopencode"><img src="https://img.shields.io/npm/dm/@litfamily/litopencode?label=downloads&color=D7F75B" alt="월간 npm 다운로드 수" /></a>
<a href="./LICENSE"><img src="./docs/assets/readme/badge-license.svg" alt="MIT 라이선스" /></a>
<a href="https://github.com/wjgoarxiv/litopencode"><img src="https://img.shields.io/github/stars/wjgoarxiv/litopencode?style=social" alt="GitHub 스타" /></a>
</p>

OpenCode에 기능 하나를 부탁하면 코드를 쓰고 끝났다고 말합니다. 그런데 다음 날 보니 테스트는 한 번도 돌지 않았습니다. 새 세션을 열면 프로젝트 설명을 처음부터 다시 해야 합니다. LitOpenCode가 있으면 같은 요청에 `lit`만 붙이면 됩니다. 에이전트는 코드를 먼저 읽고, 고치고, 그 부분을 다루는 테스트를 돌린 다음, 무엇을 확인했고 무엇은 확인하지 못했는지 알려 줍니다. 오래 걸릴 일이면 `lit loop`라고 쓰세요. 이 작업에서 "끝났다"가 무슨 뜻인지 확인 항목으로 `.litopencode/litgoal/`에 먼저 적고, 항목이 모두 통과할 때까지 이어 갑니다. 작업을 멈출 때 `handoff`라고 치면 에이전트가 `HANDOFF.md`에 기록을 남기고, 다음 세션은 그 기록을 읽고 이어서 합니다.

<p align="center">
<a href="./docs/guide-Ko-KR.md"><img src="./docs/assets/readme/lucide-book-open.svg" width="16" alt="" /> 사용 안내</a> &nbsp; <a href="./docs/screens-Ko-KR.md"><img src="./docs/assets/readme/lucide-play.svg" width="16" alt="" /> 화면</a> &nbsp; <a href="./docs/skills-Ko-KR.md">스킬</a> &nbsp; <a href="./LICENSE"><img src="./docs/assets/readme/lucide-shield-check.svg" width="16" alt="" /> MIT</a> &nbsp; <a href="./README.md">English</a>
</p>

<p align="center"><img src="./docs/assets/demo-ko.webp" width="960" alt="LitOpenCode를 쓰는 OpenCode 세션의 무음 반복 영상입니다. 프롬프트 &quot;lit add a --shout flag that prints the greeting in capitals, with a test&quot;를 보내면 🔥 LIT IGNITED · lit-task 🔥 토스트가 뜨고, 아래의 LIT 카드가 인터뷰와 계획을 건너뛴 채 WORK를 밝힙니다. 막대는 OpenCode의 할 일 목록을 따라가고, Lit Forge와 Lit Prover 두 레인이 자기 줄을 얻으며, 실시간 단계는 도구와 시계를 보여 줍니다. 테스트가 통과하고 node greet.js --shout Ada가 HELLO, ADA!를 출력하면 카드가 COMPLETE를 한 번 재생하고 노을 아래에서 쉽니다." /><br /><sub>요청 하나가 끝나기까지의 한 판입니다. 알림, 할 일 목록을 따르는 막대, 레인 두 개, COMPLETE. LIT 카드와 알림은 LitOpenCode가 직접 만든 출력이고, 그 주변의 OpenCode 화면은 다시 그린 것입니다.</sub></p> <!-- demo-gif -->

## 두 가지 사용법

**간단하게.** 설치한 뒤 OpenCode를 다시 시작하면 `lit-loop` 에이전트로 열립니다. 다른 에이전트가 떠 있으면 Tab으로 바꾸면 됩니다. 평소처럼 요청을 쓰고 앞이나 끝에 `lit`을 붙이세요. 예: `src/dates.js의 날짜 파싱 버그 고쳐줘 lit`. `🔥 LIT IGNITED` 알림이 뜨고, 에이전트가 버그를 고치고 테스트를 돌린 뒤 확인한 내용을 알려 줍니다. `lit`을 끝에 붙여도 앞에 붙인 것과 똑같이 동작합니다. 프로젝트에 테스트 명령이 있으면 LitOpenCode가 목표를 정할지 한 번 묻고, `lit` 앞에 쓴 말을 목표로 삼습니다. `로그인 버튼 고쳐줘 lit`이라고 보내면 `로그인 버튼 고쳐줘`를 목표로 제안하고, `yes`라고 답하면 목표가 정해집니다. `lit loop`, `lit-loop`, `litwork`도 앞뒤 어디에 붙여도 되고, `/lit-loop <작업>`과 `/litwork <작업>`도 같은 질문을 합니다. `lit-plan` 에이전트에서는 같은 문장을 계획 요청으로 받으니, 무언가를 만들 때는 `lit-loop`에 두세요. `lit` 없이는 아무 일도 일어나지 않습니다. `lit`을 붙이지 않은 요청은 워크플로를 시작하지 않고, 스킬 핵심 단계를 싣지 않고, 도우미를 부르지 않습니다. 짧은 상시 규칙과 안전 가드는 그대로 적용됩니다. 붙을 수 있는 것은 힌트 하나뿐입니다. "plot this csv"라고 쓰면 모델은 과학 그림 스킬과 "none"을 고를 수 있는 메모를 보고 직접 정하며, 저절로 불러오는 스킬은 없습니다. 힌트는 그림, 다이어그램, Word 문서 세 가지이고, 모두 확장 스킬을 가리켜 그 확장이 설치되어 있을 때만 붙습니다. 다른 요청에는 아무것도 붙지 않습니다.

**본격적으로.** 큰 작업은 한 단계씩 나아갑니다. 각 단계의 결과를 다음 단계가 이어받고, 필요 없는 단계는 건너뛰면 됩니다.

| 단계 | 입력 | 하는 일 |
| --- | --- | --- |
| 1. 넓게 보기 | `/lit-brainstorm <질문>` | 선택지를 많이 낸 뒤 점수를 매겨 몇 개로 추립니다 |
| 2. 구체화 | `/deep-interview <아이디어>` | 저장소를 먼저 읽고, 코드로는 답이 안 나오는 것만 목표가 분명해질 때까지 묻습니다 |
| 3. 계획 | `/lit-crucible <접근법>` 또는 `/lit-plan <작업>` | crucible은 접근법의 약점을 먼저 찌르고 살아남은 내용을 lit-plan에 넘깁니다. lit-plan은 확인 목록을 쓰고 승인을 기다립니다 |
| 4. 실행 | 계획을 승인한 뒤 `/start-work`, 또는 `/lit-loop <작업>` | 테스트와 확인을 거치며 한 조각씩 진행합니다 |
| 5. 검토 | `/review-work` | 다섯 갈래로 살펴보고 가장 심각한 문제부터 알려 줍니다 |
| 6. 넘겨주기 | `handoff` | 결정한 것과 다음 할 일을 `HANDOFF.md`에 남깁니다 |

설치는 명령 한 줄, `npm exec --package @litfamily/litopencode@latest -- litopencode install`이면 됩니다. 그다음 OpenCode를 다시 시작하세요. 처음 써 보는 전체 과정은 [빠르게 시작하기](#빠르게-시작하기)에 있습니다.

| 하고 싶은 일 | 바로 가기 |
| --- | --- |
| 설치하고 첫 작업 보내기 | [빠르게 시작하기](#빠르게-시작하기) |
| 경로와 명령 살펴보기 | [할 수 있는 일](#할-수-있는-일) |
| 발표자료, 문서, 그림, 영상 만들기 | [확장 스킬](#확장-스킬) |
| 화면 아래 카드 읽기 | [LIT 상태 카드](#lit-상태-카드) |
| 컨텍스트가 차기 전에 자리 저장하기 | [자동 인수인계](#자동-인수인계) |
| 점검, 업데이트, 제거하기 | [점검, 업데이트, 제거](#점검-업데이트-제거) |

## 빠르게 시작하기

Node.js와 npm, 그리고 모델 제공자를 설정해 둔 [OpenCode](https://opencode.ai)가 필요하며, OpenCode 1(1.18.29 이상)과 OpenCode 2는 하나만 두어도, 함께 두어도 됩니다. OpenCode 1은 `opencode`로, OpenCode 2는 `opencode2`로 실행하며, 설치 프로그램이 있는 쪽을 찾아 각각 설정합니다. 설치는 명령 한 줄입니다.

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode install
```

설치 도중 어떤 모델을 쓸지, 에이전트에게 권한을 얼마나 줄지 카드로 하나씩 묻고, 화살표와 Enter로 답합니다. 권한은 무언가 하기 전에 OpenCode가 먼저 물어보는 `safe`에서 시작합니다. OpenAI 제공자로 새로 설치하면 계획과 검토는 GPT-6.3 Astra가, 만들기는 GPT-6 Luna가 맡으며, 다른 모델은 설치 중에 고를 수 있습니다. 모델 메뉴에는 OpenAI와 xAI만 있는 게 아닙니다. OpenCode가 아는 제공자가 모두 나오고, `opencode.json`에 직접 추가한 제공자도 함께 나옵니다. 회사 게이트웨이나 OpenAI API 방식으로 응답하는 로컬 서버가 그런 예입니다. 먼저 OpenCode에 제공자를 등록하고(`opencode models`에 보이면 됩니다), 설치 프로그램의 목록에서 고르면 됩니다(모델이 많으면 글자를 몇 개 입력해 좁힙니다). `Type provider/model`을 골라 이름을 직접 적어도 됩니다. 나중에 바꿀 때는 채팅에 `/lit-model`을 입력합니다. 모델이 번호 목록으로 나오고, `/lit-model 7`은 7번 모델을 리드와 헬퍼 모두로 정합니다. 하나만 바꾸려면 `/lit-model lead 7`이나 `/lit-model helper 7`을 씁니다. 고른 값은 `litopencode.json`에 저장되므로, OpenCode를 다시 켜면 새 터미널에서도 그대로 쓰입니다. 스크립트에서는 `--model my-gateway/deepseek-chat`이 같은 일을 하고, OpenCode 목록에 없는 이름은 설치 프로그램이 받지 않습니다.

OpenCode는 세션을 시작할 때마다 전역 `AGENTS.md` 하나를 읽습니다. 설치 프로그램은 거기에 `lit`이 무슨 뜻인지, 허락 없이는 push나 배포를 하지 않는다는 것을 적은 짧은 표시 블록을 넣자고 제안하며, 한 번만 묻습니다.

| 붙이거나 실행할 것 | 쓸 때 |
| --- | --- |
| `--dry-run` | 아무것도 쓰기 전에 무엇이 바뀔지 보고 싶을 때 |
| `--yes` | 기본값으로 충분해서 질문을 건너뛰고 싶을 때. 블록에도 예로 답합니다 |
| `--no-agent-file` | 이번 실행에서만 `AGENTS.md` 블록을 건너뛸 때 |
| `--round` | 알약 끝을 둥글게 보고 싶은데 아이콘 글꼴이 없을 때. 글꼴 폴더에 Symbols Nerd Font Mono를 넣습니다 |
| `--glyphs round`, `square`, `auto` | 화면에서 알약 끝이 어떻게 보이는지 확인하고 그 선택을 저장할 때 |
| `litopencode install --agent` | 코딩 에이전트가 설치 순서를 직접 읽게 할 때 |
| `litopencode agent-file remove` | 블록을 빼고 싶을 때. 당신이 쓴 글은 그대로 둡니다 |

<details>
<summary>코딩 에이전트에게 설치 맡기기</summary>

이미 쓰는 에이전트에 아래 내용을 붙여 넣으세요. 에이전트는 먼저 확인하고, 할 일을 보여 준 뒤, 허락을 받고 나서야 무언가를 바꿉니다. `litopencode install --agent`도 같은 순서를 영어로 보여 줍니다.

```text
이 컴퓨터에 OpenCode용 lit 워크플로 플러그인 LitOpenCode를 설치해줘.
1. node --version, npm --version, opencode --version(또는 opencode2 --version)으로 Node.js, npm, OpenCode가 설치돼 있는지 확인해. 하나라도 없으면 멈추고 알려줘.
2. 미리 보기. 이 명령을 실행해: npm exec --yes --package @litfamily/litopencode@latest -- litopencode install --dry-run --round
   무엇이 바뀌는지 보여줘. JSON만 출력하고 아무것도 쓰지 않아.
3. 기본값을 모두 그대로 쓸지, 바꿀 것이 있는지 나한테 물어봐:
   리드 모델: OpenAI의 gpt-6.3-astra (--provider <openai|xai> --model <id> 또는 --model <provider/id>), 추론 강도 xhigh (--effort <e>).
   헬퍼 모델: OpenAI의 gpt-6-luna (--model과 함께 --subagent-model <provider/id>), 추론 강도 max (--subagent-effort <e>).
   권한: Safe (--permission-mode <safe|balanced|yolo>). AGENTS.md의 LitFamily 블록: 예 (--no-agent-file).
   플래그가 없어서 나중에 내가 고르는 것: 모델 경로는 채팅의 /lit-model, 출력 스타일(None)은 내 터미널에서 실행하는 install.
   아이콘 글꼴: --round는 아이콘 글꼴이 없을 때만 SymbolsNerdFontMono-Regular.ttf를 ~/Library/Fonts(macOS)나 ~/.local/share/fonts(Linux)에 넣어.
   눈에 보이는 화면: 입력창 아래 LIT 카드와 사이드바의 LIT 패널. 둘 다 기본으로 켜져 있어.
4. 내가 좋다고 할 때까지 기다려. npm 패키지 @litfamily/litopencode만 쓰고, 다른 출처를 더하지 말고, OpenCode 설정을 손으로 고치지 말고, 훅, 신뢰, 로그인 승인은 나한테 맡겨.
5. 설치. 내가 바꾼 답의 플래그를 끝에 붙여서 실행해: npm exec --yes --package @litfamily/litopencode@latest -- litopencode install --yes --round
   나중에 업데이트할 때도 같은 줄을 다시 실행하면 돼.
6. 점검. 이 명령을 실행해: npm exec --yes --package @litfamily/litopencode@latest -- litopencode doctor
   install.ok, install.plugin.ok, install.nativeSkills.ok가 true이고 설치가 ROUND_ENDS: 줄을 출력했으면 통과야. 경고가 있으면 그대로 옮겨줘.
   실패한 단계가 있으면 그 줄을 보여 주고 멈춰.
7. 이것을 보여 주고 양쪽 끝이 둥근지 물어봐:  LIT 
   둥글면 실행해: npm exec --yes --package @litfamily/litopencode@latest -- litopencode install --yes --glyphs round
   네모로 깨지면 같은 줄에 --glyphs square를 써. 그리고 터미널 글꼴을 Nerd Font 전체판으로 바꾸거나 Symbols Nerd Font Mono를 대체 글꼴로 넣어야 한다고 알려줘(iTerm2 Non-ASCII Font, VS Code fontFamily, kitty symbol_map. Terminal.app에는 대체 글꼴 설정이 없어).
   SSH나 휴대폰이면 그대로 둬. --glyphs auto로 되돌릴 수 있어.
8. 나만 할 수 있는 일을 알려줘: OpenCode를 다시 시작하기(1과 2 모두 끄고 켜기), Tab을 눌러 lit-loop 고르기, 모델 제공자 로그인, OpenCode가 묻는 승인.
```

</details>

### 첫 작업 보내기

OpenCode를 다시 시작하고 **Tab** 키를 눌러 **lit-loop**를 고르세요. 그다음 빈 폴더를 열고 이렇게 보냅니다.

```text
lit 외부 의존성 없이 index.html 하나로 할 일 목록을 만들고, 추가와 완료 표시를 확인한 뒤 다음 할 일을 남겨줘.
```

`🔥 LIT IGNITED` 문구와 시작된 워크플로 이름을 담은 알림이 6초 동안 뜹니다. 이 알림이 보이면 LitOpenCode가 프롬프트를 받은 것입니다. 설치 화면, 알림, 상태 점검, 잠긴 계획 에이전트 권한은 [화면 미리 보기](./docs/screens-Ko-KR.md)에서 미리 볼 수 있습니다.

작업이 끝나면 직접 열어 볼 `index.html`이 생기고, 무엇을 만들고 확인했는지가 `.litopencode/litgoal/`에 남습니다. 며칠 뒤 `/lit-adhd`를 입력하면 마지막으로 본 뒤 바뀐 것과 지금 할 일 하나를 짧은 카드로 보여 주고, `lit adhd recap`은 세션별로 다시 읽어 줍니다. 실제 작업은 OpenCode 안의 모델이 하고 모델도 실수를 하니, 답변에 통과했다고 나오면 파일을 직접 열어 확인하세요.

## 할 수 있는 일

경로마다 나중에 읽을 수 있는 기록이 남기 때문에, 일을 멈췄다가 다음 세션에서 이어 갈 수 있습니다.

| 입력 | 일어나는 일 |
| --- | --- |
| 요청 끝에 `lit`, 또는 `/lit` | 일을 정리하고, 계획하고, 만들고, 확인하고, 요약하는 순서로 진행합니다 |
| Tab을 눌러 `lit-plan` | 계획 에이전트가 체크리스트를 쓰고 명시적인 사용자 승인을 기다립니다. 파일 수정, 셸 실행, 위임은 할 수 없습니다 |
| `/start-work` | 승인한 계획을 한 조각씩 실행합니다. 자리를 떠도 묻지 않고 끝내며, 시작 전에 복원 지점을 저장하고 거절한 단계는 끝의 보고에 적어 줍니다([방법](./docs/guide-Ko-KR.md#자리를-비워도-끝나는-실행)) |
| `/review-work`, `/review-plan` | 다섯 가지 관점에서 변경 내용을 검토해 심각한 문제부터 알려 줍니다. `/review-plan`은 저장한 계획을 검토하고, 행마다 누가 맡는지도 살핍니다 |
| `handoff` 단독 입력, 또는 `/lit-handoff` | 다음 세션이 읽고 이어 갈 인수인계 파일을 남깁니다. 원하면 컨텍스트 창이 차기 전에 [자동 인수인계](#자동-인수인계)가 대신 써 줍니다 |
| `/lit-adhd` | 바뀐 것, 지금 할 일 하나, 그대로 입력할 말을 보여 줍니다. `lit adhd recap`은 세션별로 다시 읽어 줍니다(예전 `/lit-recap`도 같은 화면을 엽니다) |
| `/litresearch` | 여러 차례에 걸쳐 조사하고, 주장마다 출처와 아직 불확실한 점을 함께 남깁니다 |
| `/lit-humanizer` | 딱딱한 영어나 한국어 문장을 다시 씁니다. 사실관계와 글쓴이의 목소리, 꼭 필요한 한정 표현은 그대로 둡니다 |
| `/rules` | 저장소 규칙을 세션마다 한 번, 파일을 고칠 때 다시 읽어 옵니다 |

이 밖에도 디버깅, 리팩터링, 코드 정리, 커밋, 언어 서버, 화면 작업, 브라우저 자동화, 프로젝트 위키가 있습니다. 모든 스킬의 결과 그림은 [스킬 갤러리](./docs/skills-Ko-KR.md)에서 볼 수 있습니다.

## 만들 수 있는 것

LitOpenCode가 만드는 것은 대부분 일하는 동안 OpenCode 안에 나타납니다. 프롬프트 아래에서 작업을 따라가는 카드, 중요한 순간에 뜨는 토스트, 답마다 무슨 일이 일어나는지 알려 주는 질문, 그리고 스스로 거절한 단계를 끝에 적어 두는 보고입니다. 마지막 줄 앞까지의 그림은 모두 그 출력이며, 패키지에서 맥 한 대의 임시 홈과 임시 프로젝트로 뽑았고 주제는 꾸며 낸 csv-kit 작업입니다(lit adhd 카드는 꾸며 낸 payments-api 프로젝트를 따라갑니다).

먼저 설치 프로그램이 나옵니다. 마크와 밟을 다섯 단계를 그리고, 단계마다 체크 표시를 하고, 마지막에 다음 할 일을 알려 줍니다. OpenCode를 다시 시작하고, Tab을 누르고, lit-loop을 고르면 됩니다.

<table>
<tr><td width="50%" valign="top"><img src="./docs/assets/readme/showcase-install-banner.webp" width="400" alt="터미널에 뜬 설치 프로그램. 노을과 분홍색 격자 위의 LIT 마크, 버전, 3단계부터 쓰기가 시작되는 다섯 단계 계획 상자가 보입니다." /><br /><b>설치는 마크로 시작합니다</b><br /><sub>노을빛 LIT 마크, 버전, 밟을 다섯 단계입니다.</sub></td><td width="50%" valign="top"><img src="./docs/assets/readme/showcase-install-steps.webp" width="400" alt="체크 표시가 붙은 설치 다섯 단계와, Restart OpenCode, press Tab, choose lit-loop으로 끝나는 초록색 INSTALL READY 상자." /><br /><b>다섯 단계, 다섯 번의 체크</b><br /><sub>단계마다 한 일을 적고, 마지막 상자가 다음에 할 일을 알려 줍니다.</sub></td></tr>
</table>

요청을 `lit`으로 시작하면 토스트가 어떤 방식으로 시작했는지 알려 줍니다. 작업이 진행되면 목표 설정, 기준 통과, 작업 완료, 레인 시작 같은 관문마다 토스트가 더 뜹니다.

<img src="./docs/assets/readme/showcase-toast-ignition.webp" width="400" alt="LIT 마크와 LIT IGNITED, lit-loop 줄이 있는 OpenCode 토스트." />
<img src="./docs/assets/readme/showcase-toast-gates.webp" width="400" alt="토스트 다섯 개. 기준 세 개로 Goal set, 3개 중 1개를 통과한 C1 passed, 3개 중 3개를 마친 Complete, 레인 두 개가 시작된 Lane, 이전 작업을 알려 주는 안내가 보입니다." />

계획을 실행하기 전에 질문을 하나 던지고, 답마다 무슨 일이 일어나는지 말해 줍니다. 목표의 검사 조건도 그대로 적혀 있어서 "끝났다"가 무엇을 뜻하는지 알 수 있습니다.

<img src="./docs/assets/readme/showcase-goal-question.webp" width="800" alt="계획 승인 질문. Approve plan and start work? (yes / yes goal / no), 목표의 검사 조건, 답마다 무엇을 하는지 적은 한 줄씩이 보입니다." />

일하는 동안 프롬프트 아래에 LIT 카드가 있습니다. 단계 지도, 지금 하는 작업과 다음 작업, 나란히 도는 레인, 컨텍스트 창과 요금제 사용량 창(5h, 1w)이 얼마나 찼는지, 글자 뒤의 노을을 보여 줍니다. 실행이 사용자를 기다리면 카드가 호박색으로 바뀝니다.

<img src="./docs/assets/readme/showcase-card-lanes.webp" width="800" alt="실행 중간의 LIT 카드. 작업 단계에 있는 단계 지도, 다음 작업이 적힌 3개 중 1번째 작업, 나란히 도는 레인 세 개, 컨텍스트 창과 요금제 사용량 창, 노을이 보입니다." />
<img src="./docs/assets/readme/showcase-card-loop.webp" width="800" alt="기준 3개 중 1번째에 있는 lit-loop의 LIT 카드. 다음 기준이 적혀 있습니다." />
<img src="./docs/assets/readme/showcase-card-turn.webp" width="800" alt="호박색으로 바뀌어 YOUR TURN이라고 적힌 LIT 카드. 사용자의 답을 기다린다고 알려 줍니다." />

자리를 비워도 실행은 묻지 않고 끝납니다. `start-work <계획>`을 입력하면 LitOpenCode가 먼저 파일의 복원 지점을 저장하고, 로컬 단계는 모두 실행하며, 짧은 목록만 거절합니다. 푸시, 배포, 태그, 버전 올리기, 리셋, 계획의 `Run charter` 밖 커밋, 비밀 파일이나 설정 파일, 프로젝트 밖에 쓰기, 내려받은 것을 바로 셸에 넘기기, 관리자 권한을 요구하는 명령입니다. 계획의 검사 조건이 실행을 끝내고, 보고 하나가 한 일, 거절한 일, 복원 방법을 알려 줍니다. `litopencode start-work restore <work-id>`는 파일을 시작 때 모습으로 되돌리고, `--exact`를 붙이면 실행이 만든 파일도 지웁니다. 복원 지점을 저장할 수 없으면(git이 없거나 프로젝트가 500MB를 넘을 때) 실행은 대신 묻습니다. 늘 묻게 하려면 `litopencode autonomy ask`를 실행하세요. `litopencode autonomy zero-touch`는 다시 묻지 않는 쪽으로 돌려 놓고, `litopencode autonomy`는 현재 설정을 보여 줍니다. 묻는 실행(에이전트가 스스로 시작한 실행도 여기에 해당합니다)에서는 프로젝트 밖에 닿는 단계가 끝에 받은 편지함 하나에 모이고, 단계마다 전체 명령과 그 단계를 처리할 답이 적혀 있습니다. 다음 그림이 그 편지함입니다.

<img src="./docs/assets/readme/showcase-inbox.webp" width="800" alt="묻는 실행이 끝난 뒤의 받은 편지함. 보류된 단계 네 개(npm version patch, git tag, npm publish, git push)와 lit approve x, lit deny, lit skip-row, lit pause 답이 보입니다." /> <img src="./docs/assets/readme/showcase-end-report.webp" width="800" alt="묻지 않는 실행의 끝 보고서. 행 네 개 중 세 개는 끝났고 게시 행은 막혔으며, 단계 네 개(npm version patch, git tag, npm publish, git push)는 실행되지 않고 건너뛰었습니다. 복원 명령 litopencode start-work restore 2026-10-13-quoted-commas가 있고, 답을 기다리는 것은 없습니다." />
<img src="./docs/assets/readme/showcase-card-done.webp" width="800" alt="COMPLETE 상태의 LIT 카드. 기준 3개 중 3개를 마쳤고 노을은 어두워졌습니다." />

쉬었다가 돌아오면 `lit adhd`가 대여섯 줄로 답합니다. 바뀐 것, 지금 할 일 하나, 입력할 말입니다. 기본은 한국어이고, `--en`이나 "in English"를 붙이면 영어로 답합니다.

<img src="./docs/assets/readme/showcase-adhd-ko.webp" width="400" alt="한국어로 나온 lit adhd 카드. 09:10 이후 한 건 끝났고 한 건이 기다리며, 지금 할 일은 Refund webhook retries 세션의 질문에 답하기입니다. 입력할 말은 없고 그 세션에서 직접 답합니다." />

발표자료, 워드 문서, 도면, 화면 페이지는 확장 모음 [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills)에서 만듭니다. 아래 세 그림은 그 모음으로 만들었고, 가상의 하이드레이트 실험실 예시 값을 썼습니다. 모음을 추가하는 방법은 [확장 스킬](#확장-스킬)에 있습니다.

<table>
<tr><td width="33%" valign="top"><img src="./docs/assets/readme/showcase-deck.webp" width="260" alt="하이드레이트 장치를 다룬 computational-brutalism 스타일 9장 발표자료의 모음 그림. 어두운 표지, KPI 행, 세 번의 실험의 압력 강하를 그린 네이티브 선 그래프, 결과 표, 두 단 비교, 번호 붙은 네 단계, 어두운 질문 슬라이드, 승인 상자, 부록이 보입니다." /><br /><b>lit-pptx</b> · 9장, computational brutalism</td><td width="33%" valign="top"><img src="./docs/assets/readme/showcase-ui.webp" width="260" alt="하이드레이트 장치의 실험 모니터 화면. 옆 메뉴, 반응기 압력과 액체 온도, 기체 흡수량, 유도 시간을 보여 주는 숫자 카드 네 장, 30분에 유도 표시가 있는 압력 강하 선 그래프, 색 점으로 상태를 나타낸 경보 목록, 제어 루프 패널이 있습니다." /><br /><b>frontend-ui-ux</b> · 실험 모니터 화면</td><td width="33%" valign="top"><img src="./docs/assets/readme/showcase-pid.webp" width="260" alt="CO2 하이드레이트 생성 장치의 A3 P&amp;ID. 가스 실린더에서 레귤레이터, 필터, 질량 유량 제어기, 밸브를 거쳐 재킷 교반 반응기로 들어가는 라인, 물 탱크와 공급 펌프, 온도 제어기가 붙은 글리콜 칠러 루프, 후드 배기로 가는 배압 벤트와 안전밸브, ISA 계기 기호, 범례, 표제란이 있습니다." /><br /><b>lit-schematic</b> · A3 한 장짜리 P&amp;ID</td></tr>
</table>

## 확장 스킬

계획, 구현, 검토, 조사, 인수인계를 비롯해 이 문서의 나머지 기능은 LitOpenCode만으로 동작합니다. 파일을 만드는 스킬(발표자료, 워드 문서, 개념도, 장치 도면, 학술지 그림, 화면과 화면 점검, 영상과 README 커버)은 확장 모음 [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills)에 있습니다. 쓰는 것만 설치하면 되고, 그만큼 LitOpenCode는 가벼워집니다.

설치하기 전에는 스킬마다 같은 이름의 작은 안내 폴더가 남아 있습니다. `lit`으로 발표자료를 부탁하면 안내 폴더가 스킬이 옮겨 간 곳을 알리고 예/아니오를 한 번 묻습니다. 예라고 하면 스킬을 직접 설치한 뒤 부탁한 일을 이어 갑니다([목록](./docs/skills-Ko-KR.md#wjgoarxiv-skills로-옮긴-스킬)). `litopencode install`의 끝과 터미널에서 실행한 `litopencode update`의 끝에서도 같은 방식으로 한 번 묻습니다(Enter는 아니오이고, 아니오는 기억합니다). 터미널이 없는 실행은 한 줄만 출력하고, 그다음 첫 세션에서 한 번 묻습니다.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./docs/assets/readme/core-extensions.ko.dark.png" /><source media="(prefers-color-scheme: light)" srcset="./docs/assets/readme/core-extensions.ko.light.png" /><img src="./docs/assets/readme/core-extensions.ko.light.png" width="900" alt="왼쪽은 litopencode install이 설치하는 LitOpenCode 핵심 스킬 41개로, 계획하고 만들기, 검토하고 고치기, 기억하고 이어 가기, 조사하고 쓰기, 코드 도구로 묶여 있고 전체 목록은 docs/skills.md에 있습니다. 가운데는 발표자료, 문서, 표, 그림, 디자인, 영상·커버를 맡던 스킬의 같은 이름 안내 폴더 열 개입니다. 오른쪽은 wjgoarxiv-skills 확장 모음으로, 묶음마다 variants/litopencode 복사본이 안내 폴더 자리를 대신합니다. 아래에는 --yes 전까지는 출력만 하는 litopencode extensions 명령(list, check, install, update, remove, prune-backups)과, install이 스킬 하나에 하는 네 가지 일, 곧 같은 이름 사본 확인, 예전 폴더를 extension-backups로 통째로 옮기기, OpenCode용 복사본 넣기, 설치 기록 남기기가 있습니다." /></picture></p>

설치는 LitOpenCode에 맡겨도 됩니다. 무언가 바꾸는 명령은 할 일을 출력한 다음, 터미널에서는 `Install now? [y/N]`을 묻습니다(`update`와 `remove`는 `Update now?`, `Remove now?`이며 Enter는 아니오입니다). `--yes`를 붙이면 묻지 않고 실행하고, `--dry-run`, CI, 파이프로 받은 실행은 묻지 않습니다. 모음은 git으로 자기 캐시에 받아 오거나 `--from <clone>`으로 준 폴더를 쓰며, 전역 설치가 아니라면 앞에 `npm exec --package @litfamily/litopencode@latest --`를 붙입니다.

| 명령 | 하는 일 |
| --- | --- |
| `litopencode extensions list` | 열 스킬이 설치됐는지, 아직 안내 폴더인지, 직접 넣은 폴더인지 보여 줍니다 |
| `litopencode extensions install lit-docx` | OpenCode의 다른 스킬 폴더에 같은 이름이 있으면 그 경로를 알리고 멈춥니다 |
| `update`, `check`, `prune-backups` | 같은 방식으로 동작합니다 |
| `remove` | 설치 기록이 있는 폴더만 옮깁니다 |

같은 이름 앞에서 멈추는 이유는 LitOpenCode가 그 폴더들을 건드리지 않기 때문입니다. `--yes`를 붙이면 안내 폴더를 통째로 `~/.config/opencode/extension-backups/` 아래 날짜 폴더로 옮기며, OpenCode는 그 폴더를 읽지 않고 지워지는 것도 없습니다. 그다음 모음의 OpenCode용 복사본을 넣고 그 안에 작은 설치 기록을 남깁니다.

열 개는 `lit-pptx`(발표자료), `lit-docx`(문서), `lit-xlsx`(엑셀 시트), `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization`(그림), `frontend-ui-ux`, `visual-qa`(디자인), `lit-typographic-motion`, `readme-studio`(영상·커버)입니다. 1.0.43 이하에서 업데이트하나요? 업데이트가 무엇을 백업하고 예전 버전이 무엇을 남기는지는 [사용 안내](./docs/guide-Ko-KR.md#1043-이하에서-업데이트하기)에 있습니다.

설치한 뒤에는 새 세션을 열고, 영상 스킬은 처음 한 번 `node ~/.config/opencode/skills/lit-typographic-motion/runtime.mjs install`을 실행하세요. `litopencode install`은 직접 넣은 복사본을 덮어쓰지 않습니다. `litopencode doctor`는 그 복사본을 보존된 스킬로 표시하고, `EXTENSIONS` 줄에 `litopencode extensions check` 결과를 요약합니다.

<details>
<summary>확장 스킬 손으로 설치하기</summary>

모음을 한 번 내려받고 스킬마다 아래 네 줄을 실행합니다. 첫 줄은 같은 이름의 폴더를 보여 주기만 하고, 나머지 세 줄이 옮겨 두기, 복사, 설치 기록을 맡습니다. 업데이트할 때는 네 줄을 다시 실행하고, 빼고 싶을 때는 둘째 줄만 실행하세요. `XDG_CONFIG_HOME`을 설정했다면 `~/.config/opencode/` 대신 `$XDG_CONFIG_HOME/opencode/`를 씁니다.

```sh
ls -d ~/.config/opencode/skills/<skill> ~/.agents/skills/<skill> ~/.claude/skills/<skill> 2>/dev/null
d=~/.config/opencode/extension-backups/$(date +%Y%m%d-%H%M%S); [ ! -e ~/.config/opencode/skills/<skill> ] || { mkdir -p "$d" && mv ~/.config/opencode/skills/<skill> "$d/"; }
mkdir -p ~/.config/opencode/skills && cp -R "<path to your wjgoarxiv-skills clone>/variants/litopencode/<skill>" ~/.config/opencode/skills/<skill>
printf '{"id":"%s","source":"%s","variant":"litopencode","installed_at":"%s"}\n' <skill> "<path to your wjgoarxiv-skills clone>/variants/litopencode/<skill>" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > ~/.config/opencode/skills/<skill>/.litfamily-extension.json
```

</details>

## LIT 상태 카드

LitOpenCode를 설치하면 OpenCode 세션 화면 맨 아래에 작은 카드가 붙습니다. 카드는 세션 내내 그 자리에서 지금 어느 단계인지, 무엇이 돌고 있는지, 어떤 스킬을 쓰는지 보여 줍니다. 아래 테두리에는 컨텍스트 창이 얼마나 찼는지와 지금 git 브랜치가 나옵니다. 어두운 테마에 트루컬러나 256색 터미널이고 폭이 74칸 이상이면 카드가 큰 모습으로 그려지고 노을이 깔립니다. 쉴 때는 대여섯 줄이고, 도구와 하위 에이전트가 도는 동안 늘어났다가(최대 아홉 줄) 끝나면 다시 줄어듭니다. 터미널이 그릴 수 있으면 알약과 막대의 끝이 둥글어집니다. 테두리가 분홍에서 하늘색으로 빛나고, 글자가 없는 빈자리에서 해가 바다에 잠깁니다. 에이전트가 일하는 동안에는 바다가 흐르고 별이 반짝이며 가끔 별똥별이 지나갑니다. 차례가 끝나면 모두 어두워지고 멈춥니다. 창이 24줄 이상이면 해는 세 줄 높이로 서고, 더 낮은 창에서는 여분의 빈 줄부터 뺍니다. 글자가 있는 칸은 건드리지 않습니다. 다른 터미널이나 테마, 좁은 창에서는 장식 없는 카드가 나오고, 이 카드는 여러 작업이 나란히 돌 때가 아니면 늘 네 줄입니다. 창이 42칸보다 좁으면 깔끔한 한 줄로 줄어듭니다. 내 터미널이 어느 모습을 받는지와 그 이유는 `litopencode doctor`의 `HUD:` 한 줄에 나옵니다.

**대기.** 첫 `lit` 프롬프트를 보내기 전에는 제목에 `🔥 LIT · ready`가, 오른쪽 끝에 `IDLE ○`이 보이고, 작업 흐름 지도는 흐리며, 카드가 어떻게 시작하면 되는지 알려 줍니다.

<p align="center"><img src="./docs/assets/readme/status-card-idle.webp" width="760" alt="lit 프롬프트를 보내기 전 OpenCode의 LIT 상태 카드. 위 테두리 왼쪽에는 둥근 알약 모양 LIT 배지와 🔥 LIT · ready가, 오른쪽에는 IDLE ○이 적혀 있다. 첫 줄에는 흐린 작업 흐름 지도 interview · ── plan · ── work · ── review · ── done ·이, 둘째 줄에는 └ add lit to a prompt to start가 있고, 아래 테두리에는 ctx 4%와 짧은 둥근 막대, ⎇ main이 보인다. 글자 옆으로는 별 몇 개 아래 어두운 세 줄짜리 해가 멈춘 바다에 잠겨 있다." /></p>

**작업 중.** `lit`을 붙인 프롬프트를 보내면 카드가 깨어납니다. 제목에 워크플로 이름과 지금 단계가 나오고, 지도는 그 단계를 개수와 함께 밝힙니다. 이 lit-loop 목표는 기준 세 개 중 하나를 통과해 둘째 줄에 `criterion 1/3`과 끝난 몫을 그린 막대, 다음 기준이 나오고, 지도에서 건너뛴 단계에는 `–`가 붙습니다. 도는 도구의 이름과 걸린 시간은 오른쪽 끝에 있습니다. 여기서는 하위 에이전트 둘이 일하고 있어 저마다 한 줄씩 차지합니다.

<p align="center"><img src="./docs/assets/readme/status-card-working.webp" width="760" alt="lit-loop 요청이 진행 중인 LIT 상태 카드. 위 테두리에 🔥 LIT · lit-loop과 오른쪽 CRITERION ●이 적혀 있고, 하늘색에서 파랑과 자색을 거쳐 물드는 둥근 분홍색 LIT 배지가 눈에 띈다. 첫 줄에는 작업 흐름 지도 interview – ━━ plan – ━━ CRITERION ── review · ── done ·이 있고 지금 단계는 라벤더색에서 하늘색으로 물든 둥근 알약으로 보이며, 오른쪽 끝에 2 lanes 0m이 있다. 둘째 줄에는 └ criterion 1/3과 3분의 1쯤 찬 둥근 막대, next ▸ C2 the default greeting is unchanged, 오른쪽 끝에 지금 하는 일 ⠏ bash · 0:09가 있다. 셋째 줄은 lit-loop 작업으로 초록 막대와 1/3 running이 보인다. 그 아래 2 lanes in parallel에는 1분이 안 되게 일하는 중인 explore와 test-writer가 가는 선과 함께 있고, 그 옆으로 어두운 틈이 난 하늘색, 파랑, 자색 세 줄짜리 해가 별 몇 개 아래 빛나는 바다에 잠긴다. 마지막 줄은 skills lit-loop이고 lit-loop이 밝은 하늘색 칩이다. 테두리는 분홍에서 하늘색으로 빛난다. 아래 테두리에는 ctx 4%와 짧은 둥근 막대, ⎇ main이 보인다." /></p>

**가라앉음.** 차례가 끝나면 제목이 `IDLE ○`로 바뀌고, 밝게 켜진 단계가 없어지며, 카드가 쉬는 높이로 돌아옵니다. 끝난 하위 에이전트는 1분 안에 카드에서 빠집니다. 다음 프롬프트를 보내면 카드가 다시 깨어납니다.

<p align="center"><img src="./docs/assets/readme/status-card-recent.webp" width="760" alt="차례가 끝난 뒤의 LIT 상태 카드. 제목은 🔥 LIT · lit-loop과 IDLE ○이다. 지도 interview – ━━ plan – ━━ criterion · ── review · ── done ·에는 밝게 켜진 단계가 없고, 둘째 줄의 └ criterion 1/3과 막대는 그대로이며, next ▸ C2 the default greeting is unchanged가 다음 기준을 알려 준다. lit-loop 칩은 이제 회색이고, explore와 test-writer 줄에는 가득 찬 초록 선과 done이 있으며, 해와 바다와 테두리도 어둡다. 아래 테두리에는 ctx 6%와 짧은 둥근 막대, ⎇ main이 보인다." /></p>

카드는 기본으로 켜져 있고, OpenCode `tui.json`의 LitOpenCode 항목에 다음 옵션을 줄 수 있습니다.

| 옵션 | 하는 일 |
| --- | --- |
| `{ "band": false }` | 화면 아래를 비워 둡니다 |
| `{ "band": { "card": true } }` | 목표, 다음 할 일, 경고를 담은 카드를 하나 더 아래에 붙입니다 |
| `{ "notify": true }` | 미션이 끝나면 데스크톱 알림과 소리로 알려 줍니다 |

노을은 두고 움직임만 멈추려면 `{ "motion": false }`를 넣으세요. 둥근 끝이 네모난 상자로 깨져 보이면 `litopencode install --yes --glyphs square`를 실행하거나, 한 터미널에서만 바꾸려면 `LITOPENCODE_GLYPHS=basic`을 설정하세요. `notify`는 직접 넣기 전에는 꺼져 있고, OpenCode 자체 설정 `"attention": { "enabled": true }`도 켜져 있어야 동작합니다. 지도와 스킬 칩이 어떻게 세는지는 [사용 안내](./docs/guide-Ko-KR.md#lit-상태-카드)에, 카드의 각 부분은 [레퍼런스](./docs/reference-Ko-KR.md#tui-미션-패널)에 자세히 있습니다. 설치 프로그램, `litopencode doctor`, `litopencode --help`는 신스웨이브 LIT 마크로 시작합니다. 어두운 테마에 트루컬러나 256색 터미널이면 사이드바 패널 제목에도 같은 색의 작은 그라데이션 ` 🔥 LIT ` 배지가 붙습니다. 그림이 제대로 보이기 어려운 환경에서는 더 단순하게 나옵니다. 색을 끄면 마크가 한 가지 색으로 그려지고, 파이프로 넘기거나 창이 좁거나 UTF-8을 쓰지 않는 터미널에서는 `LIT · opencode` 한 줄만 찍힙니다. 배지를 그릴 수 없을 때 패널은 원래 제목을 그대로 씁니다.

## OpenCode 2의 목표

OpenCode 2.2가 추가한 `/goal`은 평가자가 목표를 이뤘다고 볼 때까지 세션을 계속 돌려 줍니다. 이 버전에서 `lit loop`, `litwork`, `/start-work`로 일을 시작하면 LitOpenCode가 요청한 일에 이 프로젝트의 완료 조건을 붙여 목표를 대신 세웁니다. 완료 조건은 테스트 통과, 만지는 경로의 실제 실행, 임시 파일 정리, `.litopencode/litgoal/` 기록 닫기입니다. start-work 계획은 `goal: native` 줄이 있거나, 계획을 승인할 때 `yes goal`이라고 답하면 목표를 받습니다.

- **바뀔 때마다 한 줄.** LitOpenCode가 목표를 만들거나 다시 켜거나 지울 때마다 `LitOpenCode goal:`로 시작하는 한 줄을 보여 줍니다.
- **직접 세운 목표는 그대로.** 자기가 만든 목표만 다룹니다. 먼저 직접 `/goal`을 입력해 두었다면 "left yours alone"이라고 알리고 그대로 둔 채 일을 이어 갑니다.
- **만드는 일에만.** 계획, 조사, 검토 요청에는 목표를 세우지 않습니다.
- **양쪽이 동의해야 완료.** OpenCode의 평가자와 기록이 둘 다 동의해야 끝난 것으로 칩니다. 평가자는 끝났다는데 기록이 열려 있으면 완료 대신 충돌 한 줄이 나옵니다.
- **이전 호스트.** OpenCode 1과 2.2 이전 OpenCode 2에는 `/goal`이 없어서 지금까지처럼 기록이 일을 이어 갑니다. 목표가 왜 생기지 않았는지 알 수 있도록 `native-goal-unavailable`을 한 번 남깁니다.

## 자동 인수인계

대화가 길어지면 모델의 컨텍스트 창이 차고, 넘친 내용은 잊힙니다. 자동 인수인계는 그 전에 지금 자리를 저장하며, 처음부터 창의 70%에서 켜져 있고, 퍼센트를 바꾸거나 끌 수 있습니다. 아래 메시지 중 하나만 담아 보내면 LitOpenCode가 바뀐 설정을 답하고, 모델이 그 내용을 한두 문장으로 전해 줍니다.

| 메시지 | 하는 일 |
| --- | --- |
| `lit-handoff auto on 70` | 70%에서, 또는 70 자리에 넣은 숫자에서 켜고, 핸드오프를 저장한 뒤 `/compact`를 알려 줍니다. 압축까지 하려면 `compact`를 붙입니다(`lit-handoff auto on 70 compact`). `/lit-handoff auto on 70`을 실행해도 같습니다 |
| `lit-handoff auto status` | 지금 상태와 설정이 어디서 왔는지 알려 줍니다 |
| `lit-handoff auto off` | 기능을 끄면서 숫자는 기억해 두기 때문에, 나중에 숫자 없이 `lit-handoff auto on`만 보내도 그 숫자로 다시 켜집니다 |

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./docs/assets/readme/auto-handoff-settings-dark.webp" /><img src="./docs/assets/readme/auto-handoff-settings-light.webp" width="760" alt="OpenCode에서 보낸 채팅 메시지 세 개와 각각에 대한 LitOpenCode의 답. lit-handoff auto on 70: Auto-handoff is ON at 70%. When a conversation reaches 70% of the model's context window, LitOpenCode asks the model to save a handoff and reminds you to run /compact; it does not compact by itself. Use lit-handoff auto on 70 compact to compact as well. lit-handoff auto on 70 compact: Auto-handoff is ON at 70%. When a conversation reaches 70% of the model's context window, LitOpenCode asks the model to save a handoff, compacts the conversation, and loads the handoff back. lit-handoff auto status의 답은 이 압축 문장으로 시작하고 뒤에 The switch comes from the saved setting and the percent from the saved setting과 litopencode doctor 안내가 붙는다. lit-handoff auto off: Auto-handoff is OFF. The last percent, 70%, is kept for the next time you switch it on." /></picture></p>

1. 대화가 정한 퍼센트에 닿고 진행 중인 차례가 끝나면, LitOpenCode가 모델에게 인수인계를 써 달라고 부탁합니다.
2. 저장된 파일에는 그 메시지에 적힌 표시 줄이 있어야 하므로, 예전에 남은 인수인계 파일은 인정되지 않습니다.
3. 새 인수인계가 확인되면 플러그인이 직접 대화를 압축해 알림으로 알리고, 다음 차례에 인수인계의 앞부분을 모델 앞에 다시 놓습니다. `/compact`를 직접 입력할 일은 없습니다.

저장된 인수인계가 없으면 대화는 그대로 두고 알림으로 알려 줍니다. OpenCode가 압축을 받아 주지 않으면 `/compact`를 직접 실행하라는 알림이 뜹니다.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./docs/assets/readme/auto-handoff-compact-dark.webp" /><img src="./docs/assets/readme/auto-handoff-compact-light.webp" width="760" alt="대화가 70%에 닿았을 때 LitOpenCode가 보내는 메시지: Automatic handoff: this conversation has reached about 70% of the context window. Write the handoff now. 인수인계 제목 바로 아래에 Auto-handoff marker: ses_2b9f1c7a4e 2026-10-12T17:05:00.000Z 줄을 넣고, 파일 경로를 밝히는 한 문장으로 답하라고 요청한다. 그 아래 LitOpenCode auto-handoff라는 제목의 알림에 Handoff saved. Compacting the conversation now.가 적혀 있다." /></picture></p>

퍼센트는 OpenCode가 스스로 압축하는 지점보다 낮게 고르세요. 인수인계가 먼저 돌 틈이 있어야 하기 때문입니다. LitOpenCode가 설치하는 한도에서 그 지점은 90%이고, 고른 퍼센트가 그와 같거나 높으면 `litopencode doctor`가 경고하며, 프로젝트 폴더에서 실행하면 지금 설정과 그 출처(채팅, 설정 파일, OpenCode를 띄우는 환경)도 보여 줍니다.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./docs/assets/readme/auto-handoff-doctor-dark.webp" /><img src="./docs/assets/readme/auto-handoff-doctor-light.webp" width="694" alt="LITOPENCODE_AUTO_HANDOFF=1 LITOPENCODE_AUTO_HANDOFF_PERCENT=70 litopencode doctor 결과를 jq로 걸러 autoHandoff 블록 일부만 보여 주는 터미널 창. enabled true, percent 70, sources의 enabled env와 percent env, host의 autoCompaction true와 compactionPercent 90, 그리고 빈 warnings 목록이 나온다." /></picture></p>

환경 변수와 설정 파일로도 정할 수 있습니다. 단계별 설명과 그 두 방법은 [사용 안내](./docs/guide-Ko-KR.md#자동-인수인계)에, 모든 설정과 디스크에 남는 내용은 [레퍼런스](./docs/reference-Ko-KR.md#자동-인수인계)에 있습니다.

## 알아서 쓰는 스킬과 하위 에이전트

프롬프트를 `lit`으로 시작하면 LitOpenCode가 맞는 스킬을 고르고, 결과를 가르는 핵심 단계만 골라 모델에게 줍니다(디버깅, 리팩터링, 리뷰, 조사, 구조 검색, 휴머나이저, 크루서블에 있습니다). 모델은 첫 편집 전에 `Skills: debugging use`처럼 한 줄로 선택을 밝히거나, 이유를 달아 `skip`이라고 적습니다. 도우미는 요청 문장에서 읽은 일의 모양을 따릅니다. 저장소 전체를 읽는 일에는 탐색 하위 에이전트 하나를 둡니다. 이름을 댄 패키지처럼 서로 떨어진 단위에는 단위마다 하위 에이전트를 두고, 파일을 쓰는 쪽은 각자 git worktree에서 일합니다. 위험한 변경(보안, 데이터, 인증, 배포)에는 끝났다고 말하기 전에 새 검토 에이전트를 두며, 제한은 5분 안팎입니다. 비슷한 항목이 수십 개면 먼저 묻고 yes를 기다립니다. 그 밖의 일은 혼자 하므로 작은 작업이 쪼개지는 일은 없습니다. `litopencode why "<프롬프트>"`는 그 프롬프트가 받는 경로와 스킬 계획을 출력하고 아무것도 쓰지 않습니다. `lit` 없는 프롬프트에는 이 중 아무것도 붙지 않습니다.

## 동작 방식

OpenCode는 설정 파일에서 LitOpenCode를 플러그인으로 불러옵니다. 프롬프트나 명령을 보내면 플러그인이 알맞은 워크플로를 고르고 필요한 스킬을 모델에게 알려 주며, 도구와 훅이 일어난 일을 프로젝트에 적어 둡니다. `lit adhd recap`이나 다음 세션이 그 기록을 다시 읽고, 프롬프트 하나를 따라가는 설명은 [스킬과 명령](./docs/skills-Ko-KR.md#플러그인이-동작하는-방식)에 있습니다.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./docs/assets/readme/lit-route.ko.dark.png" /><source media="(prefers-color-scheme: light)" srcset="./docs/assets/readme/lit-route.ko.light.png" /><img src="./docs/assets/readme/lit-route.ko.light.png" width="900" alt="lit이나 /lit을 붙인 프롬프트가 활성화 훅에 닿으면 LIT IGNITED 토스트가 뜨고, 워크플로가 에이전트(lit-loop, lit-plan, lit-implement)에게 넘어갑니다. lit-plan은 파일을 고치거나 셸을 실행할 수 없습니다. 에이전트는 lit, litwork, start-work, review-work, wikify 도구를 부르고, 스킬은 ~/.config/opencode/skills에서 불러옵니다. 기록은 프로젝트의 .litopencode/litgoal/과 .litopencode/plans/에 남고, /lit-recap과 다음 세션이 다시 읽습니다. /review-work는 scope, tests, package, security, surface 다섯 레인에서 pass, fail, blocked 판정을 돌려줍니다. 아래 띠에는 같은 경로가 두 호스트에서 어떤 훅을 거치는지 나옵니다. OpenCode 1은 chat.message, command.execute.before, experimental.chat.system.transform, tool.execute.before/after를, OpenCode 2는 세션 훅 prompt, context, compaction과 도구 훅 execute.before/after, 권한 훅 evaluate를 씁니다." /></picture></p>

OpenCode 1과 OpenCode 2는 한 컴퓨터에 같이 있을 수 있고, 플러그인을 불러오는 방식이 다릅니다. `litopencode install`은 둘 다 실행하지 않고 `opencode`와 `opencode2` 뒤의 npm 패키지만 보고 어느 쪽이 있는지 알아낸 뒤, 호스트마다 맞는 길로 설치합니다. 호스트마다 설치가 무엇을 바꾸는지는 [사용 안내](./docs/guide-Ko-KR.md#설치)에 있습니다.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./docs/assets/readme/two-hosts.ko.dark.png" /><source media="(prefers-color-scheme: light)" srcset="./docs/assets/readme/two-hosts.ko.light.png" /><img src="./docs/assets/readme/two-hosts.ko.light.png" width="900" alt="litopencode install은 opencode와 opencode2 뒤의 npm 패키지를 읽어 호스트를 찾고, 어느 쪽도 실행하지 않습니다. 둘 다 있으면 둘 다 설치합니다. OpenCode 1 쪽은 opencode plugin --global로 플러그인을 등록한 뒤 tui.json에 TUI 항목을 더합니다. OpenCode 2 쪽은 호스트가 패키지를 받아 오므로 opencode plugin을 실행하지 않고, plugins 키와 cli.json의 중복 항목을 백업을 남기고 정리합니다. 두 길은 ~/.config/opencode라는 설정 폴더 하나에서 만납니다. 그 안에는 플러그인 항목 하나가 든 opencode.jsonc, command/<id>.md, skills/<id>/, 모델 경로를 담은 litopencode.json, 먼저 물어보고 넣는 AGENTS.md 표시 블록이 있고, permissions와 policies는 쓰지 않습니다. 아래 띠는 설치 뒤 달라 보이는 점을 비교합니다. OpenCode 1에서는 LIT IGNITED 표시가 답변에 나오고 토스트는 서버 플러그인이 띄우며 일은 기록이 이어 갑니다. OpenCode 2에서는 표시가 프롬프트 아래 한 줄로 나오고 토스트는 TUI 플러그인이 띄우며, 2.2부터는 lit loop와 /start-work가 /goal을 세웁니다."></picture></p>

공정 흐름도가 익숙하다면 같은 고리를 이렇게 읽을 수 있습니다. 요청은 왼쪽으로 들어오고, 계획 드럼의 계획은 `/start-work`를 거쳐 빌드 반응기로 가며, 반응기에서 나온 것은 모두 검토 탑을 지납니다. 조절기가 레인 판정을 읽어 분기 밸브를 움직이면 통과한 변경은 나가고 실패한 레인은 빌드로 돌아가며, 증거는 다음 세션의 `/lit-recap`이 꺼내 쓰는 기록 탱크에 쌓입니다.

<p align="center"><picture><source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="./docs/assets/readme/lit-plant.ko.dark.png" /><source media="(prefers-reduced-motion: reduce)" srcset="./docs/assets/readme/lit-plant.ko.png" /><source media="(prefers-color-scheme: dark)" srcset="./docs/assets/readme/lit-plant-loop.ko.dark.webp" /><source media="(prefers-color-scheme: light)" srcset="./docs/assets/readme/lit-plant-loop.ko.webp" /><img src="./docs/assets/readme/lit-plant-loop.ko.webp" width="900" alt="LitOpenCode를 공정 흐름도로 그린 그림입니다. lit 프롬프트가 활성화 훅으로 들어옵니다. 2번 흐름은 계획 드럼(lit-plan, edit·shell·subagent 막힘)으로 올라가고, 승인된 계획인 3번 흐름이 빌드 반응기(lit-loop)로 들어갑니다. 계획 없는 lit 작업은 4번 흐름으로 곧장 들어갑니다. 반응기는 검토 탑(/review-work, scope·tests·package·security·surface 다섯 레인)으로 이어집니다. 조절기 AIC-101이 레인 판정을 읽어 삼방 분기 밸브를 움직이고, 7번 흐름은 완료로 나가며 8번 흐름은 실패한 레인을 빌드로 돌려보냅니다. 증거 흐름 9번과 10번은 프로젝트의 .litopencode/ 폴더에 있는 기록 탱크로 가고, 11번 흐름이 기록을 /lit-recap으로 보냅니다. 아래에 스트림 표와 요청, 진행 중인 작업, 통과, 재작업, 증거, 레인 판정의 범례가 있습니다." /></picture></p>

## 점검, 업데이트, 제거

설치 직후나 무언가 이상할 때 `litopencode doctor`를 실행하세요. 플러그인과 스킬이 제대로 연결됐는지 알려 주고, 읽기만 할 뿐 아무것도 바꾸지 않습니다. LitOpenCode는 실행 상태를 `.litopencode/` 아래의 작은 잠금 폴더로 지킵니다. 잠금을 쥔 프로세스가 중간에 죽어도, 주인 기록이 없거나 주인 프로세스가 죽은 채로 30초가 지나면, 또는 잠금을 10분 넘게 쥐고 있으면 다음에 쓰려는 쪽이 알아서 넘겨받습니다. `lit cancel`도 이런 잠금에 막히지 않습니다. 그래도 잠금 때문에 막히면 오류에 잠금 폴더 경로와 그 잠금을 쥔 쪽(pid와 경과 시간, 또는 `no owner record`)이 나옵니다. 그 프로젝트의 OpenCode 세션을 모두 닫고 그 폴더를 지운 뒤 다시 시도하세요. 잠금 폴더 목록은 [사용 안내](./docs/guide-Ko-KR.md#문제-해결)에 있습니다.

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode doctor
```

LitOpenCode는 대화형으로 시작할 때와 install이나 doctor가 성공한 뒤에 새 버전을 확인합니다. 설치 명령을 다시 실행해도 업데이트되며, 손봐 둔 모델 경로 설정은 그대로 남습니다. 버전을 고정해 두고 업데이트 시점을 직접 정하고 싶다면 `--no-auto-update`를 붙이거나 `LITOPENCODE_NO_AUTO_UPDATE=1`을 설정하세요.

`litopencode update`는 npm을 확인하고 백업을 남기며 업데이트하고(`--dry-run`은 하려는 일만 보여 줍니다), `litopencode path`는 설치된 플러그인 폴더를 출력하며, `litopencode run -- <opencode 인자>`는 설치가 확인된 뒤 OpenCode를 시작합니다. `doctor`는 `OFFICIAL_BUILD:` 줄도 출력해 이 복사본이 공식 패키지인지 알려 줍니다. 모든 설정은 `litopencode config`(예: `litopencode config autonomy ask`) 하나로 다루고, `evidence`, `prune`, `sessions`, `invite`, `workflow-check`, `extensions prune-versions` 같은 나머지 명령은 [사용 안내](./docs/guide-Ko-KR.md#cli-명령과-설정)에 있습니다. 설치 프로그램 없이 플러그인만 쓰려면 `opencode.json`의 `plugin` 배열에 `"@litfamily/litopencode"`를 더하고 OpenCode를 다시 시작하세요. 경로는 하나만 고르세요. 두 방식으로 모두 등록하면 훅이 두 번 로드되고 doctor가 경고합니다(`DOUBLE_LOAD_WARNING`). 전역 설치(`npm install -g`)는 패키지를 내려받아 설치 명령 한 줄만 출력할 뿐 스스로 아무것도 설정하지 않습니다(기본 npm 실행에서는 보이지 않을 수 있습니다). 웹과 데스크톱 앱용 별도 판은 없고 앱에서는 테스트하지 않았습니다(doctor의 `appSurfaces` 문구와 같습니다). 옵션은 터미널의 `litopencode config`로 바꾸세요. 제거하려면 `litopencode uninstall --dry-run`으로 미리 보고 `litopencode uninstall`을 실행하세요. LitOpenCode 자신의 항목, `AGENTS.md` 블록, 바뀌지 않은 `--round` 아이콘 글꼴과 스킬을 지우고 사용자의 설정은 남깁니다. 각 단계의 설명과 다시 쓸 생각이라면 남겨 둘 파일은 [제거 상세 안내](./docs/guide-Ko-KR.md#제거)에 있습니다. 전역으로 설치했다면 다음 명령도 실행합니다.

```sh
npm uninstall -g @litfamily/litopencode
```

## 더 알아보기

- [사용 안내](./docs/guide-Ko-KR.md): 설치 옵션, 첫 작업과 계획을 세우는 작업, 자동 인수인계, 안전과 업데이트, 문제 해결, 완전한 제거 방법
- [스킬과 명령](./docs/skills-Ko-KR.md): 모든 경로와 스킬을 그림과 함께 정리하고, 문서·발표자료·디자인·브라우저 안내까지 담았습니다.
- [화면 미리 보기](./docs/screens-Ko-KR.md): 설치 화면, 상태 점검, 알림, 계획 에이전트가 어떻게 보이는지와 22초짜리 영상
- [워크플로 상세 안내](./docs/reference-Ko-KR.md): 모델, 권한, host 연결, 명령, 검증 방법. 영어판 [English reference](./docs/reference.md)에는 전체 스킬 목록과 규칙 엔진까지 있습니다.
- [마이그레이션 안내](./docs/migration.md) · [Changelog](./CHANGELOG.md) · [개인정보와 네트워크 동작](./docs/privacy.md) · [그림 자료와 라이선스](./docs/brand-Ko-KR.md) · [터미널 마크와 활성화 확인 문구](./docs/lit-mark.md)
- [출시 체크리스트](./docs/release-checklist.md): 메인테이너용입니다. 이 저장소에만 있고 npm 패키지에는 들어가지 않습니다.
- [LitFamily 허브](https://github.com/wjgoarxiv/litfamily): 같은 `lit` 워크플로를 Claude Code, Codex CLI, Hermes Agent, Grok Build, Muse Code, Antigravity CLI에서도 쓸 수 있습니다. 제품마다 따로 설치하고 따로 동작합니다.

## 기여와 라이선스

"어디까지 했더라?" 하며 보내던 아침을 LitOpenCode가 줄여 줬다면, GitHub 스타 하나나 친구에게 건네는 한 줄 소개(OpenCode 프롬프트에 `lit`만 붙이면 내일 세션이 오늘 멈춘 자리에서 이어집니다)가 다른 OpenCode 사용자가 이 프로젝트를 찾는 데 도움이 됩니다. 버그 제보와 풀 리퀘스트를 환영합니다. [기여 안내](./CONTRIBUTING.md)부터 읽어 주시고, [지원](./SUPPORT.md), [보안 제보](./SECURITY.md), [행동 규범](./CODE_OF_CONDUCT.md)도 함께 확인해 주세요.

MIT입니다. [LICENSE](./LICENSE)를 보세요. `lit-handoff`에 함께 들어 있는 참조 원본은 `vendor/` 아래에 자체 라이선스·출처 파일과 함께 있고, LitOpenCode 이름, 로고, 마스코트 그림은 [상표 정책](./TRADEMARK.md)을 따릅니다.

<details>
<summary>ASCII 로고 복사</summary>

```text
                             ▄▄▄▄
                   ▗███▌   ▗██████▖
 ▗▄▄▄▄▄          ▗▟████▌   ▝██████▘
 ▐█████        ▗▟██████▌    ▝▀▜█▀▘
 ▐█████      ▗▟███████▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄
 ▐█████    ▗▟█████████████████████████ ▐█▀
 ▐█████    ████████████████████████████▀
 ▐█████    ██▛▘   ▄ ▄▄▄▄▖▄▄▄▄▄▄▄▄▄▄▄▄▄▖
 ▐█████    ▀    ▄██ ████▌█████████████▌
 ▐█████       ▄████ ████▌█████████████▌
 ▐█████     ▄█████▛                                 litopencode
 ▐█████  ▗▟█████▀▘       ▄▄▄▄▄     ▗▖
 ▐█████ ▐█████▀          █████     ▐▛▀
 ▐█████ ▐███▀            █████
 ▐█████ ▐█▀              █████
 ▐█████ ▝                █████
 ▐█████▄▄▄▄▄▄▄▖          █████
 ▐███████████▛           █████
 ▐██████████▀            █████

```

</details>

아이콘: [Lucide](./docs/assets/readme/Lucide-LICENSE.txt). ASCII 글리프: [JetBrains Mono, OFL](./docs/assets/readme/JetBrainsMono-OFL.txt).
