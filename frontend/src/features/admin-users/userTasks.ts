import type { AdminGroup, AdminUser } from '@/types'

export type RowAction = 'edit' | 'credit' | 'review' | 'keys' | 'quota' | 'groups' | 'history' | 'add' | 'subtract' | 'delete'
export type UserTask =
  | { kind: 'create' | 'attributes' }
  | { kind: 'limits' | 'bulkDelete'; ids: number[] }
  | { kind: RowAction; user: AdminUser }
  | { kind: 'replace'; user: AdminUser; group: AdminGroup }
