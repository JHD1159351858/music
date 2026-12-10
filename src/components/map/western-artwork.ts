import type { MapPoint } from './map-viewport-math'
import { transformArtworkPoint } from './artwork-projection'
import { westernLongitudeFraction, projectWesternCoordinates, westernRegionPointToWorld, type WesternRegion } from './world-map-math'

// Source rectangles in the supplied 1920 × 1072 illustration.
export const westernArtworkFrames = {
  world: { x: 0, y: 0, width: 1920, height: 1072 },
  europe: { x: 817, y: 222, width: 389, height: 249 },
  americas: { x: 265, y: 142, width: 632, height: 706 },
}

const sheet = westernArtworkFrames.world
// Registration landmarks: longitude, latitude, and pixels on the illustration.
const landmarks = [
  [-180, 84, 245, 145], // NW extent of supported coordinates
  [62, 84, 1217, 146], // NE extent
  [62, -60, 1170, 840], // SE extent
  [-180, -60, 211, 840], // SW extent
  [-180, 45, 266, 354], // North Pacific rim
  [-180, 0, 225, 545], // central Pacific
  [-166.7, 54, 335, 318], // Alaska Peninsula
  [-156.5, 71.4, 377, 240], // northern Alaska
  [-130, 54.7, 444, 327], // Alaska–Canada coast
  [-124.7, 48.4, 461, 357], // Strait of Juan de Fuca
  [-122.5, 37.8, 458, 405], // California coast
  [-117.1, 32.5, 470, 427], // US–Mexico Pacific border
  [-97.5, 25.95, 544, 455], // Rio Grande mouth
  [-81.8, 24.6, 611, 459], // south Florida
  [-74.02, 40.7, 652, 393], // New York Harbor
  [-82.4, 42, 611, 390], // Lake Erie west end
  [-89.5, 48, 580, 365], // Lake Superior
  [-95.1, 49, 569, 355], // Lake of the Woods
  [-81, 56, 595, 340], // James Bay
  [-60, 46.7, 701, 368], // Cape Breton
  [-52.5, 47.5, 717, 358], // Newfoundland
  [-81, 72, 624, 236], // Baffin Island
  [-44, 60, 770, 300], // south Greenland
  [-23, 70, 827, 250], // east Greenland
  [-99.1, 19.4, 541, 483], // central Mexico
  [-79.5, 9, 596, 521], // Panama
  [-64, 10.5, 678, 525], // Venezuela coast
  [-80.5, -3.5, 601, 579], // Gulf of Guayaquil
  [-77, -12, 619, 617], // Peru coast
  [-49, -1, 719, 564], // Amazon mouth
  [-35.2, -5.8, 785, 596], // northeast Brazil
  [-43.2, -22.9, 745, 671], // southeast Brazil
  [-58.4, -34.6, 682, 719], // Rio de la Plata
  [-71.6, -33, 637, 704], // central Chile
  [-67.3, -55.9, 648, 807], // Cape Horn
  [-21.94, 64.1, 854, 281], // southwest Iceland
  [-10.4, 51.5, 881, 347], // southwest Ireland
  [-5.7, 50.05, 901, 356], // southwest England
  [-0.1, 51.5, 918, 348], // London
  [-4, 58.6, 906, 318], // northern Scotland
  [-4.8, 48.4, 902, 366], // tip of Brittany
  [-9.5, 38.8, 881, 407], // Portuguese Atlantic coast
  [-5.6, 36, 897, 420], // Strait of Gibraltar
  [-1.8, 43.4, 914, 392], // western Pyrenees
  [3.3, 42.4, 929, 394], // eastern Pyrenees
  [2.35, 48.85, 932, 367], // Paris
  [4.1, 51.9, 941, 348], // Rhine–Meuse delta
  [9.98, 53.55, 957, 345], // lower Elbe
  [7.1, 50.7, 950, 354], // Rhineland
  [13.74, 51.05, 969, 355], // Saxony
  [16.4, 48.2, 980, 369], // Danube at Vienna
  [21, 52.23, 998, 350], // Warsaw
  [12.4, 45.4, 965, 379], // northern Adriatic
  [12.5, 41.9, 970, 396], // Rome
  [15.7, 38, 979, 409], // Strait of Messina
  [23.7, 38, 1008, 412], // southern Greece
  [29, 41, 1024, 401], // Bosporus
  [30.75, 46.5, 1044, 378], // northwest Black Sea
  [30.3, 59.9, 1027, 306], // Gulf of Finland east end
  [25, 60.2, 1017, 304], // southern Finland
  [18.1, 59.3, 984, 319], // Stockholm
  [7, 58, 948, 317], // southern Norway
  [25.8, 71.2, 1023, 248], // North Cape
  [37.6, 55.8, 1068, 328], // Moscow
  [50, 46.7, 1111, 376], // north Caspian
  [32.3, 31.25, 1043, 443], // Suez
  [-17.5, 14.7, 847, 501], // Cap-Vert
  [9.7, 0.4, 956, 578], // Gulf of Guinea
  [18.5, -34.4, 993, 712], // Cape of Good Hope
  [43.4, -11.7, 1086, 612], // Mozambique Channel
  [51.3, 11.9, 1133, 507], // Horn of Africa
  [180, 84, 1628, 147], // northeastern extent
  [180, -60, 1621, 841], // southeastern extent
  [158.4, 52.9, 1503, 346], // Kamchatka Peninsula
  [139.7, 35.7, 1446, 431], // central Japan
  [121.5, 31.2, 1385, 447], // lower Yangtze
  [114.2, 22.3, 1349, 472], // Pearl River estuary
  [87.9, 48.9, 1261, 354], // Altai mountains
  [119.7, 49.2, 1370, 352], // Hulunbuir
  [100.5, 13.7, 1297, 511], // Gulf of Thailand
  [77.2, 28.6, 1213, 459], // northern India
  [77.6, 8.1, 1226, 547], // southern tip of India
  [115.9, -31.9, 1358, 708], // western Australia
  [151.2, -33.9, 1512, 713], // southeastern Australia
  [174.8, -41.3, 1591, 765], // New Zealand
  [131.9, -12.3, 1414, 628], // northern Australia
  [121, 14.6, 1415, 521], // Luzon
  [101.7, 3.1, 1307, 560], // Malay Peninsula
].map(([lon, lat, x, y]) => ({
  stored: { x: (lon + 180) / 360 * 100, y: projectWesternCoordinates(lon, lat, 'world').y },
  artwork: { x: x / sheet.width * 100, y: y / sheet.height * 100 },
}))

// Delaunay triangulation of the geographic landmarks. The same triangles map
// both ways, so saving and reopening a teacher's pin returns to the same spot.
const triangles = [
  [21, 1, 0], [34, 3, 2], [70, 2, 1], [68, 34, 2], [68, 31, 34], [34, 33, 3],
  [21, 23, 1], [69, 70, 67], [68, 69, 67], [70, 69, 2], [69, 68, 2], [7, 21, 0],
  [7, 8, 21], [6, 5, 10], [8, 6, 10], [7, 6, 8], [6, 7, 0], [8, 17, 21],
  [31, 32, 34], [32, 33, 34], [23, 62, 1], [62, 23, 39], [62, 63, 1], [64, 70, 1],
  [63, 64, 1], [57, 64, 63], [29, 20, 26], [20, 29, 66], [66, 30, 67], [30, 68, 67],
  [30, 31, 68], [30, 29, 31], [29, 30, 66], [4, 6, 0], [6, 4, 5], [12, 13, 15],
  [24, 13, 12], [9, 8, 10], [17, 9, 10], [9, 17, 8], [16, 12, 15], [16, 17, 12],
  [18, 16, 15], [17, 18, 21], [16, 18, 17], [22, 23, 21], [70, 65, 67], [64, 65, 70],
  [13, 14, 15], [14, 18, 15], [14, 13, 26], [28, 5, 3], [33, 28, 3], [28, 29, 26],
  [32, 28, 33], [28, 32, 31], [29, 28, 31], [5, 11, 10], [24, 11, 5], [11, 24, 12],
  [11, 17, 10], [17, 11, 12], [41, 20, 66], [41, 22, 20], [61, 62, 39], [57, 56, 64],
  [56, 65, 64], [58, 57, 63], [62, 58, 63], [59, 58, 62], [51, 56, 57], [58, 51, 57],
  [51, 58, 59], [14, 19, 18], [22, 19, 20], [20, 19, 26], [19, 14, 26], [18, 19, 21],
  [19, 22, 21], [27, 24, 5], [28, 27, 5], [27, 28, 26], [38, 61, 39], [22, 35, 23],
  [23, 35, 39], [42, 66, 67], [42, 41, 66], [60, 51, 59], [60, 61, 47], [60, 59, 62],
  [61, 60, 62], [24, 25, 13], [27, 25, 24], [13, 25, 26], [25, 27, 26], [35, 36, 39],
  [41, 36, 22], [36, 35, 22], [65, 54, 67], [54, 42, 67], [40, 36, 41], [56, 55, 65],
  [55, 54, 65], [51, 55, 56], [50, 55, 51], [55, 50, 54], [49, 50, 51], [49, 60, 47],
  [60, 49, 51], [54, 44, 42], [36, 37, 39], [40, 37, 36], [37, 38, 39], [37, 40, 38],
  [40, 45, 38], [44, 43, 42], [42, 43, 41], [43, 40, 41], [43, 45, 40], [45, 43, 44],
  [50, 53, 54], [53, 44, 54], [38, 46, 61], [45, 46, 38], [61, 46, 47], [49, 52, 50],
  [52, 53, 50], [53, 52, 44], [48, 46, 45], [48, 45, 44], [52, 48, 44], [46, 48, 47],
  [48, 49, 47], [48, 52, 49],
  [2, 81, 1], [78, 71, 1], [72, 82, 2], [82, 81, 2], [78, 73, 71],
  [77, 78, 1], [82, 87, 81], [84, 72, 71], [73, 84, 71], [77, 75, 78],
  [87, 79, 81], [79, 87, 86], [87, 85, 86], [85, 87, 82], [79, 80, 81],
  [80, 79, 77], [81, 80, 1], [80, 77, 1], [76, 75, 77], [79, 76, 77],
  [75, 76, 86], [76, 79, 86], [74, 84, 73], [85, 74, 86], [74, 75, 86],
  [74, 73, 78], [75, 74, 78], [74, 83, 84], [83, 74, 85], [83, 85, 82],
  [83, 82, 72], [84, 83, 72],
]

export function westernPointOnArtwork(point: MapPoint, region: WesternRegion): MapPoint {
  const frame = westernArtworkFrames[region]
  const stored = westernRegionPointToWorld(point, region)
  const mapped = transformArtworkPoint({ x: stored.x * westernLongitudeFraction, y: stored.y }, landmarks, triangles, 'stored')
  if (!mapped) throw new RangeError('Western map point outside the registered geography')
  return { x: (mapped.x / 100 * sheet.width - frame.x) / frame.width * 100,
    y: (mapped.y / 100 * sheet.height - frame.y) / frame.height * 100 }
}

export function westernPointFromArtwork(point: MapPoint, region: WesternRegion): MapPoint | null {
  const frame = westernArtworkFrames[region]
  const artwork = { x: (frame.x + point.x / 100 * frame.width) / sheet.width * 100,
    y: (frame.y + point.y / 100 * frame.height) / sheet.height * 100 }
  const full = transformArtworkPoint(artwork, landmarks, triangles, 'artwork')
  if (!full) return null
  const stored = { x: full.x / westernLongitudeFraction, y: full.y }
  if (region === 'world') return stored
  const northWest = westernRegionPointToWorld({ x: 0, y: 0 }, region)
  const southEast = westernRegionPointToWorld({ x: 100, y: 100 }, region)
  return stored.x >= northWest.x - 1e-8 && stored.x <= southEast.x + 1e-8 &&
    stored.y >= northWest.y - 1e-8 && stored.y <= southEast.y + 1e-8 ? stored : null
}
