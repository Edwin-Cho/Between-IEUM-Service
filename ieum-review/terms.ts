/** What the owner still has to fill in. While one of these is empty, both texts call themselves a draft. */
export const gaps = {
  '시행일': '',
  '운영자 이름': '',
  '문의 주소': '',
  '개인정보 보호책임자 이름': '',
  '개인정보 보호책임자 연락처': '',
  '저장 지역': '',
  '메일 회사와 연락처, 나라, 보관 기간': '',
  '화면을 제공하는 회사와 연락처, 나라, 보관 기간': '',
}
/** The date of the terms that people agree to. A new date asks everyone once more. */
export const TERMS = '2026-12-23'
export const MIN_AGE = 19
export const isDraft = Object.values(gaps).some(value => !value)
