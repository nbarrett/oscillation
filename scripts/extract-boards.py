import gzip
import json
import sys
from pathlib import Path

import osmium

BOARDS = {
    "cambridge": (52.015, -0.21, 52.345, 0.41),
    "oxford": (51.62, -1.48, 51.89, -1.04),
    "canterbury": (51.14, 0.84, 51.42, 1.31),
}
FIELDS = {"amenity", "emergency", "building", "religion", "name", "tower:type",
          "roof:shape", "railway", "waterway", "power", "boundary", "admin_level",
          "bridge", "tunnel", "route", "highway", "ref"}


class BoardExtract(osmium.SimpleHandler):
    def __init__(self, bounds):
        super().__init__()
        self.south, self.west, self.north, self.east = bounds
        self.elements = []

    def inside(self, p):
        return p.valid() and self.south < p.lat < self.north and self.west < p.lon < self.east

    def record(self, item, kind, points):
        tags = dict(item.tags)
        amenity = tags.get("amenity")
        post = (amenity in {"pub", "school", "college", "telephone"}
                or amenity == "place_of_worship" and tags.get("religion") == "christian"
                or tags.get("emergency") == "phone" or tags.get("building") == "cathedral")
        line = (tags.get("railway") == "rail" or tags.get("waterway") in {"river", "canal"}
                or tags.get("route") == "ferry" and tags.get("motor_vehicle") != "no"
                or tags.get("power") == "line"
                or tags.get("boundary") == "administrative" and tags.get("admin_level") in {"6", "8"}
                or tags.get("bridge") == "yes" and tags.get("ref", "").startswith(("A", "B")) and "highway" in tags)
        if not (post or line):
            return
        locations = [p for p in points if self.inside(p)]
        if not locations:
            return
        obj = {"id": item.id, "type": kind, "tags": {k: v for k, v in tags.items() if k in FIELDS}}
        if line:
            obj["geometry"] = [{"lat": round(p.lat, 6), "lon": round(p.lon, 6)} for p in locations]
        else:
            obj["lat"] = round(sum(p.lat for p in locations) / len(locations), 6)
            obj["lon"] = round(sum(p.lon for p in locations) / len(locations), 6)
        self.elements.append(obj)

    def node(self, node):
        if len(node.tags) and self.inside(node.location):
            self.record(node, "node", [node.location])

    def way(self, way):
        if any(tag in way.tags for tag in ("amenity", "building", "railway", "power", "waterway", "boundary", "route", "bridge")):
            self.record(way, "way", (node.location for node in way.nodes))


def extract(name, source):
    board = BoardExtract(BOARDS[name])
    board.apply_file(source, locations=True)
    data = json.dumps(board.elements, separators=(",", ":")).encode()
    destination = Path(__file__).resolve().parents[1] / "db" / (name + ".osm.json.gz")
    destination.write_bytes(gzip.compress(data, mtime=0))


if __name__ == "__main__":
    extract(*sys.argv[1:])
