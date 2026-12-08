import { chinaMapPoint } from '@/lib/china-map'
import type { MapPoint } from './map-viewport-math'
import { transformArtworkPoint } from './artwork-projection'

export const CHINA_ARTWORK_SIZE = { width: 1920, height: 1072 }

// Landmarks measured on the illustrated face, excluding its raised gold edge.
// The four frame corners keep saved points reversible even outside the mainland.
const landmarks = [
  [70, 55, 0, 0], // 西北画框
  [139, 55, 1920, 0], // 东北画框
  [139, 16, 1920, 1072], // 东南画框
  [70, 16, 0, 1072], // 西南画框
  [73.5, 39.5, 350, 352], // 帕米尔西缘
  [87.8, 49.2, 617, 166], // 阿尔泰北缘
  [96.4, 42.7, 783, 305], // 新疆东北角
  [122.3, 53.5, 1275, 117], // 漠河北缘
  [134.77, 48.37, 1550, 222], // 抚远东缘
  [124.4, 40.1, 1369, 375], // 鸭绿江口
  [122.7, 37.4, 1308, 444], // 山东半岛东端
  [121.8, 31.4, 1304, 585], // 长江口
  [120.95, 23.7, 1282, 736], // 台湾中部
  [113.55, 22.2, 1154, 758], // 珠江口西岸
  [109.7, 19.2, 1048, 816], // 海南中部
  [102.83, 24.88, 888, 684], // 云南昆明一带
  [80.3, 30.4, 444, 530], // 西藏西南缘
  [103, 30.5, 916, 562], // 四川盆地西侧
  [108.6, 35.8, 1014, 455], // 陕西中部
  [114.26, 30.55, 1143, 576], // 湖北东部
].map(([longitude, latitude, x, y]) => ({
  stored: chinaMapPoint(longitude, latitude),
  artwork: { x: x * 100 / CHINA_ARTWORK_SIZE.width, y: y * 100 / CHINA_ARTWORK_SIZE.height },
}))

// Use the same landmark triangles in both directions so placement and display agree.
const triangles = [
  [1, 7, 0], [7, 9, 18], [3, 14, 2], [2, 8, 1], [9, 8, 2], [8, 7, 1],
  [7, 8, 9], [11, 9, 2], [7, 5, 0], [15, 14, 3], [16, 15, 3], [9, 10, 18],
  [11, 10, 9], [10, 19, 18], [19, 10, 11], [5, 4, 0], [4, 5, 16], [4, 3, 0],
  [4, 16, 3], [5, 6, 16], [6, 7, 18], [6, 5, 7], [12, 19, 11], [14, 12, 2],
  [12, 11, 2], [19, 17, 18], [17, 19, 15], [17, 6, 18], [17, 15, 16], [6, 17, 16],
  [13, 12, 14], [12, 13, 19], [15, 13, 14], [19, 13, 15],
]

export function chinaArtworkPoint(point: MapPoint, from: 'stored' | 'artwork'): MapPoint {
  return transformArtworkPoint(point, landmarks, triangles, from) ?? point
}
