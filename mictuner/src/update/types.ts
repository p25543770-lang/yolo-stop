export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'no-release'
  | 'not-installed'
  | 'error'

export interface UpdateStatus {
  phase: UpdatePhase
  currentVersion: string
  latestVersion: string | null
  progress: number | null
  checkedAt: string | null
  error: string | null
}

export interface PublishedRelease {
  tagName: string
  url: string
  publishedAt: string | null
  prerelease: boolean
}

export type RepositoryPhase = 'checking' | 'available' | 'none' | 'error'

export interface RepositoryStatus {
  phase: RepositoryPhase
  latestRelease: PublishedRelease | null
  checkedAt: string | null
  error: string | null
}

export interface AppStatusSnapshot {
  update: UpdateStatus
  repository: RepositoryStatus
}
