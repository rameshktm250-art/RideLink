#!/usr/bin/env python3
"""
Builds the offline road network for Gen3 Connect from an OpenStreetMap extract (Sri Lanka).

  python3 tools/build_roads.py sri-lanka-latest.osm.pbf lk-roads.bin

Graph: a vertex wherever roads meet or a road ends; an edge for each piece of road between two vertices,
with its shape (simplified to ~4 m), length, motorcycle speed, one-way / roundabout flags and street name.
Expressways (motorway) are left out: motorcycles may not use them in Sri Lanka.

Binary layout, little-endian, every block 4-byte aligned:
  'LKR1', uint32 nV, nE, nG, nNames, nameBytes
  int32 vLat[nV], vLon[nV]        (degrees * 1e6)
  uint32 eA[nE], eB[nE]; float32 eLen[nE] (m); uint32 eName[nE] (0xFFFFFFFF = none); uint32 eGeo[nE+1]
  int32 gLat[nG], gLon[nG]        (shape points between A and B, in A->B order)
  uint32 nameOff[nNames+1]
  uint8 eSpd[nE] (km/h), eFlags[nE] (1 one-way A->B, 2 roundabout)  + padding to 4
  utf8 names
"""
import math
import struct
import sys
from array import array

import osmium

SPEED = {
    'trunk': 55, 'trunk_link': 40, 'primary': 50, 'primary_link': 38, 'secondary': 45, 'secondary_link': 35,
    'tertiary': 38, 'tertiary_link': 30, 'unclassified': 30, 'residential': 24, 'living_street': 12,
    'road': 25, 'service': 14,
}
NO = {'no', 'private'}


def keep(tags):
    hw = tags.get('highway')
    if hw not in SPEED:
        return None
    if hw == 'service' and tags.get('service') in ('parking_aisle', 'drive-through', 'emergency_access'):
        return None
    if tags.get('access') in NO or tags.get('motorcycle') in NO or tags.get('motor_vehicle') in NO or tags.get('vehicle') in NO:
        if tags.get('motorcycle') not in ('yes', 'designated', 'permissive'):
            return None
    if tags.get('area') == 'yes':
        return None
    return hw


class Ways(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.ways = []  # (refs, lats, lons, hw, oneway, roundabout, name)
        self.use = {}

    def way(self, w):
        hw = keep(w.tags)
        if not hw:
            return
        try:
            refs = [n.ref for n in w.nodes]
            lats = [n.lat for n in w.nodes]
            lons = [n.lon for n in w.nodes]
        except osmium.InvalidLocationError:
            return
        if len(refs) < 2:
            return
        ow = w.tags.get('oneway')
        rb = w.tags.get('junction') in ('roundabout', 'circular')
        one = 0
        if ow in ('yes', 'true', '1') or rb:
            one = 1
        elif ow == '-1':
            one = -1
        name = w.tags.get('name:en') or w.tags.get('name') or w.tags.get('ref') or ''
        self.ways.append((refs, lats, lons, hw, one, rb, name))
        for i, r in enumerate(refs):
            # ends count double so they always become vertices
            self.use[r] = self.use.get(r, 0) + (2 if i in (0, len(refs) - 1) else 1)


def hav(a1, o1, a2, o2):
    R = 6371008.8
    p1, p2 = math.radians(a1), math.radians(a2)
    d = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(o2 - o1) / 2) ** 2
    return 2 * R * math.asin(min(1, math.sqrt(d)))


def simplify(pts, tol=4.0):
    """Douglas-Peucker on (lat, lon) pairs, tolerance in metres. Keeps both ends."""
    if len(pts) < 3:
        return pts
    k = math.cos(math.radians(pts[0][0]))
    xy = [(p[1] * 111320 * k, p[0] * 110540) for p in pts]
    keepf = [False] * len(pts)
    keepf[0] = keepf[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        i, j = stack.pop()
        ax, ay = xy[i]
        bx, by = xy[j]
        dx, dy = bx - ax, by - ay
        L = dx * dx + dy * dy
        best, bi = -1.0, -1
        for m in range(i + 1, j):
            px, py = xy[m]
            if L == 0:
                d = (px - ax) ** 2 + (py - ay) ** 2
            else:
                t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L))
                d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
            if d > best:
                best, bi = d, m
        if bi >= 0 and best > tol * tol:
            keepf[bi] = True
            stack.append((i, bi))
            stack.append((bi, j))
    return [p for p, f in zip(pts, keepf) if f]


def main(src, dst):
    h = Ways()
    h.apply_file(src, locations=True)
    vid = {}
    vlat, vlon = array('i'), array('i')

    def vertex(ref, lat, lon):
        v = vid.get(ref)
        if v is None:
            v = vid[ref] = len(vlat)
            vlat.append(round(lat * 1e6))
            vlon.append(round(lon * 1e6))
        return v

    names = {'': None}
    name_list = []
    eA, eB, eName, eGeo = array('I'), array('I'), array('I'), array('I', [0])
    eLen = array('f')
    eSpd, eFlags = bytearray(), bytearray()
    gLat, gLon = array('i'), array('i')

    for refs, lats, lons, hw, one, rb, name in h.ways:
        if one == -1:
            refs, lats, lons, one = refs[::-1], lats[::-1], lons[::-1], 1
        if name not in names:
            names[name] = len(name_list)
            name_list.append(name)
        ni = names[name]
        start = 0
        for i in range(1, len(refs)):
            if i < len(refs) - 1 and h.use[refs[i]] < 2:
                continue
            seg = list(zip(lats[start:i + 1], lons[start:i + 1]))
            length = sum(hav(seg[k][0], seg[k][1], seg[k + 1][0], seg[k + 1][1]) for k in range(len(seg) - 1))
            if length < 0.5 and refs[start] == refs[i]:
                start = i
                continue
            a = vertex(refs[start], *seg[0])
            b = vertex(refs[i], *seg[-1])
            mid = simplify(seg)[1:-1]
            for la, lo in mid:
                gLat.append(round(la * 1e6))
                gLon.append(round(lo * 1e6))
            eA.append(a)
            eB.append(b)
            eLen.append(length)
            eName.append(0xFFFFFFFF if ni is None else ni)
            eGeo.append(len(gLat))
            eSpd.append(SPEED[hw])
            eFlags.append((1 if one == 1 else 0) | (2 if rb else 0))
            start = i

    nameBytes = bytearray()
    nameOff = array('I', [0])
    for n in name_list:
        nameBytes += n.encode('utf-8')
        nameOff.append(len(nameBytes))

    nV, nE, nG = len(vlat), len(eA), len(gLat)
    with open(dst, 'wb') as f:
        f.write(b'LKR1')
        f.write(struct.pack('<5I', nV, nE, nG, len(name_list), len(nameBytes)))
        for arr in (vlat, vlon, eA, eB, eLen, eName, eGeo, gLat, gLon, nameOff):
            f.write(arr.tobytes())  # all little-endian on CI hosts (x86 / arm64)
        u8 = bytes(eSpd) + bytes(eFlags)
        f.write(u8 + b'\0' * ((-len(u8)) % 4))
        f.write(bytes(nameBytes))
    print(f'vertices {nV}  edges {nE}  shape points {nG}  names {len(name_list)}')


if __name__ == '__main__':
    assert sys.byteorder == 'little'
    main(sys.argv[1], sys.argv[2])
