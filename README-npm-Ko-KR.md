<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.30/docs/assets/cover-motion-still.webp" /><img src="https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.30/docs/assets/cover-motion.webp" width="100%" alt="LitFamily 모션 커버: 노을빛 터미널 화면입니다. LitOpenCode의 모서리가 둥근 카드가 단계 지도, 작업 게이지, 스킬 알약, 레인, 컨텍스트 게이지와 함께 화면을 두르고, 가운데는 픽셀 글자 LITFAMILY와 줄무늬 해가 채우며, 여덟 제품 이름 줄에서 LITOPENCODE가 켜지고, 아래에서는 /lit-loop 프롬프트가 기다립니다." /></picture></p>

# LitOpenCode

**LitOpenCode는 OpenCode에 붙여 쓰는 추가 기능입니다. 긴 대화가 차오르면 에이전트가 인수인계 메모를 저장하고, 그 메모를 읽고 이어서 일합니다. 요청 앞에 lit을 붙이면 에이전트가 "다 됐어요"라고 말하기 전에 자기 작업을 직접 테스트합니다.**

<p align="center">
<a href="https://www.npmjs.com/package/@litfamily/litopencode"><img src="https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.30/docs/assets/readme/badge-version.svg" alt="1.1.30" /></a>
<a href="https://www.npmjs.com/package/@litfamily/litopencode"><img src="https://img.shields.io/npm/dm/@litfamily/litopencode?label=downloads&color=D7F75B" alt="월간 npm 다운로드 수" /></a>
<a href="https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.30/LICENSE"><img src="https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.30/docs/assets/readme/badge-license.svg" alt="MIT 라이선스" /></a>
<a href="https://github.com/wjgoarxiv/litopencode"><img src="https://img.shields.io/github/stars/wjgoarxiv/litopencode?style=social" alt="GitHub 스타" /></a>
</p>

자동 인수인계는 처음부터 켜져 있습니다. 대화가 모델의 기억 공간인 컨텍스트 창의 40%를 쓰면, 에이전트가 지금까지 정한 것과 다음 할 일을 `HANDOFF.md`에 적습니다. LitOpenCode는 메모가 저장됐는지 확인하고, 대화를 줄이고, 에이전트에게 그 메모를 읽힙니다. 돌던 계획이나 목표는 알아서 이어집니다. 60%에서 하려면 `lit-handoff auto on 60 compact`를, 끄려면 `lit-handoff auto off`를 입력하세요.

나머지 절반은 `lit`이라는 단어입니다. 에이전트가 코드를 바꾸고, 그 부분을 다루는 테스트를 돌린 다음, 무엇을 확인했고 무엇은 확인하지 못했는지 알려 줍니다. 한 일은 `.litopencode/litgoal/`에 남습니다.

**[전체 안내, 화면, 스킬 갤러리는 GitHub에서 →](https://github.com/wjgoarxiv/litopencode/blob/main/README-Ko-KR.md)**

## 빠르게 시작하기

Node.js와 npm, 그리고 모델 제공자를 설정해 둔 OpenCode가 있으면 됩니다. OpenCode 1(1.18.29 이상)과 OpenCode 2를 모두 쓸 수 있고, 둘을 함께 둘 때는 OpenCode 1을 `opencode`로, OpenCode 2를 `opencode2`로 실행합니다. 설치 프로그램이 있는 쪽을 찾아 각각 설정합니다.

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode install
```

바뀔 내용을 먼저 보려면 `--dry-run`을, 질문 없이 기본값으로 설치하려면 `--yes`를 붙이세요. 설치 프로그램은 어떤 모델을 쓸지 묻습니다. 표시된 모델은 OpenAI 것이니, 다른 곳을 쓴다면 내 제공자를 고르세요. 추가 항목은 Enter가 아니오입니다. 그다음 OpenCode를 끄고 다시 시작하세요. `lit-loop` 에이전트로 시작하며, 다른 에이전트가 보이면 **Tab**을 누르면 됩니다. 요청의 앞이나 끝에 `lit`을 붙입니다.

```text
lit src/api.js의 콜백을 async/await로 바꾸고, 함수마다 테스트를 만들어 줘
```

`🔥 LIT IGNITED` 알림이 뜨고, 에이전트가 코드를 바꾸고 테스트를 돌린 뒤 확인한 내용을 알려 줍니다. `lit` 없는 요청은 워크플로를 시작하지 않습니다.

## 할 수 있는 일

| 입력 | 하는 일 |
| --- | --- |
| `lit <할 일>` | 고치고, 테스트를 돌리고, 짧게 보고합니다. |
| `lit-plan` → `/review-plan` → `/start-work` → `/review-work` | 계획하고, 검토하고, 승인하고, 실행합니다. `lit-plan` 에이전트는 파일을 고칠 수 없습니다. `start-work`는 복원 지점을 먼저 저장하고 묻지 않고 실행합니다. push, 배포, 태그, 버전 올리기, 비밀 파일, 프로젝트 밖에 쓰기는 거절하고 끝에 보고합니다. `npm exec --package @litfamily/litopencode@latest -- litopencode start-work restore <work-id>`는 파일을 되돌리고, `litopencode autonomy ask`는 실행이 묻게 합니다. `lit crucible`은 실행 전이나 실행 중에 계획의 약한 곳을 찾습니다. |
| `handoff` · `lit now` | 다음 세션에 기록을 남깁니다. `lit now`는 지금 상황과 내가 할 일을 알려 주고, 새 세션에서는 최근 세션들을 카드로 보여 줍니다. `lit now 자세히`는 그 전체를 보드로 보여 줍니다. |
| `/litresearch` | 여러 차례 조사하며 주장마다 출처를 남깁니다. |
| `/lit-humanizer` | 딱딱한 영어나 한국어 문장을 사실은 그대로 두고 다시 씁니다. |

프롬프트 아래의 작은 LIT 카드가 단계, 진행률, 지금 도는 도구를 보여 줍니다. 스킬마다 나오는 그림은 [GitHub의 스킬 갤러리](https://github.com/wjgoarxiv/litopencode/blob/main/docs/skills-Ko-KR.md)에, 명령과 설정은 [사용 안내](https://github.com/wjgoarxiv/litopencode/blob/main/docs/guide-Ko-KR.md#cli-명령과-설정)에 있습니다.

## 확장 스킬

파일을 만드는 스킬 열일곱 개(발표자료, 문서, 시트, 그림, 디자인, 영상·커버, 3D 장면)는 [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills)에 있습니다. `lit`으로 발표자료를 부탁하면 에이전트가 설치할지 한 번 묻고, 예라고 하면 설치한 뒤 이어서 만듭니다. 3D 스킬에는 이런 질문이 없어서 설치 마지막 질문이나 `litopencode extensions install --family 3dscenes`로 넣고, 렌더링에는 모음이 설치하지 않는 Blender가 필요합니다. 터미널에서는 `litopencode extensions install <skill>`이 할 일을 보여 주고 `Install now? [y/N]`을 묻습니다. 손으로 하려면 모음을 한 번 내려받고 스킬마다 네 줄을 실행하세요. 지우는 것은 없고, 다시 실행하면 업데이트됩니다.

```sh
ls -d ~/.config/opencode/skills/<skill> ~/.agents/skills/<skill> ~/.claude/skills/<skill> 2>/dev/null
d=~/.config/opencode/extension-backups/$(date +%Y%m%d-%H%M%S); [ ! -e ~/.config/opencode/skills/<skill> ] || { mkdir -p "$d" && mv ~/.config/opencode/skills/<skill> "$d/"; }
mkdir -p ~/.config/opencode/skills && cp -R "<path to your wjgoarxiv-skills clone>/variants/litopencode/<skill>" ~/.config/opencode/skills/<skill>
printf '{"id":"%s","source":"%s","variant":"litopencode","installed_at":"%s"}\n' <skill> "<path to your wjgoarxiv-skills clone>/variants/litopencode/<skill>" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > ~/.config/opencode/skills/<skill>/.litfamily-extension.json
```

## 업데이트와 제거

OpenCode 1에서는 대화형으로 시작할 때 LitOpenCode가 새 버전을 확인합니다. OpenCode 2에서는 확인하지 않으니 `opencode plugin update`를 실행하거나 OpenCode 2의 업데이트 설정에 맡기세요. 명령줄은 install·doctor가 성공한 뒤에도 확인합니다. 시점을 직접 정하려면 `--no-auto-update`를 붙이거나 `LITOPENCODE_NO_AUTO_UPDATE=1`을 설정하세요. `litopencode update`는 백업을 남기며 업데이트하고, OpenCode 설정에 고정된 예전 `@litfamily/litopencode` 버전도 옮깁니다. `--yes`는 답을 기다리지 않습니다. `npm exec --package @litfamily/litopencode@latest -- litopencode doctor`는 설치 상태만 확인합니다.

`litopencode uninstall`은 자기 항목만 지우고 설정은 남기며, `--dry-run`으로 미리 볼 수 있습니다. 전역으로 설치했다면 다음도 실행하세요.

```sh
npm uninstall -g @litfamily/litopencode
```

## 한계

에이전트도 틀릴 수 있으니 보고를 읽고 결과를 열어 보세요. `lit-loop` 에이전트는 프로젝트 안에서 묻지 않고 파일을 고치고 명령을 실행하며, 설치할 때 `Safe`를 골라도 같습니다. `Safe`는 OpenCode의 권한 설정을 그대로 둔다는 뜻입니다. 혼자 도는 실행의 보호 장치는 명령을 글로 읽고 판단하므로 샌드박스보다 약합니다. LitOpenCode는 OpenCode 제작사와 관계없는 독립 프로젝트입니다.

## 더 보기

- [GitHub의 사용 안내](https://github.com/wjgoarxiv/litopencode/blob/main/docs/guide-Ko-KR.md): 설치 옵션, 자동 인수인계, 문제 해결, 제거
- [워크플로 상세 안내](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.30/docs/reference-Ko-KR.md) · [English reference](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.30/docs/reference.md)
- [마이그레이션 안내](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.30/docs/migration.md) · [Changelog](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.30/CHANGELOG.md) · [개인정보와 네트워크 동작](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.30/docs/privacy.md)
- [LitFamily 허브](https://github.com/wjgoarxiv/litfamily) · [MIT 라이선스](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.30/LICENSE) · [상표 정책](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.30/TRADEMARK.md) · [ASCII 글꼴 라이선스](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.30/docs/assets/readme/JetBrainsMono-OFL.txt)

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
