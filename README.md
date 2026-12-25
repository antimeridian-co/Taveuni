# Taveuni

컴퓨터를 관리하고 AI와 함께 작업하는 앱입니다. Windows와 Mac에서 씁니다. AI는 지금 Claude만 연결됩니다.

![요약 화면](docs/computer.png)

## 내려받기

[최신 버전](https://github.com/kwanuph/taveuni/releases/latest)에서 고릅니다.

| 컴퓨터 | 설치 | 설치 없이 |
|---|---|---|
| Windows 10, 11 | `windows-x64-setup.exe` | `windows-x64.zip` |
| Mac (M1 이후) | `mac-arm64.dmg` | `mac-arm64.zip` |
| Mac (Intel) | `mac-x64.dmg` | `mac-x64.zip` |

서명하지 않은 앱이라 처음 열 때 경고가 뜹니다.

- Windows: 추가 정보 → 실행
- Mac: 한 번 연 뒤 시스템 설정 → 개인정보 보호 및 보안 → 그래도 열기

Mac 버전은 자동 시험만 거쳤습니다. 문제가 있으면 [이슈](https://github.com/kwanuph/taveuni/issues)에 남겨 주세요.

## 시작하기

1. 앱을 열고 **연결**을 누릅니다.
2. [Anthropic API 키](https://platform.claude.com/settings/keys)를 넣습니다. 쓴 만큼 Anthropic에서 요금을 청구합니다.
3. 컴퓨터에 Claude Code가 없으면 이때 내려받습니다. 약 170MB입니다.

컴퓨터 관리는 연결 없이도 됩니다.

## 컴퓨터 관리

- **요약**: 사용량과 사양을 보여 줍니다. 정리할 파일과 업데이트를 알려 주고 바로 처리합니다. 비운 용량을 기록합니다.
- **자원**: 프로세서, 메모리, 그래픽을 쓰는 프로그램을 보고 끄거나 속도를 낮춥니다.
- **저장 공간**: 캐시, 큰 파일, 중복 파일, 휴지통을 정리합니다.
- **프로그램**: 제거, 업데이트, 시작 프로그램 끄기. 업데이트는 여러 개를 골라 차례로 설치합니다.
- **개발**: AI 도구와 개발 도구의 버전, Git 프로젝트, 실행 중인 서버를 봅니다.
- **세션**: Claude Code 세션마다 상태, 토큰, 사용하는 자원을 봅니다.

지우기 전에 확인합니다. 파일은 휴지통으로 보내고, 캐시는 바로 지웁니다. 캐시 정리와 속도 낮추기는 설정에서 자동으로 바꿀 수 있습니다.

## AI와 작업

![방 화면](docs/room.png)

- **방**: 비서, 직원 일곱, 비평가 셋 가운데 골라 한 명 또는 모두에게 묻습니다.
- **서로 반박, 정리**: 여러 답을 서로 검토하게 하거나 하나로 정리합니다.
- **폴더 연결**: 파일은 승인한 뒤 저장되고, 되돌릴 수 있습니다.
- **결과 화면**: 페이지와 문서를 옆에서 보고 고칩니다.
- **할 일과 결정**: 폴더의 `todo.md`와 `decisions.md`에 기록합니다.
- **첨부**: 그림, PDF, Word, PowerPoint, Excel, 한글(hwpx)

그림의 내용과 숫자는 예시입니다.

## 자료

대화, 설정, API 키, 검사 기록은 이 컴퓨터에만 저장합니다. AI에게 보낸 말과 AI가 읽은 파일은 Anthropic으로 전송됩니다. 비서에게 컴퓨터 상태를 물으면 사양, 프로그램 이름과 크기도 전송됩니다. 이때 파일, 폴더, 프로젝트 이름과 창 제목은 뺍니다. AI 제안을 켜면 같은 정보를 하루 한 번 보냅니다. API 키로 연결하면 AI 제안은 꺼진 채 시작합니다.

- Windows: `%APPDATA%\Taveuni`
- Mac: `~/Library/Application Support/Taveuni`

## 소스로 실행

Node.js 20 이상이 필요합니다.

```
npm install
npm start
```

브라우저에서 <http://127.0.0.1:4317>을 엽니다.

## 라이선스

코드는 [MIT](LICENSE)입니다. Taveuni라는 이름과 캐릭터 그림(`public/cast`, `public/icon.png`, `build/icon.*`)은 이 앱과 함께 쓸 때만 허용합니다.

Anthropic이 만든 앱이 아닙니다.
