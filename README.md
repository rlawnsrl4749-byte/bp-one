# BP ONE (블루파인 관리시스템)

Vercel 프로젝트 `bluepine` 운영 소스 저장소.

- `Vercel 운영 소스 가져오기` 워크플로: 현재 운영 배포 파일을 그대로 내려받아(sha1 검증) main 에 커밋
- `Vercel 배포` 워크플로: main 외 브랜치 push 시 미리보기 배포, main 에서 수동 실행 + production 체크 시 운영 배포
- 필요 시크릿: `VERCEL_TOKEN`
