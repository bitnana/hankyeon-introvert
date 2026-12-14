// 1부 익명 설문 기본 문항(예시 40개). 오너의 100문항 원문이 오면 관리자 화면 "준비 → 문항 DB → 붙여넣기"로 바꿉니다.
// 카테고리: A 내향인 일상·배터리 공감 / B 소소한 취향·밸런스 / C 상상력·감성 한 줄 / D 모임·관계·가벼운 호기심
// 유형: choice(객관식, 보기 2~5개) / balance(밸런스 A·B) / text(짧은 주관식 한 줄)
window.INTRO_QUESTIONS = {
  questions: [
    // ── A. 내향인 일상·배터리 공감 ──
    { id: 'a01', cat: 'A', type: 'choice', text: '약속이 갑자기 취소됐을 때 내 속마음은?', opts: ['아쉽다', '솔직히 좀 좋다', '이미 이불 속이다', '이럴 줄 알고 안 씻었다'] },
    { id: 'a02', cat: 'A', type: 'choice', text: '사회생활 배터리가 방전되면 나는?', opts: ['말수가 줄어든다', '영혼 없이 웃는다', '화장실로 피신한다', '집 생각만 난다'] },
    { id: 'a03', cat: 'A', type: 'balance', text: '주말에 더 끌리는 쪽은?', opts: ['이틀 내내 집콕', '하루 놀고 하루 집콕'] },
    { id: 'a04', cat: 'A', type: 'choice', text: '전화벨이 울리면 나는?', opts: ['바로 받는다', '끊기면 문자로 답한다', '심호흡부터 한다', '모르는 번호는 없는 번호'] },
    { id: 'a05', cat: 'A', type: 'balance', text: '배터리 충전은 어떻게?', opts: ['아무것도 안 하고 눕기', '혼자 좋아하는 것 하기'] },
    { id: 'a06', cat: 'A', type: 'choice', text: '모임 끝나고 집에 가는 길, 내 배터리는?', opts: ['80% 아직 쌩쌩', '50% 무난', '20% 절전 모드', '1% 겨우 귀가'] },
    { id: 'a07', cat: 'A', type: 'balance', text: '모임이 끝나면 더 좋은 건?', opts: ['역까지 같이 걷기', '인사하고 혼자 걷기'] },
    { id: 'a08', cat: 'A', type: 'text', text: '집에 오자마자 제일 먼저 하는 일은?', opts: [] },
    { id: 'a09', cat: 'A', type: 'text', text: '내 배터리를 가장 빨리 채워 주는 것 하나는?', opts: [] },
    { id: 'a10', cat: 'A', type: 'text', text: '"아, 나 내향인이구나" 싶었던 순간 한 줄', opts: [] },
    // ── B. 소소한 취향·밸런스 ──
    { id: 'b01', cat: 'B', type: 'balance', text: '붕어빵은?', opts: ['팥', '슈크림'] },
    { id: 'b02', cat: 'B', type: 'balance', text: '이불 속 겨울 간식은?', opts: ['귤 한 박스', '군고구마 한 봉지'] },
    { id: 'b03', cat: 'B', type: 'balance', text: '쉬는 날 아침은?', opts: ['눈 떠질 때까지 자기', '일찍 일어나 여유 부리기'] },
    { id: 'b04', cat: 'B', type: 'balance', text: '여행 스타일은?', opts: ['분 단위 계획', '가서 생각하기'] },
    { id: 'b05', cat: 'B', type: 'balance', text: '카페에서 고르는 자리는?', opts: ['창가 자리', '구석 자리'] },
    { id: 'b06', cat: 'B', type: 'choice', text: '겨울 간식 원픽은?', opts: ['붕어빵', '호빵', '군고구마', '어묵'] },
    { id: 'b07', cat: 'B', type: 'choice', text: '집에서 제일 좋아하는 자리는?', opts: ['침대', '소파', '책상 앞', '전기장판 위 바닥'] },
    { id: 'b08', cat: 'B', type: 'balance', text: '라면 면발은?', opts: ['꼬들꼬들', '푹 익혀서'] },
    { id: 'b09', cat: 'B', type: 'choice', text: '드라마·영상 볼 때 나는?', opts: ['몰아서 정주행', '하루 한 편씩', '요약본이면 충분', '본 것만 또 본다'] },
    { id: 'b10', cat: 'B', type: 'text', text: '요즘 나의 소소한 행복 하나는?', opts: [] },
    // ── C. 상상력·감성 한 줄 ──
    { id: 'c01', cat: 'C', type: 'text', text: '오늘의 나를 날씨로 말하면?', opts: [] },
    { id: 'c02', cat: 'C', type: 'text', text: '내 방을 한 단어로 표현하면?', opts: [] },
    { id: 'c03', cat: 'C', type: 'text', text: '하루만 동물로 살 수 있다면 어떤 동물?', opts: [] },
    { id: 'c04', cat: 'C', type: 'text', text: '"겨울 냄새" 하면 떠오르는 것은?', opts: [] },
    { id: 'c05', cat: 'C', type: 'text', text: '지금 순간이동할 수 있다면 어디로?', opts: [] },
    { id: 'c06', cat: 'C', type: 'text', text: '나만 아는 동네의 작은 행복 하나는?', opts: [] },
    { id: 'c07', cat: 'C', type: 'text', text: '눈 오는 날 제일 하고 싶은 일은?', opts: [] },
    { id: 'c08', cat: 'C', type: 'text', text: '어릴 때 내 보물 1호는?', opts: [] },
    { id: 'c09', cat: 'C', type: 'choice', text: '초능력을 하나만 고른다면?', opts: ['순간이동', '투명 인간', '시간 멈추기', '동물과 대화'] },
    { id: 'c10', cat: 'C', type: 'balance', text: '하루 동안 다녀올 수 있다면?', opts: ['10년 전 과거', '10년 뒤 미래'] },
    // ── D. 모임·관계·가벼운 호기심 ──
    { id: 'd01', cat: 'D', type: 'choice', text: '모임 장소에 도착하면 내가 고르는 자리는?', opts: ['구석 자리', '문 가까운 자리', '가운데 자리', '남는 자리 아무 데나'] },
    { id: 'd02', cat: 'D', type: 'choice', text: '처음 본 사람과 엘리베이터에 단둘이!', opts: ['휴대폰을 본다', '층수 숫자를 본다', '날씨 얘기를 꺼낸다', '계단으로 갈 걸 후회한다'] },
    { id: 'd03', cat: 'D', type: 'balance', text: '단톡방에서 나는?', opts: ['읽자마자 답장', '고민하다 내일 답장'] },
    { id: 'd04', cat: 'D', type: 'balance', text: '더 편한 연락은?', opts: ['전화 한 통', '문자 열 통'] },
    { id: 'd05', cat: 'D', type: 'choice', text: '오늘 여기 오기 전 내 마음은?', opts: ['설렜다', '살짝 긴장했다', '취소할까 세 번 고민했다', '일단 왔으니 됐다'] },
    { id: 'd06', cat: 'D', type: 'balance', text: '친해지는 속도는?', opts: ['천천히 오래', '통하면 금방'] },
    { id: 'd07', cat: 'D', type: 'choice', text: '대화가 잠깐 끊기면 나는?', opts: ['조용한 것도 괜찮다', '음료를 마신다', '머릿속으로 주제를 찾는다', '휴대폰을 확인한다'] },
    { id: 'd08', cat: 'D', type: 'text', text: '처음 만난 사람에게 받으면 반가운 질문은?', opts: [] },
    { id: 'd09', cat: 'D', type: 'text', text: '모임에 이런 사람이 있으면 편하다! 한 줄', opts: [] },
    { id: 'd10', cat: 'D', type: 'text', text: '오늘 여기 오기 직전에 하고 있던 일은?', opts: [] },
  ],
  // 회차별 기본 5문항(객관식·밸런스 3 + 주관식 2). 관리자가 고르면 그 선택을 씁니다.
  sets: {
    A: ['d05', 'a01', 'a08', 'b05', 'a10'], // 공감 빙고편: A·B·D 카테고리 위주
    B: ['b01', 'c09', 'c01', 'b04', 'c05'], // 조용한 게임편: B·C 카테고리 위주
  },
};
