# Manga Pixi (`manga-pixi`)

**PixAI API v2 (`Tsubaki.3`)** 와 **멀티 프로바이더 LLM (기본: Google Gemini)** 을 결합해 배경, 벽지·소품, 등장인물(의상·스타일 변주 포함), 일러스트 삽화, 만화 컷씬 조판까지 한 곳에서 제작할 수 있는 로컬 퍼스트 Next.js 16 스튜디오입니다.

모든 데이터는 로컬 SQLite(`node:sqlite`, 기본 경로 `./data`)와 로컬 파일 시스템에 저장되며, 모든 LLM·PixAI 생성 요청은 서버 기반 비동기 작업 큐(`/api/jobs`)와 토스트·작업 도크 알림으로 동작합니다.

---

## 주요 기능

### 1. 프로젝트 작업 공간 (6단계 워크플로우)
- **0. 화풍 · LoRA** (`src/components/assets/project-style-settings.tsx`)
  - 공통 화풍 메모(`styleNotes`) 설정
  - PixAI 공식 스타일 프리셋 35종 검색/선택 또는 커스텀 스타일 문자열 지정 (`Tsubaki.2` / `Tsubaki.3`)
  - 앱 내 `Tsubaki.3` (`MMDIT26B_MODEL`) 호환 LoRA 실시간 검색, 썸네일/트리거 워드 확인, 가중치 조절 및 다중 적용
  - 프로젝트 **화풍 참고 이미지** 지정 (새 캐릭터·배경·소품 생성 시 외형은 복사하지 않고 그림체·비율만 참조하도록 자동 지시)
- **1. 배경 마스터** (`src/components/assets/backgrounds-manager.tsx`)
  - 간단한 메모만으로 LLM이 공간 구조·질감·조명을 상세 서술하고 영어 태그 및 추천 소품·벽지 후보를 자동 생성
  - PixAI 배경 레퍼런스 이미지 생성 및 로컬 영구 저장
- **2. 벽지 · 소품** (`src/components/assets/elements-manager.tsx`)
  - `wallpaper`, `prop`, `furniture`, `texture`, `architecture`, `other` 카테고리별 개별 레퍼런스 자산 관리 및 추출
- **3. 등장인물 & 의상·스타일 변주** (`src/components/assets/characters-manager.tsx`, `src/components/assets/character-variations-section.tsx`)
  - 캐릭터 외형·복장 상세 서술 및 3면 턴어라운드 캐릭터 시트 생성/업로드
  - 캐릭터별 **의상 · 헤어스타일 · 소품·악세서리 · 분위기·표정** 변주 등록, LLM 변주 서술/태그 생성, 기존 기본 시트를 `Image 1`로 참고해 동일 인물성을 유지한 변주 시트 생성
- **4. 일러스트 삽화** (`src/components/scenes/illustrations-manager.tsx`)
  - 배경, 벽지·소품, 등장인물(인물별 변주 선택 포함)과 구도·배치 메모를 바탕으로 LLM이 장문 PixAI 프롬프트를 컴파일하고 `contextImages`(최대 3장)와 함께 고품질 삽화 생성
- **5. 만화 컷씬 & 편집** (`src/components/scenes/manga-manager.tsx`, `src/components/scenes/panel-inpaint-modal.tsx`, `src/components/scenes/manga-page-composer.tsx`)
  - 5종 만화 레이아웃 템플릿(`4-koma-vertical`, `2x2-grid`, `3-row-dramatic`, `5-panel-manga`, `3-vertical-webtoon`)
  - 페이지 줄거리와 출연 인물(변주 선택 가능) 입력 시 LLM이 컷별 구도·카메라 앵글·말풍선 대사·프롬프트를 일괄 기획
  - 브러시 마스크 캔버스 기반 PixAI AI 부분 편집(`inpaint` / `outpaint`) 및 원본/편집본 전환
  - 말풍선·내레이션 박스 위치/스타일(`speech`, `thought`, `shout`, `narration`) 편집 및 고해상도 PNG 페이지 내보내기

### 2. 멀티 프로바이더 LLM & 비동기 작업 큐
- **멀티 프로바이더 LLM**: 기본 Gemini (`GEMINI_API_KEY`) 외 OpenAI 호환(OpenAI, OpenRouter, Ollama 등) 및 Anthropic 프로바이더 등록·연결 테스트·동적 모델 조회 지원
- **통합 비동기 큐 (`/api/jobs`)**: 브라우저를 새로고침하거나 탭을 이동해도 서버가 백그라운드에서 작업을 완료·복구하며, 완료/실패 시 토스트 알림과 우측 하단 작업 도크에서 즉시 결과 확인

---

## 기술 스택

- **Framework / UI**: Next.js 16.4.6 (`cacheComponents` 활성), React 19.3.0, TypeScript 5, Tailwind CSS 4
- **Database / Storage**: Node.js 내장 `node:sqlite` (`DatabaseSync`, 스키마 v4) + 로컬 디스크 미디어 저장소 (`./data`)
- **AI / Image API**: PixAI API v2 REST Client, Google Gemini API / OpenAI-Compatible / Anthropic 어댑터
- **Testing / Tooling**: Vitest 5.1.2, ESLint 9 (`eslint-config-next`), pnpm 12

---

## 시작하기

### 1. 사전 요구 사항
- Node.js 26+ (내장 `node:sqlite` 사용)
- `pnpm` (v12+)
- `PIXAI_API_KEY` (PixAI API v2 키)
- `GEMINI_API_KEY` (기본 Gemini LLM 프로바이더 사용 시)

### 2. 설치 및 환경 변수 설정

`.env.example`을 참고하여 루트에 `.env.local`을 작성하거나 셸 환경 변수를 설정합니다.

```bash
pnpm install
cp .env.example .env.local
```

| 변수명 | 필수 여부 | 설명 |
| --- | --- | --- |
| `PIXAI_API_KEY` | 필수 | PixAI API v2 Bearer 토큰 (서버 전용) |
| `GEMINI_API_KEY` | 권장 | 기본 Gemini 프로바이더 API 키 (서버 전용) |
| `PIXAI_API_BASE_URL` | 선택 | PixAI API 기본 URL 재정의 (기본: `https://api.pixai.art/v2`) |
| `MANGA_PIXI_DATA_DIR` | 선택 | SQLite DB 및 업로드/생성 이미지 저장 폴더 (기본: `./data`) |

### 3. 개발 및 프로덕션 실행

```bash
# 개발 서버 실행
pnpm dev

# 프로덕션 빌드 및 실행
pnpm build
pnpm start
```

브라우저에서 [http://localhost:3000](http://localhost:3000) 으로 접속합니다.

---

## 검증 및 테스트 명령어

```bash
# TypeScript 타입 체크
pnpm typecheck

# ESLint 검사
pnpm lint

# 단위 및 모킹 통합 테스트 (외부 API 크레딧 소모 없음)
pnpm test

# 라이브 API 연동 테스트 (Gemini 및 PixAI 읽기 API 검증)
# ※ PixAI 유료 이미지 생성 테스트는 PIXAI_RUN_GENERATION_TEST=1 설정 시에만 실행됩니다.
pnpm test:live
```

---

## 디렉터리 구조

```text
src/
├── app/
│   ├── api/
│   │   ├── jobs/              # 비동기 작업 큐 조회/등록/정리
│   │   ├── llm/providers/     # 멀티 프로바이더 LLM CRUD · 모델 조회 · 테스트
│   │   ├── media/             # 로컬 미디어 업로드 · 서빙
│   │   ├── pixai/             # PixAI 헬스 · LoRA 검색/버전 · 이미지 · 태스크
│   │   └── projects/          # 프로젝트 · 배경 · 소품 · 인물/변주 · 일러스트 · 만화 API
│   ├── projects/[id]/         # 프로젝트 스튜디오 워크스페이스 페이지
│   └── page.tsx               # 홈 (프로젝트 관리 · LLM 설정 · PixAI 빠른 테스트)
├── components/
│   ├── assets/                # 화풍/LoRA · 배경 · 소품 · 인물 · 변주 UI
│   ├── jobs/                  # 전역 JobsProvider · 토스트 · 작업 도크 UI
│   └── scenes/                # 일러스트 · 만화 컷씬 · 인페인트 모달 · 페이지 조판기 UI
└── lib/
    ├── db/                    # SQLite 연결, 마이그레이션(v1~v4), 리포지토리
    ├── jobs/                  # 서버 백그라운드 GenerationJobRunner 및 작업 타입
    ├── llm/                   # Gemini / OpenAI 호환 / Anthropic 어댑터 및 LlmService
    ├── pixai/                 # PixAI API v2 클라이언트, 스타일 프리셋 35종, LoRA 검증기
    ├── storage/               # 로컬 미디어 영구 저장소 및 PixAI 업로드 동기화
    └── studio/                # 배경·인물·변주·일러스트·만화 스토리보드 프롬프트 엔진
```
