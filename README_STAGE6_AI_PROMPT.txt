BP ONE Stage 6 - AI 발주 프롬프트 복구

수정 내용
- AI 발주 설정 화면에서 기본 프롬프트 자동 표시
- 수정한 모델명과 프롬프트를 Supabase module_records에 실제 저장
- 회사별 프롬프트 분리 저장
- 저장 후 새로고침해도 유지

적용 순서
1. 필요 시 Supabase SQL Editor에서 00_AI_PROMPT_GRANT.sql 실행
2. 이 폴더 전체를 Vercel에 재배포
3. Ctrl+F5
4. 시스템 관리 > AI 발주 설정 확인
5. 프롬프트 저장 후 새로고침하여 유지 확인

주의
- 이번 수정은 프롬프트 설정 저장/불러오기 복구입니다.
- 실제 OpenAI 분석 호출 기능은 별도의 Edge Function 연결이 필요합니다.
