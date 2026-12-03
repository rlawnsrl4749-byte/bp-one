BP ONE Vercel AI 포함 배포본

포함 내용
- BP ONE 전체 웹파일
- Vercel 서버 함수 /api/parse-order-message
- Supabase 로그인 세션 검증
- OpenAI 텍스트/이미지 분석
- 프롬프트 Supabase 저장
- 비밀번호 전환/초기화 기능 유지
- 사진 Storage 기능 유지

필수 설정
Vercel 프로젝트 > Settings > Environment Variables

Name:
OPENAI_API_KEY

Value:
OpenAI API 키

적용 대상:
Production
Preview도 테스트하려면 Preview에도 체크

중요
환경변수를 등록하거나 변경한 뒤 반드시 다시 배포해야 합니다.

배포 순서
1. 압축 해제
2. 파일 전체를 Vercel 프로젝트에 배포
3. Vercel 환경변수 OPENAI_API_KEY 등록
4. Redeploy
5. Ctrl+F5 후 재로그인
6. 출고·재고 > AI 발주 입력 테스트

Supabase parse-order-message Edge Function은 이 버전에서 사용하지 않습니다.
