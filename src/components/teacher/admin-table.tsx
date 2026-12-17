'use client'

import { Fragment, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface AdminColumn<T> {
  key: string
  label: string
  className?: string
  render: (row: T) => ReactNode
}

export function AdminPageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return <div className="admin-page-header mb-5 flex flex-wrap items-start justify-between gap-4"><div><h1 className="font-semibold">{title}</h1>{description && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</p>}</div>{actions && <div className="flex flex-wrap items-center gap-2 self-center">{actions}</div>}</div>
}

export function AdminNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm text-destructive">{message}{onRetry && <Button variant="outline" size="sm" onClick={onRetry}>重试</Button>}</div>
}

export function AdminTable<T>({ rows, columns, rowKey, emptyText = '暂无数据', pageSize = 20, pagination = true, renderExpanded }: {
  rows: T[]; columns: AdminColumn<T>[]; rowKey: (row: T) => string; emptyText?: string; pageSize?: number; pagination?: boolean
  renderExpanded?: (row: T) => ReactNode | null
}) {
  const [page, setPage] = useState(1)
  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const current = Math.min(page, pages)
  const visible = pagination ? rows.slice((current - 1) * pageSize, current * pageSize) : rows
  return <div className="admin-data-table min-w-0 overflow-hidden rounded-xl border border-border bg-card">
    <div className="overflow-x-auto overscroll-x-contain"><table className="w-full text-left text-sm"><thead className="border-b border-border bg-muted/60 text-muted-foreground"><tr>{columns.map(column => <th key={column.key} scope="col" className={cn('whitespace-nowrap px-4 py-3 text-xs font-medium md:max-2xl:px-3', column.className)}>{column.label}</th>)}</tr></thead>
      <tbody className="divide-y divide-border">{visible.map(row => {
        const expanded = renderExpanded?.(row)
        return <Fragment key={rowKey(row)}><tr className="hover:bg-muted/30">{columns.map(column => <td key={column.key} className={cn('px-4 py-3.5 align-middle md:max-2xl:px-3', column.className)}>{column.render(row)}</td>)}</tr>{expanded && <tr className="bg-muted/25"><td colSpan={columns.length} className="px-4 py-3 md:max-2xl:px-3">{expanded}</td></tr>}</Fragment>
      })}</tbody>
    </table>{visible.length === 0 && <div className="px-5 py-14 text-center text-sm text-muted-foreground">{emptyText}</div>}</div>
    {pagination && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground"><span>共 {rows.length} 条 · 每页 {pageSize} 条</span><div className="flex items-center gap-3"><Button variant="outline" size="sm" disabled={current === 1} onClick={() => setPage(current - 1)}>上一页</Button><span>{current} / {pages}</span><Button variant="outline" size="sm" disabled={current === pages} onClick={() => setPage(current + 1)}>下一页</Button></div></div>}
  </div>
}
