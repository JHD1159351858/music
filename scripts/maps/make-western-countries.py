"""Export offline music history maps from the pinned, public-domain Natural Earth data.

Generation requires Python 3 and Shapely 2.1.2. Run from any working directory:
    python scripts/maps/make-western-countries.py [original Natural Earth GeoJSON]
"""

import argparse
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen

from shapely import make_valid
from shapely.geometry import Point, box, shape
from shapely.ops import polylabel
from shapely.strtree import STRtree


SOURCE = (
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/"
    "v5.1.2/geojson/ne_50m_admin_0_countries.geojson"
)
SHA256 = "3e458fc036ad0a66411f2c1e6cac49c5d7bfb81cb1123bc513b22511a2b7fdeb"
PROVINCE_LINES_SOURCE = SOURCE.replace("ne_50m_admin_0_countries", "ne_50m_admin_1_states_provinces_lines")
PROVINCE_LINES_SHA256 = "72cca93c850d412628a5da4bc5ebfe21ba4d376eb34611bde6b623ee73f0fdcf"
OUTPUT = Path(__file__).resolve().parents[2] / "public/maps/western-countries.json"
CHINA_OUTPUT = OUTPUT.with_name("china-countries.json")

# west, east, south, north, display width, display height
REGIONS = {
    "europe": (-26, 62, 29, 72, 1100, 760),
    "americas": (-180, -25, -60, 84, 1000, 1150),
    "world": (-180, 62, -60, 84, 1410, 960),
}
WESTERN_CONTINENTS = {"Europe", "North America", "South America"}
CONTEXT_SUBREGIONS = {"Western Asia", "Central Asia", "Southern Asia"}
# Context at Europe's southern/eastern edges. Do not include China or East Asia.
NEIGHBOURS = {
    "DZA", "MAR", "TUN", "LBY", "EGY",
    "TUR", "CYP", "CYN", "GEO", "ARM", "AZE", "SYR", "LBN", "ISR", "PSX",
    "JOR", "IRQ", "IRN", "SAU", "KAZ", "TKM", "UZB",
}


def polygons(geometry):
    if geometry.geom_type == "Polygon":
        if not geometry.is_empty and geometry.area > 0:
            yield geometry
    elif geometry.geom_type in {"MultiPolygon", "GeometryCollection"}:
        for part in geometry.geoms:
            yield from polygons(part)


def colour_by_border(geometries):
    # A single colouring is reused for all regions. A small distance allowance
    # also catches neighbouring features separated by tiny gaps in the source.
    tree = STRtree(geometries)
    neighbours = [
        set(int(index) for index in tree.query(geom, predicate="dwithin", distance=0.06)) - {i}
        for i, geom in enumerate(geometries)
    ]
    colours = {}
    while len(colours) < len(geometries):
        def priority(i):
            return (len({colours[j] for j in neighbours[i] if j in colours}), len(neighbours[i]), -i)
        i = max((index for index in range(len(geometries)) if index not in colours), key=priority)
        used = {colours[j] for j in neighbours[i] if j in colours}
        colours[i] = min(set(range(6)) - used)
    return colours


def point_percent(x, y, bounds):
    west, east, south, north = bounds
    return [
        round(max(0, min(100, (x - west) / (east - west) * 100)), 3),
        round(max(0, min(100, (north - y) / (north - south) * 100)), 3),
    ]


def ring_percent(ring, bounds):
    coords = [point_percent(x, y, bounds) for x, y in ring.coords]
    coords = [coord for i, coord in enumerate(coords) if i == 0 or coord != coords[i - 1]]
    if coords and coords[0] != coords[-1]:
        coords.append(coords[0])
    if len(coords) < 4:
        return None
    return coords


def export_region(features, geometries, colours, region, west, east, south, north, width, height):
    bounds = (west, east, south, north)
    window = box(west, south, east, north)
    tolerance = 0.018 if region == "europe" else 0.06
    countries = []
    for i, (properties, geometry) in enumerate(zip(features, geometries)):
        context = properties["CONTINENT"] not in WESTERN_CONTINENTS and properties["ADM0_A3"] not in NEIGHBOURS
        if context and region != "world":
            continue
        if not geometry.intersects(window):
            continue
        clipped = geometry.intersection(window)
        simplified = list(polygons(clipped.simplify(tolerance, preserve_topology=True)))
        if not simplified:
            continue
        # Largest visible land is a sensible fallback for overseas territories or
        # a source label outside the viewport. Keep the provided point when it
        # lies in the largest visible polygon, preserving familiar label anchors.
        largest = max(simplified, key=lambda part: part.area)
        point = Point(properties["LABEL_X"], properties["LABEL_Y"])
        if not largest.covers(point):
            point = polylabel(largest, tolerance=tolerance)
        projected = []
        for poly in simplified:
            exterior = ring_percent(poly.exterior, bounds)
            if exterior is None:
                continue
            holes = [ring for interior in poly.interiors if (ring := ring_percent(interior, bounds))]
            projected.append([exterior, *holes])
        if not projected:
            continue
        x, y = point_percent(point.x, point.y, bounds)
        countries.append({
            "id": properties["ADM0_A3"],
            "name": properties["NAME_ZH"] or properties["NAME"],
            "polygons": projected,
            "label": {"x": x, "y": y},
            "rank": int(properties["LABELRANK"]) + (6 if context else 0),
            "color": colours[i],
            **({"context": True} if context else {}),
        })
    return {"width": width, "height": height, "countries": countries}


def export_china(features, province_lines):
    # The view bounds are also used for musician coordinates in src/lib/china-map.ts.
    bounds = (70, 139, 16, 55)
    window = box(70, 16, 139, 55)
    paths = []
    for feature in features:
        geometry = shape(feature["geometry"])
        if not geometry.intersects(window):
            continue
        clipped = make_valid(geometry).intersection(window).simplify(0.025, preserve_topology=True)
        rings = [ring_percent(ring, bounds) for part in polygons(clipped) for ring in (part.exterior, *part.interiors)]
        path = "".join("M" + "L".join(f"{x:g},{y:g}" for x, y in ring) + "Z" for ring in rings if ring)
        if path:
            props = feature["properties"]
            china = props["ADM0_A3_CN"] == "CHN" or props["ADM0_A3"] in {"HKG", "MAC"}
            paths.append({"id": props["ADM0_A3"], "path": path, "context": not china})
    paths.sort(key=lambda item: not item["context"])
    segments = []
    for feature in province_lines:
        if feature["properties"]["ADM0_A3"] != "CHN":
            continue
        geometry = shape(feature["geometry"]).simplify(0.025)
        lines = geometry.geoms if geometry.geom_type == "MultiLineString" else [geometry]
        for line in lines:
            points = [point_percent(x, y, bounds) for x, y in line.coords]
            segments.append("M" + "L".join(f"{x:g},{y:g}" for x, y in points))
    return {"width": 1200, "height": 828, "paths": paths, "provinceBoundaries": "".join(segments)}


def read_source(file, url, checksum):
    if file:
        raw = file.read_bytes()
    else:
        with urlopen(url, timeout=60) as response:
            raw = response.read()
    if hashlib.sha256(raw).hexdigest() != checksum:
        raise ValueError(f"Natural Earth source does not match the pinned release checksum: {url}")
    return json.loads(raw)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", nargs="?", type=Path, help="Use a local copy of the countries GeoJSON.")
    parser.add_argument("--province-lines", type=Path, help="Use a local copy of the province boundary lines GeoJSON.")
    args = parser.parse_args()
    source = read_source(args.file, SOURCE, SHA256)
    province_lines = read_source(args.province_lines, PROVINCE_LINES_SOURCE, PROVINCE_LINES_SHA256)
    features, geometries = [], []
    for feature in source["features"]:
        props = feature["properties"]
        if (
            props["CONTINENT"] in WESTERN_CONTINENTS | {"Africa"}
            or props["ADM0_A3"] in NEIGHBOURS
            or props["CONTINENT"] == "Asia" and props["SUBREGION"] in CONTEXT_SUBREGIONS
        ):
            features.append(props)
            geometries.append(make_valid(shape(feature["geometry"])))
    colours = colour_by_border(geometries)
    result = {
        "source": {"dataset": "Natural Earth 1:50m Admin 0 Countries", "release": "5.1.2", "sha256": SHA256},
        "regions": {
            name: export_region(features, geometries, colours, name, *region)
            for name, region in REGIONS.items()
        },
    }
    OUTPUT.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    CHINA_OUTPUT.write_text(json.dumps(export_china(source["features"], province_lines["features"]), separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{OUTPUT}: {OUTPUT.stat().st_size:,} bytes")
    print(f"{CHINA_OUTPUT}: {CHINA_OUTPUT.stat().st_size:,} bytes")
    for name, region in result["regions"].items():
        print(f"{name}: {len(region['countries'])} countries and regions")


if __name__ == "__main__":
    main()
