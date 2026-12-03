BP ONE 설비보전 삭제 실제 DB 기록번호 수정

원인
- 기존 payload.id와 Supabase module_records.record_id가 서로 다른 데이터가 존재
- 화면에서는 payload.id를 사용해 삭제 요청
- DB에서는 record_id가 달라 실제 내용이 남아 있었음

수정
- 모든 조회 레코드에 실제 DB record_id를 __recordId / dbRecordId로 강제 저장
- 삭제 시 __recordId를 최우선 사용
- 수정창을 열 때 실제 record_id를 별도 보관
- 삭제 후 canceled=true 상태 재검증
- 삭제 완료 후 캐시 초기화 및 목록 재조회

적용
1. 전체 파일 Vercel 재배포
2. Ctrl+F5
3. 앱 완전 종료 후 재실행
4. 설비보전 수정창에서 삭제 테스트
