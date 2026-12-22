import { PagePlaceholder } from '../app/PagePlaceholder'

export default function CreateMeetingPage() {
  return (
    <PagePlaceholder
      title="동행 모집글 작성"
      route="/meetings/new"
      owner="팀원 C · feat/meeting-manage-profile"
      description="제목, 메뉴 카테고리, 지역·장소, 일시, 최대 인원, 소개를 입력해 함께 식사할 사람을 모집해요."
    />
  )
}