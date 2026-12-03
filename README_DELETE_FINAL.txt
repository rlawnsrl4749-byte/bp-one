BP ONE 설비보전 삭제·취소 최종 수정

이번 수정은 기존 onclick 방식 대신 document 캡처 이벤트로 버튼을 직접 처리합니다.

취소
- m83TaskCancel 클릭 즉시 모달 제거
- 첨부 대기파일 초기화

삭제
- 현재 편집 중인 task의 id/recordId/record_id 탐색
- ID가 없으면 작업일+제목으로 DB에서 record_id 보조 검색
- maintenance_task를 canceled=true로 안전 삭제
- 삭제 후 목록 자동 새로고침

적용
1. 전체 파일 Vercel 재배포
2. Ctrl+F5
3. 앱 완전 종료 후 재실행
4. 설비보전 수정창에서 취소/삭제 테스트
