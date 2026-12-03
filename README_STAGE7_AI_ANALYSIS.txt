BP ONE Stage 7 - AI 발주 실제 분석 연결

완료 기능
- parseOrderMessage를 Supabase Edge Function에 연결
- 텍스트 발주 메시지 분석
- 붙여넣기/선택 이미지 최대 3장 분석
- JSON Schema로 출고입력용 결과 반환
- API 키는 웹에 넣지 않고 Supabase Secret에 보관
- 기존 gpt-5.6-luna 표기는 API 모델 gpt-5-mini로 자동 전환

필수 적용 순서

1. Supabase Secret 등록
   Edge Functions > Secrets
   이름: OPENAI_API_KEY
   값: 기존 OpenAI API 키

2. Edge Function 생성
   이름: parse-order-message
   Via Editor에서 parse-order-message.ts 전체를 index.ts에 붙여넣고 배포

3. 함수 설정
   Verify JWT with legacy secret: ON
   로그인 사용자만 분석 가능

4. Vercel 배포
   이 압축의 웹파일 전체 배포
   Ctrl+F5 후 로그아웃/재로그인

5. 테스트
   출고·재고 > AI 발주 입력
   메시지 입력
   OpenAI로 분석하기

주의
- OpenAI API 사용량에 따라 API 비용이 발생합니다.
- ChatGPT 구독과 OpenAI API 결제는 별도입니다.
