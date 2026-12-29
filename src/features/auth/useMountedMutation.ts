import { useEffect, useRef } from 'react'

/** 계정별로 key를 부여한 페이지가 내려간 이후 오래된 성공/실패 토스트를 표시하지 않음. */
export function useMountedMutation() {
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  return mounted
}
