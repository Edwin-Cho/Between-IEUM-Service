// Editorial examples only: gallery groups are not recommendation filters or restaurants.
export const FOOD_PHOTO_GROUPS = [
  { label: '한식', photos: [
    { slug: 'bibimbap', name: '비빔밥' },
    { slug: 'kimchi-jjigae', name: '김치찌개' },
    { slug: 'samgyeopsal', name: '삼겹살' },
    { slug: 'naengmyeon', name: '냉면' },
  ] },
  { label: '일식', photos: [
    { slug: 'nigiri', name: '모둠 초밥' },
    { slug: 'tonkatsu', name: '돈카츠' },
    { slug: 'shoyu-ramen', name: '쇼유 라멘' },
    { slug: 'kitsune-udon', name: '유부 우동' },
  ] },
  { label: '중식', photos: [
    { slug: 'jajangmyeon', name: '짜장면' },
    { slug: 'jjamppong', name: '짬뽕' },
    { slug: 'mapo-tofu', name: '마파두부' },
    { slug: 'fried-rice', name: '볶음밥' },
  ] },
  { label: '양식', photos: [
    { slug: 'cream-pasta', name: '크림 파스타' },
    { slug: 'margherita', name: '마르게리타 피자' },
    { slug: 'steak', name: '스테이크' },
    { slug: 'mushroom-risotto', name: '버섯 리조또' },
  ] },
  { label: '분식', photos: [
    { slug: 'tteokbokki', name: '떡볶이' },
    { slug: 'eomuk', name: '어묵' },
    { slug: 'sundae', name: '순대' },
    { slug: 'hotteok', name: '호떡' },
  ] },
  { label: '디저트', photos: [
    { slug: 'strawberry-cake', name: '딸기 케이크' },
    { slug: 'financier-latte', name: '휘낭시에와 라테' },
    { slug: 'blueberry-toast', name: '블루베리 토스트' },
    { slug: 'patbingsu', name: '팥빙수' },
  ] },
] as const

export type FoodPhoto = (typeof FOOD_PHOTO_GROUPS)[number]['photos'][number]
export type FoodPhotoSlug = FoodPhoto['slug']

const photos: readonly FoodPhoto[] = FOOD_PHOTO_GROUPS.flatMap<FoodPhoto>((group) => group.photos)

export function findFoodPhoto(slug?: FoodPhotoSlug) {
  return slug ? photos.find((photo) => photo.slug === slug) : undefined
}

export function foodPhotoUrl(photo: FoodPhoto) {
  return `/demo-media/food/${photo.slug}.webp`
}
