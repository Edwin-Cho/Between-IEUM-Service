import { useState } from 'react'

interface AvatarProps {
  avatarUrl?: string | null
  name: string
  className?: string
  alt?: string
}

function AvatarImage({ avatarUrl, name, className, alt = '' }: AvatarProps) {
  const [failed, setFailed] = useState(false)
  return (
    <span className={className} aria-hidden={!alt || undefined}>
      {avatarUrl && !failed ? (
        <img alt={alt} src={avatarUrl} referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        <span aria-label={alt ? '기본 프로필 아이콘' : undefined}>{Array.from(name.trim())[0] || '•'}</span>
      )}
    </span>
  )
}

/** Avatar URLs are supplied only by the repository's validated profile mapping. */
export function ProfileAvatar(props: AvatarProps) {
  return <AvatarImage key={props.avatarUrl ?? 'initial'} {...props} />
}
