# 🌏 Global Dashboard

팀 내부 업무용 대시보드예요. 로그인한 사람만 쓸 수 있고, 업무 데이터는 이 저장소가 아니라 서버(Firebase)에만 있어요.

## 로컬에서 실행

```bash
npm install
npm run dev
```

혼자 테스트할 때는 `.env` 에 `VITE_DATA_MODE=local` 을 넣으면 서버에 연결하지 않고 브라우저에만 저장돼요.

## 배포

- 화면: `main` 에 push 하면 GitHub Pages 로 자동 배포돼요.
- 서버 함수 · 보안 규칙: 저장소 폴더의 `deploy.bat` 을 더블클릭해요 (처음 한 번 `npx firebase-tools login` 필요).

## 기술 스택

Vite + React + TypeScript, Firebase (Auth · Firestore · Storage · Cloud Functions)

설정 방법과 운영 메모는 이 저장소에 두지 않아요. 필요하면 관리자에게 물어봐 주세요.
