BP ONE 설비보전 삭제 DB 직접검색 수정본

원인
- 화면 작업번호와 module_records.record_id가 다른 이전자료가 존재
- 브라우저에서 기록번호를 찾는 방식으로는 삭제 불가

수정
- Supabase SQL 함수가 DB 내부에서 직접 작업 검색
- record_id, payload.id, payload.recordId, taskId 확인
- 못 찾으면 작업일 + 제목 + 설비로 검색
- 최종적으로 작업일 + 제목으로 검색
- 찾은 레코드를 canceled=true로 안전 삭제

적용
1. Supabase SQL Editor에서 00_DELETE_FUNCTION_SETUP.sql 전체 실행
2. 전체 웹파일을 Vercel에 재배포
3. Ctrl+F5
4. 앱 완전 종료 후 재실행
5. 설비보전 작업 삭제 테스트
