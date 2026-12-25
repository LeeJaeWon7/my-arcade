# 작업 메모 (Claude용)

사용자는 코딩 초보. 쉬운 한국어로 짧게 답하고, 직접 할 일은 번호로 안내한다.

## 구성
- `/` 포트폴리오: 정적 페이지. GitHub Pages로 공개 https://leejaewon7.github.io/my-arcade/
- `개인과제/` 집알지: 아파트 실거래가 사이트. Render로 공개 https://jibalji.onrender.com (설정 `render.yaml`)
  - `server.js` API 프록시(패키지 없음), `public/js/` data(불러오기·통계) · favorites(관심 단지, localStorage) · ratio(전세가율, 갱신 계약 제외) · chart(SVG) · trade(첫 화면) · detail(단지 상세) · regions(지역 코드)
- 나머지 작품은 `README.md` 참고

## 집알지에서 알아둘 점
- API는 국토교통부 "아파트 매매 실거래가 **상세** 자료"(`RTMSDataSvcAptTradeDev`). 이름이 비슷한 일반 자료는 활용신청이 따로라 이 키로 안 된다.
- 전세·월세는 "아파트 전월세 실거래가 자료"(`RTMSDataSvcAptRent`), 활용신청 완료. 한 응답에 섞여 있고 월세금액이 0이면 전세. 서버가 쓰지 않는 항목을 빼고 압축해 보관한다(무료 서버 메모리 512MB). 관심 단지 카드는 매매·전세·월세·전세가율을 같은 평형으로 맞춰 보여준다.
- 키는 환경 변수 `DATA_GO_KR_KEY`. 값과 요청 URL(키 포함)을 출력하거나 커밋하지 않는다. 키가 없으면 가상 데이터로 동작한다.
- API가 가끔 20초 넘게 응답하지 않는다. 테스트가 멈추면 코드보다 이것을 먼저 의심한다.
- 지역 코드는 2026년 개편 반영(인천, 전남광주통합특별시 12xxx, 화성). 옹진군은 원래 거래가 0건이다.

## 확인과 배포
- 실행: `node 개인과제/server.js` → http://localhost:3000 . 클라우드 세션에서 실제 데이터를 쓸 때는 앞에 `NODE_USE_ENV_PROXY=1`
- 화면 테스트는 `env -u DATA_GO_KR_KEY`로 가상 데이터를 쓰면 빠르다. 휴대폰(390px)과 PC 크기를 모두 본다.
- `main`에 합치기 전에 사용자에게 묻는다. 합치면 Pages는 자동 반영되고, Render는 자동 배포가 안 된다(GitHub 연결은 사용자가 안 하기로 함). 합친 뒤 Manual Deploy를 눌러 달라고 안내하고, 배포 후 공개 사이트를 확인한다.

## 다음 후보
- 사용자와 정하기
