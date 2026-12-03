# 국어과 시수 배정

국어과 교사별 시수·과목 배정 계산 웹앱 (Vite + React + TypeScript). 서버·DB·로그인 없이 브라우저 localStorage에 자동 저장합니다.

## 명령
- `npm run dev` — 개발 서버
- `npm test` — 단위 테스트 (Vitest)
- `npm run build` — 타입 검사 + 빌드
- `npm run deploy` — 빌드 후 Firebase Hosting 배포

## 구조
- `src/lib/` — UI와 분리된 순수 계산 로직
  - `calc.ts` 시수·목표·검증·학급당 학생수·분할 조합
  - `advice.ts` 편차 안내 문구
  - `recommend.ts` 추천 배정 (탐욕 배정 → 이동/맞바꾸기 개선, 여러 시작점, 분할 탐색)
  - `storage.ts` 저장 형식(버전 번호 포함)·가져오기 검증
  - `ops.ts` 데이터 편집 연산
- `src/views/` 화면, `src/components/` 공용 컴포넌트

## Firebase 첫 배포
1. `npx firebase login`
2. `.firebaserc`의 `YOUR_FIREBASE_PROJECT_ID`를 Firebase 콘솔의 프로젝트 ID로 변경
3. `npm run deploy`

## 자동 배포 (GitHub Actions)
`main` 브랜치에 푸시하면 `.github/workflows/deploy.yml`이 테스트 → 빌드 → Firebase Hosting 배포를 자동으로 실행합니다.
테스트나 빌드가 실패하면 배포하지 않습니다. 저장소 Secrets에 `FIREBASE_SERVICE_ACCOUNT_SISU_7B238`(Firebase 서비스 계정 키 JSON)이 있어야 합니다.
