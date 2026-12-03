BP ONE Supabase Stage 4 - 사진·첨부파일·휴대폰 카메라

반영 내용
- 휴대폰 카메라 촬영 유지
- 후면 카메라 capture="environment" 유지
- 갤러리 사진 첨부 유지
- PDF·엑셀·워드·텍스트 파일 첨부
- 사진 자동 최적화 기능 유지
- 새 첨부파일을 Supabase Storage 비공개 버킷에 저장
- 조회 시 12시간 유효 서명 URL 자동 생성
- 블루파인 / 파인냉동 회사별 저장 경로 분리

적용 순서
1. Supabase SQL Editor에서 00_STORAGE_SETUP.sql 전체 실행
2. 압축 안의 웹파일 전체를 Vercel에 배포
3. 배포 후 Ctrl+F5
4. 로그아웃 후 다시 로그인
5. 설비보전 > 생산팀 요청등록에서 휴대폰 카메라 촬영 테스트
6. 저장 후 새로고침하고 첨부사진 열기 테스트

중요
- 기존 Google Drive 사진은 아직 그대로 유지됩니다.
- 이번 버전부터 새로 등록하는 사진·파일은 Supabase Storage에 저장됩니다.
- 기존 사진 일괄 이전은 Google Drive 원본 또는 다운로드 ZIP을 기준으로 별도 진행합니다.
