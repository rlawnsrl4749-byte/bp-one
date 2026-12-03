BP ONE Stage 5 비밀번호 기능

적용 기능
1. 기존 직원이 기존 아이디·비밀번호로 최초 로그인
   - 기존 SHA-256(password:salt)을 확인
   - Supabase Auth 계정을 자동 생성·연결
   - 이후에도 같은 비밀번호 사용 가능

2. 본인 비밀번호 변경
   - 왼쪽 사용자 정보 아래 '비밀번호 변경'
   - 현재 비밀번호 확인
   - 영문+숫자 포함 8자 이상

3. 관리자 비밀번호 초기화
   - 시스템 관리 > 사용자 관리
   - 사용자별 '비밀번호 초기화'
   - 시스템이 임시 비밀번호 자동 생성
   - 관리자 화면에 한 번 표시 및 클립보드 복사
   - 임시 비밀번호 로그인 후 강제 변경

적용 순서
A. SQL
- Supabase SQL Editor에서 00_PASSWORD_COLUMNS.sql 실행

B. Edge Functions 배포
- legacy-login-migrate
- admin-reset-password
두 폴더의 index.ts를 Supabase Edge Functions로 배포합니다.
서비스 역할 키는 Edge Function 환경변수에서만 사용하며 웹파일에 넣지 않습니다.

C. Vercel
- 이 압축의 웹파일 전체를 기존 프로젝트에 배포
- Ctrl+F5, 로그아웃 후 다시 로그인

임시 비밀번호 발급 주체
- 통합관리자 또는 관리자
- 비밀번호 문자열은 시스템이 자동 생성
- 관리자는 직원에게 전달만 함
