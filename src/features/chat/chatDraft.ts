/** 같은 탭에서 계정을 바꾸어도 다른 사용자의 작성 내용을 복원하지 않습니다. */
export function chatDraftKey(meetingId: string, userId: string): string {
  return 'ieum.draft.chat.' + JSON.stringify([userId, meetingId])
}

export function readChatDraft(meetingId: string, userId: string, storage?: Pick<Storage, 'getItem'>): string {
  try {
    return (storage ?? sessionStorage).getItem(chatDraftKey(meetingId, userId)) ?? ''
  } catch {
    return ''
  }
}

export function writeChatDraft(
  meetingId: string,
  userId: string,
  text: string,
  storage?: Pick<Storage, 'setItem' | 'removeItem'>,
): void {
  try {
    const drafts = storage ?? sessionStorage
    if (text) drafts.setItem(chatDraftKey(meetingId, userId), text)
    else drafts.removeItem(chatDraftKey(meetingId, userId))
  } catch {
    // 저장소를 사용할 수 없는 경우 초안 보존만 생략
  }
}
