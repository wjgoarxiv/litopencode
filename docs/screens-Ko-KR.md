# LitOpenCode 화면 미리 보기

[README](../README-Ko-KR.md) · [English](./screens.md)

LitOpenCode가 화면에 무엇을 출력하고 그리는지 모아 둔 페이지입니다. 설치가 잘 끝났을 때 어떤 모습인지 미리 봐 두면 실제로 마주쳤을 때 낯설지 않습니다.

## 설치 후 화면에서 보이는 것

LitOpenCode가 화면에 무엇을 출력하는지 미리 볼 수 있도록 그림 다섯 장을 준비했습니다. 각 그림에는 실제 캡처인지 예시 화면인지 밝혀 두었습니다. 그림마다 다크와 라이트 버전이 있고 내용은 같으며, 브라우저 테마에 맞는 쪽이 보입니다.

**설치할 때 묻는 질문.** 터미널에서 `litopencode install`을 실행하면 질문이 카드로 하나씩 나옵니다. 긴 모델 목록은 카드 안에서 스크롤되고, 글자를 몇 개 입력하면 좁혀집니다. 답한 질문은 위에 한 줄로 접힙니다.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/install-question-dark.webp" /><img src="./assets/readme/install-question-light.webp" width="694" alt="litopencode install을 실행한 터미널 창. 답한 질문 다섯 개가 초록색 체크 표시와 함께 한 줄씩 접혀 있다. 그 아래 LIT 5/9 표시와 Helper model 제목이 붙은 카드에 Spawned and delegated agents run on this model; Enter takes the highlighted row.라고 적혀 있다. Filter 줄에는 coder 1이 입력되어 있고 28 of 260으로 개수가 보인다. 모델 이름 열두 개 가운데 세 번째가 강조되어 있고, 맨 아래에 이동, 선택, 필터 지우기, 중단 키 안내가 있다." /></picture></p>

*격리한 셸에서 실제 `litopencode install`을 실행해 캡처했습니다. 제공자와 모델 이름은 그림을 위해 지어낸 것입니다.*

**설치 완료.** `--yes`를 붙인 `litopencode install`은 아무것도 묻지 않습니다. 번호가 붙은 다섯 단계를 보여 주고, 끝난 단계마다 체크 표시를 붙인 뒤 초록색 상자로 마무리합니다. 상자에는 설치가 끝났다는 말과 다음에 할 일이 적혀 있습니다. OpenCode를 다시 시작하고 Tab을 눌러 lit-loop를 고르면 됩니다. 질문 카드로 설치하면 같은 다섯 단계와 다음에 할 일이 카드로 나옵니다.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/install-output-dark.webp" /><img src="./assets/readme/install-output-light.webp" width="694" alt="litopencode install --yes를 실행한 터미널 창. 번호가 붙은 다섯 단계(01 Resolve, 02 Read, 03 Write, 04 Register, 05 Verify)의 목록 뒤에 단계마다 체크 표시가 붙은 줄이 이어지고, INSTALL READY라는 제목의 초록색 상자에 다음 문구가 적혀 있다. Plugin, routes, commands, and skills are ready. Next Restart OpenCode · press Tab · choose lit-loop" /></picture></p>

*빈 설정 폴더를 쓰는 격리한 셸에서 실제 `litopencode install --yes`를 실행해 캡처했습니다. 이 명령은 단계 위에 큰 로고 배너도 출력하지만 그림에서는 뺐습니다. 마지막 줄은 명령을 실행한 컴퓨터의 상태를 알려 줍니다.*

**상태 점검.** `litopencode doctor`는 긴 JSON 보고서를 출력합니다. 설치가 제대로 연결됐는지는 그중 install 블록이 알려 주므로, 그림에서는 `jq`로 세 줄만 뽑았습니다. 세 값이 모두 true이면 플러그인과 스킬에 문제가 없다는 뜻입니다.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/doctor-output-dark.webp" /><img src="./assets/readme/doctor-output-light.webp" width="694" alt="litopencode doctor의 오류 출력을 버리고 jq로 세 항목만 뽑아 보여 주는 터미널 창. 출력은 ok true, plugin true, skills true." /></picture></p>

*같은 격리한 셸에서 실제 `litopencode doctor`를 실행해 캡처했고, 세 항목은 `jq`로 뽑았습니다.*

**첫 프롬프트.** Lit 워크플로가 프롬프트를 받으면 OpenCode 오른쪽 위에 알림이 6초 동안 뜹니다. 수평선까지 그린 여섯 줄짜리 LIT 노을 마크와 LIT IGNITED 문구, 시작된 워크플로 이름이 담겨 있습니다. 경로가 시작됐는지 가장 빨리 알 수 있는 표시입니다. 결과는 작업이 끝난 뒤 직접 확인하세요. 자세한 내용은 [경로가 시작될 때 보이는 것](#경로가-시작될-때-보이는-것)에 있습니다.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/ignition-toast-dark.webp" /><img src="./assets/readme/ignition-toast-light.webp" width="694" alt="OpenCode 첫 화면 오른쪽 위에 주황색 테두리의 알림이 떠 있다. 제목은 🔥 LIT IGNITED이고 그 아래에 작은 LIT 마크가 있으며 마지막 줄은 🔥 LIT IGNITED · lit-loop 🔥이다. 아래 입력창에는 Lit-Loop가 표시돼 있다." /></picture></p>

*예시 화면입니다. 알림 문구는 플러그인이 쓰는 점화 알림 함수에서 나왔고, 화면은 OpenCode가 그렸습니다. 모델은 실행하지 않았습니다. 여기서는 lit-loop이며, 다른 워크플로가 시작되면 그 이름이 들어갑니다.*

**계획 에이전트.** `lit-plan`은 계획을 세우면서 프로젝트를 읽기만 합니다. 어떤 권한이 막혀 있는지는 OpenCode에 직접 물어볼 수 있습니다. `opencode debug agent lit-plan`이 OpenCode가 보는 에이전트 정보를 출력하고, `jq`로 거부된 권한만 남겼습니다. 목록에 edit, bash, task가 있으므로 계획 에이전트는 파일을 고치거나 셸 명령을 실행하거나 다른 에이전트에게 일을 넘길 수 없습니다. question, plan_enter, plan_exit도 같은 목록에 나옵니다.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/planner-permissions-dark.webp" /><img src="./assets/readme/planner-permissions-light.webp" width="694" alt="opencode debug agent lit-plan의 출력을 jq에 넘긴 터미널 창. 거부된 권한이 한 줄에 하나씩 출력된다. question, plan_enter, plan_exit, edit, bash, task." /></picture></p>

*같은 격리한 셸에서 빈 설정 폴더에 LitOpenCode를 설치한 뒤 실제 `opencode debug agent lit-plan`을 실행해 캡처했고, 거부된 권한은 `jq`로 남겼습니다.*

## 만들 수 있는 것

LitOpenCode가 만드는 것은 대부분 일하는 동안 OpenCode 안에 나타납니다. 프롬프트 아래에서 작업을 따라가는 카드, 중요한 순간에 뜨는 토스트, 답마다 무슨 일이 일어나는지 알려 주는 질문, 그리고 스스로 거절한 단계를 끝에 적어 두는 보고입니다. 마지막 줄 앞까지의 그림은 모두 그 출력이며, 패키지에서 맥 한 대의 임시 홈과 임시 프로젝트로 뽑았고 주제는 꾸며 낸 csv-kit 작업입니다(`lit adhd` 카드는 꾸며 낸 payments-api 프로젝트를, 리캡은 꾸며 낸 csv-tools 프로젝트를 따라갑니다).

먼저 설치 프로그램이 나옵니다. 마크와 밟을 다섯 단계를 그리고, 단계마다 체크 표시를 하고, 마지막에 다음 할 일을 알려 줍니다. OpenCode를 다시 시작하고, Tab을 누르고, lit-loop을 고르면 됩니다.

<table>
<tr><td width="50%" valign="top"><img src="./assets/readme/showcase-install-banner.webp" width="400" alt="터미널에 뜬 설치 프로그램. 노을과 분홍색 격자 위의 LIT 마크, 버전, 3단계부터 쓰기가 시작되는 다섯 단계 계획 상자가 보입니다." /><br /><b>설치는 마크로 시작합니다</b><br /><sub>노을빛 LIT 마크, 버전, 밟을 다섯 단계입니다.</sub></td><td width="50%" valign="top"><img src="./assets/readme/showcase-install-steps.webp" width="400" alt="체크 표시가 붙은 설치 다섯 단계와, Restart OpenCode, press Tab, choose lit-loop으로 끝나는 초록색 INSTALL READY 상자." /><br /><b>다섯 단계, 다섯 번의 체크</b><br /><sub>단계마다 한 일을 적고, 마지막 상자가 다음에 할 일을 알려 줍니다.</sub></td></tr>
</table>

요청을 `lit`으로 시작하면 토스트가 어떤 방식으로 시작했는지 알려 줍니다. 작업이 진행되면 목표 설정, 기준 통과, 작업 완료, 레인 시작 같은 관문마다 토스트가 더 뜹니다.

<img src="./assets/readme/showcase-toast-ignition.webp" width="400" alt="LIT 마크와 LIT IGNITED, lit-loop 줄이 있는 OpenCode 토스트." />
<img src="./assets/readme/showcase-toast-gates.webp" width="400" alt="토스트 다섯 개. 기준 세 개로 Goal set, 3개 중 1개를 통과한 C1 passed, 3개 중 3개를 마친 Complete, 레인 두 개가 시작된 Lane, 이전 작업을 알려 주는 안내가 보입니다." />

계획을 실행하기 전에 질문을 하나 던지고, 답마다 무슨 일이 일어나는지 말해 줍니다. 목표의 검사 조건도 그대로 적혀 있어서 "끝났다"가 무엇을 뜻하는지 알 수 있습니다.

<img src="./assets/readme/showcase-goal-question.webp" width="800" alt="계획 승인 질문. Approve plan and start work? (yes / yes goal / no), 목표의 검사 조건, 답마다 무엇을 하는지 적은 한 줄씩이 보입니다." />

일하는 동안 프롬프트 아래에 LIT 카드가 있습니다. 단계 지도, 지금 하는 작업과 다음 작업, 나란히 도는 레인, 컨텍스트 창과 요금제 사용량 창(5h, 1w)이 얼마나 찼는지, 글자 뒤의 노을을 보여 줍니다. 실행이 사용자를 기다리면 카드가 호박색으로 바뀝니다.

<img src="./assets/readme/showcase-card-lanes.webp" width="800" alt="실행 중간의 LIT 카드. 작업 단계에 있는 단계 지도, 다음 작업이 적힌 3개 중 1번째 작업, 나란히 도는 레인 세 개, 컨텍스트 창과 요금제 사용량 창, 노을이 보입니다." />
<img src="./assets/readme/showcase-card-loop.webp" width="800" alt="기준 3개 중 1번째에 있는 lit-loop의 LIT 카드. 다음 기준이 적혀 있습니다." />
<img src="./assets/readme/showcase-card-turn.webp" width="800" alt="호박색으로 바뀌어 YOUR TURN이라고 적힌 LIT 카드. 사용자의 답을 기다린다고 알려 줍니다." />

자리를 비워도 실행은 묻지 않고 끝납니다. `start-work <계획>`을 입력하면 LitOpenCode가 먼저 파일의 복원 지점을 저장하고, 로컬 단계는 모두 실행하며, 짧은 목록만 거절합니다. 푸시, 배포, 태그, 버전 올리기, 리셋, 계획의 `Run charter` 밖 커밋, 비밀 파일이나 설정 파일, 프로젝트 밖에 쓰기, 내려받은 것을 바로 셸에 넘기기, 관리자 권한을 요구하는 명령입니다. 계획의 검사 조건이 실행을 끝내고, 보고 하나가 한 일, 거절한 일, 복원 방법을 알려 줍니다. `litopencode start-work restore <work-id>`는 파일을 시작 때 모습으로 되돌리고, `--exact`를 붙이면 실행이 만든 파일도 지웁니다. 복원 지점을 저장할 수 없으면(git이 없거나 프로젝트가 500MB를 넘을 때) 실행은 대신 묻습니다. 늘 묻게 하려면 `litopencode autonomy ask`를 실행하세요. `litopencode autonomy zero-touch`는 다시 묻지 않는 쪽으로 돌려 놓고, `litopencode autonomy`는 현재 설정을 보여 줍니다. 묻는 실행(에이전트가 스스로 시작한 실행도 여기에 해당합니다)에서는 프로젝트 밖에 닿는 단계가 끝에 받은 편지함 하나에 모이고, 단계마다 전체 명령과 그 단계를 처리할 답이 적혀 있습니다. 다음 그림이 그 편지함입니다.

<img src="./assets/readme/showcase-inbox.webp" width="800" alt="묻는 실행의 끝에 나오는 받은 편지함. 보류된 네 단계(git push, npm publish, git tag, npm version patch)가 새것부터 나오고, 답 lit approve x, lit deny, lit clear, lit skip-row, lit pause가 이어집니다." /> <img src="./assets/readme/showcase-end-report.webp" width="800" alt="묻지 않는 실행의 끝 보고서. 행 네 개 중 세 개는 끝났고 게시 행은 막혔으며, 단계 네 개(npm version patch, git tag, npm publish, git push)는 실행되지 않고 건너뛰었습니다. 복원 명령 litopencode start-work restore 2026-10-13-quoted-commas가 있고, 답을 기다리는 것은 없습니다." />
<img src="./assets/readme/showcase-card-done.webp" width="800" alt="COMPLETE 상태의 LIT 카드. 기준 3개 중 3개를 마쳤고 노을은 어두워졌습니다." />

쉬었다가 돌아오면 `lit adhd`가 대여섯 줄로 답합니다. 바뀐 것, 지금 할 일 하나, 입력할 말입니다. 기본은 한국어이고, `--en`이나 "in English"를 붙이면 영어로 답합니다.

<img src="./assets/readme/showcase-adhd-ko.webp" width="400" alt="한국어로 나온 lit adhd 카드. 09:10 이후 한 건 끝났고 한 건이 기다리며, 지금 할 일은 Refund webhook retries 세션의 질문에 답하기입니다. 입력할 말은 없고 그 세션에서 직접 답합니다." />

오래 자리를 비웠다면 `lit adhd recap`이 프로젝트 전체를 그려 줍니다. 그림은 터미널에서 나오는 모습이고, 채팅에서는 같은 다섯 부분이 마크다운으로 나옵니다.

<img src="./assets/readme/showcase-recap-ko.webp" width="800" alt="꾸며 낸 csv-tools 프로젝트의 lit adhd recap입니다. 한 줄 요약, 끝난 계획 세 개와 북극성 앞의 다음 계획이 놓인 길, 돌아가는 것 없음, 나를 기다리는 질문 하나, 막대 두 개(기준 3개 중 2개 통과, 로드맵 7줄 중 4줄), 다음 한 걸음 start-work plans/release-1-0.md가 보입니다." />

발표자료, 워드 문서, 도면, 화면 페이지, 3D 장면은 확장 모음 [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills)에서 만듭니다. 아래 네 그림은 그 모음으로 만들었고, 값은 모두 지어낸 예시입니다. 모음을 추가하는 방법은 [확장 스킬](../README-Ko-KR.md#확장-스킬)에 있습니다.

<table>
<tr><td width="33%" valign="top"><img src="./assets/readme/showcase-deck.webp" width="260" alt="하이드레이트 장치를 다룬 computational-brutalism 스타일 9장 발표자료의 모음 그림. 어두운 표지, KPI 행, 세 번의 실험의 압력 강하를 그린 네이티브 선 그래프, 결과 표, 두 단 비교, 번호 붙은 네 단계, 어두운 질문 슬라이드, 승인 상자, 부록이 보입니다." /><br /><b>lit-pptx</b> · 9장, computational brutalism</td><td width="33%" valign="top"><img src="./assets/readme/showcase-ui.webp" width="260" alt="하이드레이트 장치의 실험 모니터 화면. 옆 메뉴, 반응기 압력과 액체 온도, 기체 흡수량, 유도 시간을 보여 주는 숫자 카드 네 장, 30분에 유도 표시가 있는 압력 강하 선 그래프, 색 점으로 상태를 나타낸 경보 목록, 제어 루프 패널이 있습니다." /><br /><b>frontend-ui-ux</b> · 실험 모니터 화면</td><td width="33%" valign="top"><img src="./assets/readme/showcase-pid-reactor-feed.webp" width="260" alt="장치를 실제 모양대로 그린 A2 반응기 원료 공급 계통 P&amp;ID. 원료 탱크 TK-101, 펌프 P-101, 가열기 E-101, 교반 반응기 R-101, 제어 밸브 TV-201과 LV-101, 안전 밸브 PSV-101, 범례, 표제란이 있습니다." /><br /><b>lit-schematic</b> · 팩의 예시, A2 한 장짜리 P&amp;ID</td></tr>
<tr><td colspan="3" valign="top"><img src="./assets/readme/showcase-lab-rig-render.webp" width="780" alt="가스 하이드레이트 실험 장치의 사실적 렌더. 작업대에 시린지 펌프, 가스 크로마토그래프, 유리 수조에 담긴 관찰 셀이 있고, 한쪽 끝에 빨간 가스 실린더가 서 있으며, 칠러가 검은 호스 두 개로 수조에 이어집니다." /><br /><b>3d-plant</b> · 팩의 예시, P&amp;ID에서 만든 실험 장치의 3D 렌더. 렌더링에는 Blender가 필요하며 모음이 설치하지 않습니다</td></tr>
</table>

## 움직이는 화면으로 보기

22초, 한 단어입니다. 영상은 커다란 `lit`으로 시작해 그 단어를 프롬프트 안으로 줄여 넣고, LitOpenCode가 그다음에 하는 일을 따라갑니다. 알림이 워크플로를 알리고, 계획 에이전트는 edit, bash, task가 잠긴 모습을 보여 주고, 각 단계가 기록에 남고, 새 세션이 그 기록을 읽고 이어갑니다. 영상 속 창은 README가 설명하는 내용을 그린 그림이며, 실제 세션을 캡처한 화면은 아닙니다. 글꼴은 [Pretendard](./assets/readme/promo-source/Pretendard-OFL.txt)이고, 공개 글꼴 라이선스(OFL)에 따라 썼습니다.

<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="./assets/readme/promo-still.webp" /><img src="./assets/readme/promo-ko-preview.webp" width="100%" alt="LitOpenCode 홍보 영상: 커다란 lit이 주황색 점과 함께 OpenCode 프롬프트 안으로 줄어들고, 알림이 lit-loop 워크플로를 알린다. lit-plan 카드에서 edit, bash, task가 잠기며 deny 표시가 붙는다. Plan, Build, Verify, Next 네 단계가 litgoal 폴더 옆에서 채워진다. 새 세션에서 /lit-recap을 실행하면 Done, Checked, Next step이 나온다. 마지막 문구는 Keep the work lit." /></picture></p>

[영상을 MP4로 보기](./assets/readme/promo-ko.mp4)

## 경로가 시작될 때 보이는 것

Lit 경로가 시작됐는지는 바로 알 수 있습니다. OpenCode 1에서는 답변마다 수평선까지 그린 LIT 노을 마크로 시작하고, OpenCode 화면에 경고 모양의 알림이 6초 동안 뜹니다. 터미널이 마크의 특수 문자를 제대로 표시하면 알림에도 같은 여섯 줄 아래에 `🔥 LIT IGNITED · <discipline> 🔥` 문구가 나옵니다. 그렇지 않으면 답변은 `LIT`으로 시작하고 알림에는 그 문구만 나옵니다. 어느 쪽이든 워크플로가 시작됐다는 표시이니, 결과는 작업이 끝난 뒤 직접 확인하세요.

<p align="center"><img src="./assets/readme/showcase-toast-ignition.webp" width="400" alt="LIT 마크와 LIT IGNITED, lit-loop 줄이 있는 OpenCode 토스트." /></p>

표지와 소셜 미리 보기, 다른 그림은 [브랜드 자료](./brand-Ko-KR.md)에 모아 두었습니다.
