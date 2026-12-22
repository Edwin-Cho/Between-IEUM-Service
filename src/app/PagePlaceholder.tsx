import type { ReactNode } from 'react'
import styles from './PagePlaceholder.module.css'

interface PagePlaceholderProps {
  title: string
  route: string
  owner: string
  description: string
  children?: ReactNode
}

/** Phase 0 임시 화면 — 각 담당 팀원이 페이지를 구현하면 사용하지 않게 됩니다. */
export function PagePlaceholder({ title, route, owner, description, children }: PagePlaceholderProps) {
  return (
    <section className={styles.placeholder} aria-labelledby="page-title">
      <p className={styles.meta}>
        <code>{route}</code> · {owner}
      </p>
      <h1 id="page-title" className={styles.title}>
        {title}
      </h1>
      <p className={styles.description}>{description}</p>
      {children}
    </section>
  )
}
