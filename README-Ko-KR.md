<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="./docs/assets/cover-motion-still.webp" /><img src="./docs/assets/cover-motion.webp" width="100%" alt="LitFamily 모션 커버: 노을빛 터미널 화면입니다. LitOpenCode의 모서리가 둥근 카드가 단계 지도, 작업 게이지, 스킬 알약, 레인, 컨텍스트 게이지와 함께 화면을 두르고, 가운데는 픽셀 글자 LITFAMILY와 줄무늬 해가 채우며, 여덟 제품 이름 줄에서 LITOPENCODE가 켜지고, 아래에서는 /lit-loop 프롬프트가 기다립니다." /></picture></p>

<h1 align="center">LitOpenCode</h1>
<p align="center"><strong>Keep the work lit.</strong></p>
<p align="center">LitOpenCode는 OpenCode에 붙여 쓰는 추가 기능입니다. 긴 대화가 차오르면 에이전트가 인수인계 메모를 저장하고, 그 메모를 읽고 이어서 일합니다. 요청 앞에 lit을 붙이면 에이전트가 "다 됐어요"라고 말하기 전에 자기 작업을 직접 테스트합니다.</p>

## 설치

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode install
```

아무 터미널에서나 한 번만 실행하세요. Node.js와 npm, 그리고 모델 제공자를 설정해 둔 [OpenCode](https://opencode.ai)가 필요합니다. OpenCode 1(1.18.29 이상)과 OpenCode 2는 하나만 있어도 되고, 나란히 두어도 됩니다.

- **먼저 보기:** `npm exec --package @litfamily/litopencode@latest -- litopencode install --dry-run`은 바뀔 내용을 모두 보여 주기만 하고 아무것도 바꾸지 않습니다.
- **빼기:** `npm exec --package @litfamily/litopencode@latest -- litopencode uninstall`은 LitOpenCode가 넣은 것을 지우고 내 설정은 남깁니다.

**그다음 할 일:**

1. 질문에 답하세요. Enter는 표시된 답을 고릅니다. 표시된 모델은 OpenAI 것이니, 다른 곳을 쓴다면 내 제공자를 고르세요. 추가 항목 두 가지는 Enter가 **아니오**입니다. 하나는 스킬 모음이고, 다른 하나는 Tern 터미널에 넣는 대화 목록인데 이 컴퓨터에 Tern이 있을 때만 묻습니다. Enter로 넘기면 자동 인수인계는 40%에서 시작하고, OpenCode의 전역 `AGENTS.md`에 짧은 LitFamily 블록이 들어갑니다. 아이콘 글꼴이 없으면 작은 글꼴 하나를 묻지 않고 넣습니다(macOS와 Linux).
2. OpenCode를 끄고 다시 시작하세요. 그래야 플러그인이 올라옵니다. 따로 승인할 것은 없습니다.
3. 프로젝트를 여세요. OpenCode는 `lit-loop` 에이전트로 시작합니다. 다른 에이전트가 보이면 `lit-loop`가 나올 때까지 **Tab**을 누르세요. 그리고 다음 요청 앞에 `lit`을 붙이세요.

[설치 옵션 전체](./docs/guide-Ko-KR.md#설치-옵션) · [모델 고르기](./docs/guide-Ko-KR.md#모델-고르기) · [설치 프로그램 없이 쓰는 방법](./docs/guide-Ko-KR.md#설치-프로그램-없이-플러그인만)

코딩 에이전트에게 맡겨도 됩니다. 아래 글을 붙여 넣으면 무엇이 바뀌는지 먼저 보여 주고, 내가 좋다고 할 때까지 기다립니다.

<details>
<summary>코딩 에이전트에게 줄 설치 프롬프트</summary>

통째로 복사하세요. `litopencode install --agent`도 같은 순서를 영어로 보여 줍니다.

```text
이 컴퓨터에 OpenCode용 lit 워크플로 플러그인 LitOpenCode를 설치해줘.
1. node --version, npm --version, opencode --version(또는 opencode2 --version)으로 Node.js, npm, OpenCode가 설치돼 있는지 확인해. 하나라도 없으면 멈추고 알려줘.
2. 미리 보기. 이 명령을 실행해: npm exec --yes --package @litfamily/litopencode@latest -- litopencode install --dry-run
   무엇이 바뀌는지 보여줘. JSON만 출력하고 아무것도 쓰지 않아.
3. 기본값을 모두 그대로 쓸지, 바꿀 것이 있는지 나한테 물어봐:
   리드 모델: OpenAI의 gpt-6.3-astra (--provider <openai|xai> --model <id> 또는 --model <provider/id>), 추론 강도 xhigh (--effort <e>).
   헬퍼 모델: OpenAI의 gpt-6-luna (--model과 함께 --subagent-model <provider/id>), 추론 강도 max (--subagent-effort <e>).
   권한: Safe (--permission-mode <safe|balanced|yolo>). AGENTS.md의 LitFamily 블록: 예 (--no-agent-file).
   자동 인수인계: 컨텍스트 창의 40%에서 인수인계 메모를 씀 (--auto-handoff <10-95|off>).
   플래그가 없어서 나중에 내가 고르는 것: 모델 경로는 채팅의 /lit-model, 출력 스타일(None)은 내 터미널에서 실행하는 install.
   아이콘 글꼴: 설치와 업데이트가 아이콘 글꼴이 없을 때만 SymbolsNerdFontMono-Regular.ttf를 ~/Library/Fonts(macOS)나 ~/.local/share/fonts(Linux)에 알아서 넣어.
   눈에 보이는 화면: 입력창 아래 LIT 카드와 사이드바의 LIT 패널. 둘 다 기본으로 켜져 있어.
   확장 모음: 아니오. 발표자료, 문서, 통합 문서, 그림, 웹 화면, 커버와 영상, 3D 장면을 만드는 스킬 17개를 github.com/wjgoarxiv/wjgoarxiv-skills에서 가져와(3D 장면을 렌더링하려면 모음이 설치하지 않는 Blender가 필요해). 대답이 없거나 기본값을 모두 그대로 쓰겠다고 하면 아니오야. 아무것도 설치하지 말고 더는 말하지 마. 설치의 --yes는 모음에 대한 예가 아니야.
4. 내가 좋다고 할 때까지 기다려. npm 패키지 @litfamily/litopencode만 쓰고, 다른 출처를 더하지 말고(내가 분명히 예라고 한 확장 모음만 예외야), OpenCode 설정을 손으로 고치지 말고, 훅, 신뢰, 로그인 승인은 나한테 맡겨.
5. 설치. 내가 바꾼 답의 플래그를 끝에 붙여서 실행해: npm exec --yes --package @litfamily/litopencode@latest -- litopencode install --yes
   나중에 업데이트할 때도 같은 줄을 다시 실행하면 돼.
   확장 모음에 내가 예라고 했을 때만, 그리고 위 설치가 끝난 뒤에만 한 번 실행해: npm exec --yes --package @litfamily/litopencode@latest -- litopencode extensions install --all --yes
6. 점검. 이 명령을 실행해: npm exec --yes --package @litfamily/litopencode@latest -- litopencode doctor
   install.ok, install.plugin.ok, install.nativeSkills.ok가 true이고 설치가 ROUND_ENDS: 줄을 출력했으면 통과야. 경고가 있으면 그대로 옮겨줘.
   실패한 단계가 있으면 그 줄을 보여 주고 멈춰.
7. 이것을 보여 주고 양쪽 끝이 둥근지 물어봐:  LIT 
   둥글면 할 일이 없어.
   네모로 깨지면 터미널 글꼴을 Nerd Font 전체판으로 바꾸거나 Symbols Nerd Font Mono를 대체 글꼴로 넣어야 한다고 알려주고(iTerm2 Non-ASCII Font, VS Code fontFamily, kitty symbol_map. Terminal.app에는 대체 글꼴 설정이 없어) 다시 물어봐.
   SSH나 휴대폰이면 그대로 둬.
8. 나만 할 수 있는 일을 알려줘: OpenCode를 다시 시작하기(1과 2 모두 끄고 켜기), Tab을 눌러 lit-loop 고르기, 모델 제공자 로그인, OpenCode가 묻는 승인.
```

</details>

<p align="center">
<a href="https://www.npmjs.com/package/@litfamily/litopencode"><img src="./docs/assets/readme/badge-version.svg" alt="1.1.28" /></a>
<a href="https://www.npmjs.com/package/@litfamily/litopencode"><img src="https://img.shields.io/npm/dm/@litfamily/litopencode?label=downloads&color=D7F75B" alt="월간 npm 다운로드 수" /></a>
<a href="./LICENSE"><img src="./docs/assets/readme/badge-license.svg" alt="MIT 라이선스" /></a>
<a href="https://github.com/wjgoarxiv/litopencode"><img src="https://img.shields.io/github/stars/wjgoarxiv/litopencode?style=social" alt="GitHub 스타" /></a>
</p>

<p align="center">
<a href="#설치">설치</a> &nbsp; <a href="#빠르게-시작하기">빠르게 시작하기</a> &nbsp; <a href="./docs/guide-Ko-KR.md"><img src="./docs/assets/readme/lucide-book-open.svg" width="16" alt="" /> 사용 안내</a> &nbsp; <a href="./docs/screens-Ko-KR.md"><img src="./docs/assets/readme/lucide-play.svg" width="16" alt="" /> 화면</a> &nbsp; <a href="./docs/skills-Ko-KR.md">스킬</a> &nbsp; <a href="./LICENSE"><img src="./docs/assets/readme/lucide-shield-check.svg" width="16" alt="" /> MIT</a> &nbsp; <a href="./README.md">English</a>
</p>

## 이런 화면을 봅니다

**쓰기 전.** 에이전트와 두 시간쯤 일하면 대화가 모델의 기억 공간인 컨텍스트 창을 채웁니다. OpenCode는 자리를 만들려고 대화를 줄이는데, 처음에 정해 둔 결정이 이때 빠지기도 합니다. 그러면 처음부터 다시 설명해야 합니다.

**LitOpenCode가 있으면.** 따로 입력할 것이 없습니다. 대화가 컨텍스트 창의 40%를 쓰면 LitOpenCode가 에이전트에게 지금까지 정한 것과 다음 할 일을 `HANDOFF.md`에 적으라고 합니다. 메모가 저장됐는지 확인하고, 대화를 줄이고, 에이전트에게 그 메모를 읽힙니다.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./docs/assets/readme/auto-handoff-compact-dark.webp" /><img src="./docs/assets/readme/auto-handoff-compact-light.webp" width="760" alt="대화가 70%에 닿았을 때 LitOpenCode가 보내는 메시지: Automatic handoff: this conversation has reached about 70% of the context window. Write the handoff now. 인수인계 제목 바로 아래에 Auto-handoff marker: ses_2b9f1c7a4e 2026-10-12T17:05:00.000Z 줄을 넣고, 파일 경로를 밝히는 한 문장으로 답하라고 요청한다. 그 아래 LitOpenCode auto-handoff라는 제목의 알림에 Handoff saved. Compacting the conversation now.가 적혀 있다." /></picture><br /><sub>이 그림은 70%로 맞춰 두고 찍었습니다. 새로 설치하면 40%에서 시작합니다.</sub></p>

나머지 절반은 `lit`이라는 단어입니다. 요청 하나가 첫 단어부터 마지막 확인까지 가는 모습입니다.

<!-- demo-gif --><p align="center"><img src="./docs/assets/demo-ko.webp" width="960" alt="LitOpenCode를 쓰는 OpenCode 세션의 무음 반복 영상이며, 여덟 단계마다 자막이 붙습니다. 프롬프트 &quot;lit --shout 플래그가 대문자로 출력되게 고치고, 테스트도 같이 만들어 줘&quot;를 보내면 🔥 LIT IGNITED · lit-loop 🔥 토스트가 뜨고, 입력창 아래의 LIT 카드가 WORK를 밝힙니다. 막대는 OpenCode의 할 일 목록을 0/3부터 따라가고, Lit Forge와 Lit Prover, 도우미 둘이 각각 한 줄씩 표시됩니다. 테스트가 먼저 실패하고 Goal set 토스트가 뜨며, 고친 뒤에는 통과해 C1 passed 토스트가 뜹니다. node greet.js --shout Ada가 HELLO, ADA!를 출력하면 카드는 기준 1/1과 COMPLETE ✓로 끝납니다." /></p>

<p align="center"><sub>영상은 OpenCode 1에서 쓰던 이전 버전입니다. LIT 카드와 알림은 LitOpenCode가 직접 만든 출력이고, 그 주변의 OpenCode 화면은 다시 그린 것입니다.</sub></p>

## 빠르게 시작하기

프로젝트 폴더에서 OpenCode를 열고 평소처럼 요청을 쓰되, 앞이나 끝에 `lit`을 붙이세요.

```text
lit src/api.js의 콜백을 async/await로 바꾸고, 함수마다 테스트를 만들어 줘
```

`🔥 LIT IGNITED` 알림이 뜨면 요청을 받은 것입니다. 프로젝트에 `npm test` 같은 테스트 명령이 있으면 '작업 완료, 테스트 통과'를 목표로 잡을지 묻습니다. `yes`나 `no`로 답하세요. 그다음 에이전트가 코드를 바꾸고, 테스트를 돌리고, 짧은 보고로 마칩니다. 평소에는 이것으로 충분합니다. 알아 두면 좋은 말이 몇 가지 더 있습니다.

| 입력 | 받는 것 |
| --- | --- |
| `lit plan <할 일>`, 또는 `/lit-plan <할 일>` | 글로 쓴 계획. `yes`라고 답하기 전에는 아무것도 시작하지 않습니다 |
| 그 계획에 `yes`, 또는 `/start-work` | 계획을 끝까지 처리한 뒤 보고 하나 |
| `/review-work` | 다섯 관점의 검토, 심각한 문제부터 |
| `/litresearch <질문>` | 주장마다 출처가 붙은 답 |
| `handoff`만 입력, 또는 `/lit-handoff` | 결정한 것과 다음 할 일을 `HANDOFF.md`에 저장 |
| `lit now` | 끝난 일, 돌아가는 일, 지금 내가 할 일 |

`lit`을 빼면 LitOpenCode의 워크플로는 시작하지 않습니다. 짧은 기본 규칙, 위험한 명령을 막는 장치, 자동 인수인계는 그대로 켜져 있습니다. 예외가 하나 있습니다. `현재 상황은?`처럼 상황만 물으면 `lit now`의 답이 나옵니다.

[그림으로 보는 모든 스킬과 명령](./docs/skills-Ko-KR.md) · [전체 워크플로, 한 단계씩](./docs/guide-Ko-KR.md#전체-워크플로-한-단계씩)

## 잘하는 일

### 긴 대화가 알아서 이어집니다

자동 인수인계는 처음부터 켜져 있고, 에이전트가 하던 차례를 마친 뒤에 움직입니다. 계획이나 목표가 돌고 있었다면 LitOpenCode가 에이전트에게 메모를 읽고 이어서 하라고 말합니다. 돌던 일이 없었다면 다음 메시지를 기다립니다. 에이전트가 메모를 저장하지 못했으면 대화를 줄이지 않고 그대로 둔 채 알려 줍니다.

언제 할지는 내가 정합니다. 아래 가운데 하나를 메시지로 따로 보내세요.

| 입력 | 이 프로젝트에서 일어나는 일 |
| --- | --- |
| `lit-handoff auto on 60 compact` | 60%에서 메모를 저장하고 대화를 줄입니다 |
| `lit-handoff auto on 60` | 60%에서 메모를 저장합니다. 알림이 뜨면 `/compact`는 직접 실행합니다 |
| `lit-handoff auto off` | 자동 인수인계를 끕니다 |
| `lit-handoff auto status` | 지금 적용되는 설정과 그 출처를 보여 줍니다 |

[자동 인수인계가 움직이는 방식과, 모든 프로젝트에 적용하는 방법](./docs/guide-Ko-KR.md#자동-인수인계)

### 자리를 비워도 끝까지 갑니다

`lit plan <할 일>`을 입력하고, 계획을 읽고, `yes`라고 답하세요. LitOpenCode가 프로젝트 파일의 사본을 저장하고, 에이전트가 계획을 한 줄씩 처리합니다. 도중에 LitOpenCode는 아무것도 묻지 않습니다. push, 배포, 태그, 버전 올리기, 비밀 정보 읽기, 프로젝트 밖에 쓰기는 보호 장치가 거절합니다. 에이전트는 그 단계를 건너뛰고 다음 줄로 갑니다.

끝나면 보고 하나가 나옵니다. 끝낸 것, 막힌 것과 그 이유, 건너뛴 것이 들어 있습니다. 결과가 마음에 들지 않으면 `npm exec --package @litfamily/litopencode@latest -- litopencode start-work restore <work-id>`로 저장해 둔 파일을 되돌리세요. id는 보고에 적혀 있습니다.

<p align="center"><img src="./docs/assets/readme/showcase-end-report.webp" width="760" alt="묻지 않는 실행의 끝 보고서. 행 네 개 중 세 개는 끝났고 게시 행은 막혔으며, 단계 네 개(npm version patch, git tag, npm publish, git push)는 실행되지 않고 건너뛰었습니다. 복원 명령 litopencode start-work restore 2026-10-13-quoted-commas가 있고, 답을 기다리는 것은 없습니다." /></p>

자리를 비우기 전에 알아 둘 것이 세 가지 있습니다. OpenCode가 직접 묻는 권한 질문은 여전히 나올 수 있고(예를 들어 프로젝트 밖의 파일을 읽을 때), 답할 때까지 실행이 멈출 수 있습니다. 사본을 저장하려면 Git이 필요하며, 없으면 위험한 단계는 답을 기다립니다. 커밋은 계획의 `Run charter:` 줄에 적힌 브랜치에만 합니다. [실행이 움직이는 방식과, 물어보게 하는 방법](./docs/guide-Ko-KR.md#자리를-비워도-끝나는-실행)

### 파일에 손댈 수 없는 에이전트가 계획합니다

`lit-plan` 에이전트는 계획만 세웁니다. 파일 고치기, 명령 실행, 도우미 부르기가 모두 막혀 있고, 설치할 때 어떤 권한을 골랐든 마찬가지입니다. **Tab**으로 고르거나 `/lit-plan <할 일>`을 입력하세요. OpenCode 1에서는 `opencode debug agent lit-plan`으로 무엇이 막혀 있는지 볼 수 있습니다.

`lit-loop` 에이전트에서 `lit plan <할 일>`을 입력해도 계획이 나옵니다. 이때는 계획만 세우라는 지시를 받을 뿐, 파일을 고칠 권한은 그대로 있습니다.

### "다 됐어요"에 근거가 붙습니다

`lit` 작업은 에이전트가 무엇을 확인했고 무엇은 확인하지 못했는지 알려 주며 끝납니다. 마지막으로 통과한 확인 뒤에 코드가 바뀌면, 그 확인이 오래됐다고 LitOpenCode가 한 번 알려 줍니다.

### 지금 무슨 일이 일어나는지 보입니다

LIT 카드는 처음부터 프롬프트 아래에 있습니다. 지금 단계, 확인 중인 항목, 옆에서 일하는 도우미, 컨텍스트 창이 얼마나 찼는지를 보여 줍니다.

<p align="center"><img src="./docs/assets/readme/status-card-working.webp" width="760" alt="lit-loop 요청이 진행 중인 LIT 상태 카드. 위 테두리에 🔥 LIT · lit-loop과 오른쪽 CRITERION ●이 적혀 있고, 하늘색에서 파랑과 자색을 거쳐 물드는 둥근 분홍색 LIT 배지가 눈에 띈다. 첫 줄에는 작업 흐름 지도 interview – ━━ plan – ━━ CRITERION ── review · ── done ·이 있고 지금 단계는 라벤더색에서 하늘색으로 물든 둥근 알약으로 보이며, 오른쪽 끝에 2 lanes 0m이 있다. 둘째 줄에는 └ criterion 1/3과 3분의 1쯤 찬 둥근 막대, next ▸ C2 the default greeting is unchanged, 오른쪽 끝에 지금 하는 일 ⠏ bash · 0:09가 있다. 셋째 줄은 lit-loop 작업으로 초록 막대와 1/3 running이 보인다. 그 아래 2 lanes in parallel에는 1분이 안 되게 일하는 중인 explore와 test-writer가 가는 선과 함께 있고, 그 옆으로 어두운 틈이 난 하늘색, 파랑, 자색 세 줄짜리 해가 별 몇 개 아래 빛나는 바다에 잠긴다. 마지막 줄은 skills lit-loop이고 lit-loop이 밝은 하늘색 칩이다. 테두리는 분홍에서 하늘색으로 빛난다. 아래 테두리에는 ctx 4%와 짧은 둥근 막대, ⎇ main이 보인다." /></p>

카드 전체가 그려지려면 어두운 테마와 74칸 이상의 창이 필요합니다. 창이 더 좁거나 테마가 밝으면 단순한 카드가 나옵니다. [카드 읽는 법](./docs/guide-Ko-KR.md#lit-상태-카드)

쉬었다가 돌아왔다면 새 세션에서 `lit now`를 입력하세요. 바뀐 것, 지금 할 일 하나, 입력할 말이 짧은 카드로 나옵니다. `lit now 자세히`는 최근 세션을 모두 보여 줍니다.

<p align="center"><img src="./docs/assets/readme/showcase-adhd-ko.webp" width="560" alt="한국어로 나온 lit adhd 카드. 09:10 이후 한 건 끝났고 한 건이 기다리며, 지금 할 일은 Refund webhook retries 세션의 질문에 답하기입니다. 입력할 말은 없고 그 세션에서 직접 답합니다." /><br /><sub>그림 속 <code>lit adhd</code>는 같은 말의 예전 이름입니다.</sub></p>

## OpenCode 1과 OpenCode 2

LitOpenCode는 둘 다 지원하고, 한 컴퓨터에 둘이 함께 있어도 됩니다. 설치 프로그램이 `opencode`와 `opencode2`를 찾아 있는 쪽을 각각 설정합니다. 에이전트, 카드, 보호 장치, 자동 인수인계는 같습니다. 다른 점은 이렇습니다.

- **목표.** OpenCode 2.2부터는 자체 `/goal`이 있고, 내가 `yes`라고 답하면 LitOpenCode가 그것을 설정합니다. OpenCode 1에서는 차례가 끝날 때마다 LitOpenCode가 테스트 명령을 직접 실행합니다.
- **LIT 마크.** OpenCode 1에서는 답변 맨 앞에, OpenCode 2에서는 프롬프트 아래 한 줄로 나옵니다.
- **업데이트.** OpenCode 1에서는 OpenCode를 시작할 때 LitOpenCode가 새 버전을 찾아봅니다. OpenCode 2에서는 찾지 않으니 `opencode plugin update`를 실행하거나 OpenCode 2의 업데이트 설정에 맡기세요.

[다른 점 전체](./docs/reference-Ko-KR.md#opencode-2)

## 이런 일도 합니다

- **계획의 약한 곳을 찾습니다.** `lit crucible`을 입력하세요. 실행 전에는 계획이 어디서 깨질 수 있는지 알려 주고, 실행 중에는 `CONTINUE`, `FIX`, `STOP` 중 하나로 답합니다.
- **막연한 생각을 정리합니다.** `/deep-interview <아이디어>`는 목표가 분명해질 때까지 질문합니다.
- **딱딱한 글을 다듬습니다.** `/lit-humanizer`는 한국어나 영어 글을 사실은 그대로 둔 채 다시 씁니다.

설치 화면, 알림, 목표 질문, 카드는 [화면 미리 보기](./docs/screens-Ko-KR.md)에 있습니다.

### 확장 스킬

파일, 그림, 3D 장면을 만드는 추가 스킬이 열일곱 개 있습니다. [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills)에서 가져옵니다. `lit`으로 발표자료를 부탁하면 에이전트가 스킬을 설치할지 한 번 묻고, 예라고 답하면 설치한 뒤 바로 만듭니다.

| 계열 | 만드는 것 |
| --- | --- |
| `decks` | 파워포인트 발표자료 |
| `documents` | 워드 보고서, 제안서, 원고 |
| `sheets` | 수식이 살아 있는 엑셀 파일 |
| `figures` | 다이어그램, 논문용 그림, `lit-schematic`으로 그리는 공정 도면 |
| `design` | 웹 화면, 다 만든 화면의 시각 검사 |
| `video-covers` | 짧은 영상과 README 커버 |
| `3dscenes` | 3D 장면. 렌더링에는 직접 설치한 Blender가 필요합니다 |

<table>
<tr><td width="50%" valign="top"><img src="./docs/assets/readme/showcase-deck.webp" width="380" alt="하이드레이트 장치를 다룬 computational-brutalism 스타일 9장 발표자료의 모음 그림. 어두운 표지, KPI 행, 세 번의 실험의 압력 강하를 그린 네이티브 선 그래프, 결과 표, 두 단 비교, 번호 붙은 네 단계, 어두운 질문 슬라이드, 승인 상자, 부록이 보입니다." /><br /><b>lit-pptx</b> · 아홉 장짜리 발표자료</td><td width="50%" valign="top"><img src="./docs/assets/readme/showcase-ui.webp" width="380" alt="하이드레이트 장치의 실험 모니터 화면. 옆 메뉴, 반응기 압력과 액체 온도, 기체 흡수량, 유도 시간을 보여 주는 숫자 카드 네 장, 30분에 유도 표시가 있는 압력 강하 선 그래프, 색 점으로 상태를 나타낸 경보 목록, 제어 루프 패널이 있습니다." /><br /><b>frontend-ui-ux</b> · 실험 모니터 화면</td></tr>
<tr><td width="50%" valign="top"><img src="./docs/assets/readme/showcase-pid-reactor-feed.webp" width="380" alt="장치를 실제 모양대로 그린 A2 반응기 원료 공급 계통 P&amp;ID. 원료 탱크 TK-101, 펌프 P-101, 가열기 E-101, 교반 반응기 R-101, 제어 밸브 TV-201과 LV-101, 안전 밸브 PSV-101, 범례, 표제란이 있습니다." /><br /><b>lit-schematic</b> · 한 장짜리 공정 도면(P&amp;ID)</td><td width="50%" valign="top"><img src="./docs/assets/readme/showcase-lab-rig-render.webp" width="380" alt="가스 하이드레이트 실험 장치의 사실적 렌더. 작업대에 시린지 펌프, 가스 크로마토그래프, 유리 수조에 담긴 관찰 셀이 있고, 한쪽 끝에 빨간 가스 실린더가 서 있으며, 칠러가 검은 호스 두 개로 수조에 이어집니다." /><br /><b>3d-plant</b> · 도면에서 만든 실험 장치 렌더</td></tr>
</table>

`3dscenes`는 에이전트가 먼저 권하지 않습니다. 설치할 때 스킬 모음에 예라고 답하거나 `npm exec --package @litfamily/litopencode@latest -- litopencode extensions install --family 3dscenes`를 실행하세요. [스킬 전체, 손으로 설치하기, 업데이트, 제거](./docs/skills-Ko-KR.md#wjgoarxiv-skills로-옮긴-스킬)

### Tern 터미널을 쓴다면

[Tern](https://docs.stencil.so/tern/)은 사이드바가 있는 터미널 앱입니다. LitOpenCode는 그 사이드바에 OpenCode 대화 목록을 넣을 수 있습니다. 내 답을 기다리는 대화가 질문과 함께 맨 위에 오고, 클릭하면 그 대화로 갑니다. 내가 원할 때만 들어갑니다.

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode tern install
```
<p align="center"><img src="./docs/assets/readme/tern-opencode.webp" width="800" alt="탭 세 개에 OpenCode 대화가 열린 Tern 창: bakery, travel-blog, recipe-api. bakery 탭에는 방금 쓴 파일 test/message.test.js가 보이는 OpenCode와 입력창 아래 LitOpenCode 카드가 있고, 단계는 WORK, 작업 3/6, 다음은 4. Send the baker a message입니다. 탭 아래 LitOpenCode 목록에는 1 asks라고 적혀 있습니다. 첫 줄은 Photo for the Jeju post와 그 질문 Which one should come first?, 둘째 줄은 확인 표시가 붙은 Search recipes by ingredient, 셋째 줄은 지금 보는 대화 Order page, start-work, work, 3/6입니다." /><br /><sub>Tern에서 연 OpenCode 대화 세 개. 답은 같은 컴퓨터에서 도는 대역 모델이 냅니다.</sub></p>

`tern remove`로 다시 뺄 수 있습니다. 목록은 같은 컴퓨터의 Tern에서만 나오고 휴대폰에서는 나오지 않습니다. [목록이 보여 주는 것과 저장하는 것](./docs/reference-Ko-KR.md#tui-미션-패널)

## 한계

- **에이전트는 여전히 틀릴 수 있습니다.** LitOpenCode는 테스트하고 보고하게 만들 뿐입니다. 결과를 열어 보고 보고를 읽은 뒤에 쓰세요.
- **묻지 않고 일합니다.** `lit-loop` 에이전트는 프로젝트 안에서 파일을 고치고 명령을 실행할 때 허락을 구하지 않습니다. 설치할 때 `Safe`를 골라도 같습니다. `Safe`는 LitOpenCode가 OpenCode의 권한 설정을 그대로 둔다는 뜻입니다.
- **보호 장치는 샌드박스보다 약합니다.** 계획이 혼자 도는 동안 명령을 글로 읽고 판단하므로, 스크립트가 하는 일을 놓칠 수 있습니다.
- **사본에서 빠지는 파일이 있습니다.** 5 MB를 넘는 파일, `node_modules`, `.env` 파일, 키 파일입니다.
- **터미널에 맞춰 만들었습니다.** OpenCode 웹과 데스크톱 앱도 같은 플러그인을 불러오지만, 거기서는 테스트하지 않았습니다.
- **업데이트를 찾으려고 인터넷에 접속합니다.** OpenCode 1에서는 npm registry에 새 버전이 있는지 묻습니다. `LITOPENCODE_NO_AUTO_UPDATE=1`로 끌 수 있습니다([개인정보](./docs/privacy.md), 영어).

## 점검, 업데이트, 제거

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode doctor
```

`doctor`는 모두 제자리에 있는지 확인하고 아무것도 바꾸지 않습니다. 문제가 없으면 보고의 `install.ok`가 `true`입니다. 최신 버전을 지금 받으려면 `doctor` 자리에 `update`를, LitOpenCode를 빼려면 `uninstall`을 넣으세요. `uninstall --dry-run`은 무엇이 빠질지 먼저 보여 줍니다. 전역으로도 설치했다면 마지막에 `npm uninstall -g @litfamily/litopencode`를 실행하세요. 프로젝트의 `.litopencode/` 폴더에는 내 기록이 있으므로 그대로 남습니다. [문제 해결](./docs/guide-Ko-KR.md#문제-해결)

## 더 알아보기

| 문서 | 내용 |
| --- | --- |
| [사용 안내](./docs/guide-Ko-KR.md) | 설치 옵션, LIT 카드, 목표, 자동 인수인계, 긴 작업, 안전, 제거 |
| [스킬과 명령](./docs/skills-Ko-KR.md) | 그림이 붙은 모든 명령과 스킬, 확장, 플러그인이 동작하는 방식 |
| [화면 미리 보기](./docs/screens-Ko-KR.md) | 설치 화면, 상태 점검, 알림, 카드, 22초짜리 영상 |
| [워크플로 상세 안내](./docs/reference-Ko-KR.md) | 모델, 권한, OpenCode 2, 모든 명령과 설정 ([English](./docs/reference.md)) |
| [개인정보](./docs/privacy.md), [그림 자료와 라이선스](./docs/brand-Ko-KR.md), [터미널 마크](./docs/lit-mark.md) | 무엇이 밖으로 나가는지, 여기 쓰인 그림 (개인정보와 마크는 영어) |
| [마이그레이션 안내](./docs/migration.md), [Changelog](./CHANGELOG.md), [출시 체크리스트](./docs/release-checklist.md) | 바뀐 스킬 이름, 버전별 변경, 출시 과정 (영어) |

## LITFAMILY

LitOpenCode는 여덟 형제 중 하나입니다. LitFamily 제품은 저마다 자기 코딩 에이전트에 맞춰 만들었고 따로 움직이니, 쓰는 것 하나만 설치하면 됩니다. [LitClaude](https://github.com/wjgoarxiv/litclaude), [LitHermes](https://github.com/wjgoarxiv/lithermes), [LitCodex](https://github.com/wjgoarxiv/litcodex), LitOpenCode, [LitGrok](https://github.com/wjgoarxiv/litgrok), [LitMuse](https://github.com/wjgoarxiv/litmuse), [LitGravity](https://github.com/wjgoarxiv/litgravity), [LitPi](https://github.com/wjgoarxiv/litpi)(pi와 oh-my-pi용)가 있고, [LitFamily 페이지](https://github.com/wjgoarxiv/litfamily)에서 나란히 볼 수 있습니다.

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

"어디까지 했더라?" 하며 보내던 아침을 LitOpenCode가 줄여 줬다면 GitHub 스타 하나가 다른 OpenCode 사용자에게 큰 도움이 됩니다.

함께 고치고 싶다면 [기여 안내](./CONTRIBUTING.md)부터 읽어 주세요. 질문은 [지원](./SUPPORT.md), 보안 제보는 [보안](./SECURITY.md) 문서를 따르고, [행동 규범](./CODE_OF_CONDUCT.md)은 모두에게 적용됩니다. LitOpenCode는 [MIT 라이선스](./LICENSE)로 배포합니다. OpenCode 제작사와 관계없는 독립 프로젝트입니다. `lit-handoff`에 들어 있는 참조 원본은 `vendor/` 아래에 자체 라이선스 파일과 함께 있고, 이름, 로고, 마스코트 그림은 [상표 정책](./TRADEMARK.md)을 따릅니다.

아이콘: [Lucide](./docs/assets/readme/Lucide-LICENSE.txt). ASCII 글리프: [JetBrains Mono, OFL](./docs/assets/readme/JetBrainsMono-OFL.txt).
