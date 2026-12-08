// 법제처 검색 API 결과의 "받을 수 있는 혜택" 자리에 실제 혜택이 아니라
// 안내 문장이 들어오는 경우가 있다. 화면에 혜택처럼 보이지 않도록 걸러낸다.
const BOILERPLATE_BENEFIT =
  /법제처 사이트를 확인하세요|법제처 원문에서 상세 내용을 확인하세요/

export function isBoilerplateBenefit(text) {
  return typeof text === 'string' && BOILERPLATE_BENEFIT.test(text)
}
