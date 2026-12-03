BP ONE 설비보전 삭제 - 이전자료 포함 수정

실제 원인
- 오늘 작업 화면은 maintenance_task + maintenance_legacy를 합쳐서 표시
- 이전 삭제 함수는 maintenance_task만 검색
- maintenance_legacy 자료는 화면에 보이지만 삭제 시 찾지 못함

수정
- maintenance_task와 maintenance_legacy 모두 검색
- record_id / payload id / 날짜+제목 / 날짜+내용 / 날짜+출처+담당자 순서로 검색
- 찾은 실제 모듈의 레코드를 canceled=true 처리

적용
1. Supabase SQL Editor에서 00_DELETE_TASK_AND_LEGACY.sql 실행
2. 전체 웹파일을 Vercel에 재배포
3. Ctrl+F5
4. 앱 완전 종료 후 다시 실행
5. 동일 작업 삭제 테스트
