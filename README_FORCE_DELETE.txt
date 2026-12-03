BP ONE 설비보전 강제 물리 삭제

주의
- 이 버전은 canceled 처리 없이 module_records 행을 실제 DELETE 합니다.
- 삭제 후 복구하려면 기존 백업이 필요합니다.

적용
1. Supabase SQL Editor에서 00_FORCE_DELETE_SETUP.sql 전체 실행
2. 전체 웹파일 Vercel 재배포
3. Ctrl+F5
4. 앱 완전 종료 후 재실행
5. 삭제할 작업 수정창에서 삭제 실행

검색 기준
- record_id / payload id 우선
- 없으면 작업일과 현재 화면 필드의 일치 점수로 가장 가까운 최신 1건 선택
- maintenance_task와 maintenance_legacy 모두 대상
