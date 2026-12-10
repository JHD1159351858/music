import type { Composer } from './composers'

export type MapKind = 'china' | 'europe'
export const CHINA_MAP_REVISION = 'china-ne-50m'
export const LEGACY_CHINA_MAP_REVISION = 'china-gs2023-2767'
export const WESTERN_MAP_REVISION = 'western-ne-50m'
export const WESTERN_FULL_MAP_REVISION = 'western-world-geography'
export type MapRevision = typeof CHINA_MAP_REVISION | typeof LEGACY_CHINA_MAP_REVISION | typeof WESTERN_MAP_REVISION | typeof WESTERN_FULL_MAP_REVISION

export interface MapMusician extends Composer {
  correctedLocation?: string
  origin: 'builtin' | 'custom'
  map_kind: MapKind
  map_revision: MapRevision | null
  teacher_id: string | null
  avatar_file_id: string | null
}

export type MapMusicianInput = Omit<Composer, 'id' | 'avatar' | 'almanac' | 'portrait'> & {
  x: number
  y: number
  map_kind: MapKind
  avatar_file_id: string | null
  avatar_receipt?: string
}
