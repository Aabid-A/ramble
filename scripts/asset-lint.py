#!/usr/bin/env python3
"""Fail on assets that are heavier than they need to be. No dependencies.

  scripts/asset-lint.py            lint the folders in ui.config.json "assets"
  scripts/asset-lint.py <file>...  lint these files

It reads each file's header, so it is fast and needs no image or 3D library:
  format    a format the web has a lighter answer for (gif, ttf, obj, wav, psd, ...)
  weight    a file over its budget for its kind
  size      an image or video with more pixels than any screen shows
  legacy    a PNG or JPEG big enough that AVIF or WebP would matter
  model     a .glb over its triangle, draw-call or texture budget, or left uncompressed
  video     a video that cannot start playing until it has fully downloaded, or a bitrate over budget

Budgets: tests/ui/budgets.json "assets"; override single values under "budgets" in ui.config.json.
One-off exception: list the path (globs work) under "assetIgnore" in ui.config.json, and say why in the PR.
"""
import base64
import fnmatch
import json
import os
import struct
import sys

IMAGES = (".avif", ".webp", ".jpg", ".jpeg", ".png")
KINDS = {
    **{e: "image" for e in IMAGES}, ".svg": "svg", ".woff2": "font", ".glb": "model", ".gltf": "model", ".usdz": "model",
    ".ktx2": "texture", ".basis": "texture", ".hdr": "environment", ".exr": "environment",
    ".mp4": "video", ".webm": "video", ".mp3": "audio", ".m4a": "audio", ".ogg": "audio", ".opus": "audio", ".lottie": "lottie",
}
BANNED = {
    **{e: "serve fonts as woff2" for e in (".ttf", ".otf", ".woff", ".eot")},
    ".gif": "use a muted looping video, or animated AVIF/WebP: a GIF is many times heavier",
    **{e: "export it as .glb, with compressed geometry and KTX2 textures" for e in (".obj", ".fbx", ".dae", ".stl", ".3ds", ".ply")},
    **{e: "encode it as .mp4 (H.264 or AV1) or .webm" for e in (".mov", ".avi", ".mkv", ".wmv")},
    **{e: "encode it as .m4a, .mp3 or .opus" for e in (".wav", ".aiff", ".aif", ".flac")},
    **{e: "export it as AVIF or WebP" for e in (".bmp", ".tif", ".tiff", ".tga")},
    **{e: "a source file does not belong in what the site serves" for e in (".psd", ".ai", ".sketch", ".fig", ".xcf", ".blend", ".c4d", ".spp")},
}


LIGHTER = {
    "image": "Resize it to the largest size it is shown at, as AVIF or WebP.",
    "svg": "Run it through SVGO; if it is still heavy it is an illustration, not an icon: export AVIF.",
    "font": "Subset it to the characters the site uses.",
    "model": "gltf-transform optimize: simplify, compress geometry (meshopt), compress textures (KTX2).",
    "texture": "A smaller size, or ETC1S instead of UASTC.",
    "environment": "A 512px map lights a scene as well as a 1k one; blur hides the rest.",
    "video": "A shorter loop, a lower bitrate, a smaller frame.",
    "audio": "A lower bitrate, or mono.",
    "lottie": "Simplify the paths, or play it as video.",
}


def merge(defaults, mine):
    if isinstance(mine, dict) and isinstance(defaults, dict):
        return {k: merge(defaults.get(k), mine[k]) if k in mine else defaults[k] for k in {**defaults, **mine}}
    return defaults if mine is None else mine


def image_size(data):
    """(width, height) from the first bytes of a PNG, JPEG, GIF, WebP, AVIF or KTX2, or None."""
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", data[16:24])
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return struct.unpack("<HH", data[6:10])
    if data[:2] == b"\xff\xd8":
        i = 2
        while i + 9 < len(data):
            if data[i] != 0xFF:
                i += 1
                continue
            marker = data[i + 1]
            if marker == 0xFF:  # padding before a marker
                i += 1
                continue
            if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                height, width = struct.unpack(">HH", data[i + 5:i + 9])
                return width, height
            if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
                i += 2
                continue
            i += 2 + struct.unpack(">H", data[i + 2:i + 4])[0]
        return None
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        kind = data[12:16]
        if kind == b"VP8 ":
            return struct.unpack("<H", data[26:28])[0] & 0x3FFF, struct.unpack("<H", data[28:30])[0] & 0x3FFF
        if kind == b"VP8L":
            bits = struct.unpack("<I", data[21:25])[0]
            return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
        if kind == b"VP8X":
            return int.from_bytes(data[24:27], "little") + 1, int.from_bytes(data[27:30], "little") + 1
    if data[:12] == b"\xabKTX 20\xbb\r\n\x1a\n":
        return struct.unpack("<II", data[20:28])
    if data[4:8] == b"ftyp":  # AVIF/HEIF: the largest image spatial extent is the picture
        best, at = None, data.find(b"ispe")
        while at != -1 and at + 16 <= len(data):
            size = struct.unpack(">II", data[at + 8:at + 16])
            best = size if best is None or size[0] * size[1] > best[0] * best[1] else best
            at = data.find(b"ispe", at + 4)
        return best
    return None


def boxes(data, start, end):
    """The ISO media boxes between two offsets: (type, body start, body end)."""
    while start + 8 <= end:
        size, kind = struct.unpack(">I4s", data[start:start + 8])
        head = 8
        if size == 1:
            size, head = struct.unpack(">Q", data[start + 8:start + 16])[0], 16
        elif size == 0:
            size = end - start
        if size < head:
            return
        yield kind, start + head, min(end, start + size)
        start += size


def mp4_facts(path):
    """Width, height, seconds and whether playback can start before the download ends."""
    facts = {"width": 0, "height": 0, "seconds": 0.0, "faststart": True}
    size = os.path.getsize(path)
    with open(path, "rb") as f:
        at, seen_mdat = 0, False
        while at + 8 <= size:  # top-level boxes are read one header at a time: the media data can be huge
            f.seek(at)
            head = f.read(16)
            length, kind = struct.unpack(">I4s", head[:8])
            if length == 1:
                length = struct.unpack(">Q", head[8:16])[0]
            elif length == 0:
                length = size - at
            if length < 8:
                break
            if kind == b"mdat":
                seen_mdat = True
            if kind == b"moov":
                facts["faststart"] = not seen_mdat
                f.seek(at)
                moov = f.read(length)
                for k, a, b in boxes(moov, 8, len(moov)):
                    if k == b"mvhd":
                        wide = moov[a] == 1
                        scale, duration = struct.unpack(">IQ" if wide else ">II", moov[a + (20 if wide else 12):a + (32 if wide else 20)])
                        facts["seconds"] = duration / scale if scale else 0.0
                    if k == b"trak":
                        for k2, a2, _ in boxes(moov, a, b):
                            if k2 == b"tkhd":
                                at_size = a2 + (88 if moov[a2] == 1 else 76)
                                w, h = struct.unpack(">II", moov[at_size:at_size + 8])
                                if w and h:
                                    facts["width"], facts["height"] = w >> 16, h >> 16
            at += length
    return facts


def model_facts(path):
    """What a glTF costs to draw: triangles, draw calls, textures and whether it is compressed."""
    with open(path, "rb") as f:
        data = f.read()
    binary = b""
    if data[:4] == b"glTF":
        length = struct.unpack("<I", data[12:16])[0]
        doc = json.loads(data[20:20 + length])
        rest = 20 + length
        if rest + 8 <= len(data):
            binary = data[rest + 8:rest + 8 + struct.unpack("<I", data[rest:rest + 4])[0]]
    else:
        doc = json.loads(data)
    accessors, meshes, views = doc.get("accessors", []), doc.get("meshes", []), doc.get("bufferViews", [])
    count = lambda index: accessors[index].get("count", 0) if index is not None and index < len(accessors) else 0
    triangles = calls = 0
    users = [n for n in doc.get("nodes", []) if "mesh" in n] or [{"mesh": i} for i in range(len(meshes))]
    for node in users:
        instancing = node.get("extensions", {}).get("EXT_mesh_gpu_instancing", {}).get("attributes", {})
        copies = max([count(a) for a in instancing.values()] or [1])
        for prim in meshes[node["mesh"]].get("primitives", []):
            n = count(prim.get("indices", prim.get("attributes", {}).get("POSITION")))
            mode = prim.get("mode", 4)
            triangles += (n // 3 if mode == 4 else max(n - 2, 0) if mode in (5, 6) else 0) * copies
            calls += 1
    textures, embedded = [], False
    for image in doc.get("images", []):
        raw, uri = b"", image.get("uri", "")
        if uri.startswith("data:"):
            embedded, raw = True, base64.b64decode(uri.split(",", 1)[1][:400000])
        elif uri:
            source = os.path.join(os.path.dirname(path), uri)
            if os.path.exists(source):
                with open(source, "rb") as f:
                    raw = f.read(1 << 16)
        elif "bufferView" in image and image["bufferView"] < len(views):
            view = views[image["bufferView"]]
            raw = binary[view.get("byteOffset", 0):view.get("byteOffset", 0) + min(view.get("byteLength", 0), 1 << 16)]
        size = image_size(raw) or (0, 0)
        ktx2 = raw[:12] == b"\xabKTX 20\xbb\r\n\x1a\n" or image.get("mimeType") == "image/ktx2"
        textures.append({"width": size[0], "height": size[1], "ktx2": ktx2})
    used = doc.get("extensionsUsed", [])
    embedded = embedded or any(b.get("uri", "").startswith("data:") for b in doc.get("buffers", []))
    return {
        "triangles": triangles, "calls": calls, "textures": textures, "embedded": embedded,
        "geometry": "draco" if "KHR_draco_mesh_compression" in used else "meshopt" if "EXT_meshopt_compression" in used else None,
        # on the GPU a PNG or JPEG is 4 bytes a pixel whatever its file size; KTX2 stays compressed, about 1
        "memory_mb": sum(t["width"] * t["height"] * (1 if t["ktx2"] else 4) * 4 / 3 for t in textures) / 1048576,
    }


def lint(path, budgets):
    ext = os.path.splitext(path)[1].lower()
    kb = os.path.getsize(path) / 1024
    if ext in BANNED:
        return [("format", f"{ext[1:]}: {BANNED[ext]}")], None
    kind = KINDS.get(ext)
    if ext == ".json":
        with open(path, "rb") as f:
            head = f.read(4096)
        kind = "lottie" if b'"layers"' in head or (b'"v"' in head and b'"fr"' in head) else None
    if kind is None:
        return [], None
    found, note = [], None
    most = budgets["maxKb"][kind]
    if kb > most:
        found.append(("weight", f"{round(kb)} KB, budget {most} KB ({kind}). {LIGHTER[kind]}"))
    with open(path, "rb") as f:
        head = f.read(1 << 18)
    if kind in ("image", "texture"):
        size = image_size(head)
        if size and max(size) > budgets["maxImagePx"]:
            found.append(("size", f"{size[0]}x{size[1]}px; nothing shows more than {budgets['maxImagePx']}px. Resize it"))
        if ext in (".png", ".jpg", ".jpeg") and kb > budgets["legacyImageKb"]:
            found.append(("legacy", f"{round(kb)} KB of {ext[1:].upper()}: convert it to AVIF or WebP"))
    if kind == "svg" and b"data:image/" in head:
        found.append(("format", "a bitmap is embedded in this SVG: ship the bitmap as AVIF or WebP instead"))
    if ext == ".mp4":
        v, b = mp4_facts(path), budgets["video"]
        if not v["faststart"]:
            found.append(("video", "its index is at the end, so it cannot start playing until it has downloaded: re-mux with -movflags +faststart"))
        if max(v["width"], v["height"]) > b["maxPx"]:
            found.append(("size", f"{v['width']}x{v['height']}px; budget {b['maxPx']}px on the long side"))
        if v["seconds"] and kb * 8 / v["seconds"] > b["maxKbps"]:
            found.append(("video", f"{round(kb * 8 / v['seconds'])} kbps, budget {b['maxKbps']}: lower the bitrate or the frame size"))
    if ext in (".glb", ".gltf"):
        m, b = model_facts(path), budgets["model"]
        widest = max([max(t["width"], t["height"]) for t in m["textures"]] or [0])
        note = f"triangles {m['triangles']:,}, draw calls {m['calls']}, geometry {m['geometry'] or 'uncompressed'}, textures {len(m['textures'])}"
        if m["textures"]:
            note += f" (largest {widest}px, about {round(m['memory_mb'], 1)} MB on the GPU, {'KTX2' if all(t['ktx2'] for t in m['textures']) else 'not all KTX2'})"
        if m["triangles"] > b["triangles"]:
            found.append(("model", f"{m['triangles']:,} triangles, budget {b['triangles']:,}: simplify it (gltf-transform simplify) and bake detail into normal maps"))
        if m["calls"] > b["drawCalls"]:
            found.append(("model", f"{m['calls']} draw calls, budget {b['drawCalls']}: join meshes that share a material (gltf-transform join), instance repeats"))
        if widest > b["maxTexturePx"]:
            found.append(("model", f"a {widest}px texture, budget {b['maxTexturePx']}px: resize it (gltf-transform resize)"))
        if m["memory_mb"] > b["textureMb"]:
            found.append(("model", f"about {round(m['memory_mb'])} MB of textures on the GPU, budget {b['textureMb']} MB: fewer, smaller, KTX2"))
        if m["triangles"] > b["compressGeometryAbove"] and not m["geometry"]:
            found.append(("model", "geometry is not compressed: gltf-transform meshopt (or draco)"))
        if any(not t["ktx2"] and max(t["width"], t["height"]) > b["ktx2AbovePx"] for t in m["textures"]):
            found.append(("model", f"a texture over {b['ktx2AbovePx']}px is PNG, JPEG or WebP, which unpacks to full size on the GPU: gltf-transform uastc or etc1s (KTX2)"))
        if m["embedded"]:
            found.append(("model", "data is embedded as base64, a third heavier than the bytes: pack it as .glb"))
    return found, note


def main():
    cfg = json.load(open("ui.config.json", encoding="utf-8"))
    budgets = merge(json.load(open("tests/ui/budgets.json", encoding="utf-8")), cfg.get("budgets", {}))["assets"]
    ignored = cfg.get("assetIgnore", [])
    paths = sys.argv[1:]
    if not paths:
        for root in cfg.get("assets", []):
            for folder, dirs, names in os.walk(root):
                dirs[:] = [d for d in dirs if d not in ("node_modules", ".git")]
                paths += [os.path.join(folder, n) for n in names]
    paths = [p for p in sorted(paths) if not any(fnmatch.fnmatch(p.replace(os.sep, "/"), g) for g in ignored)]
    problems, notes = 0, []
    for path in paths:
        try:
            found, note = lint(path, budgets)
        except (ValueError, KeyError, IndexError, struct.error, OSError) as e:
            found, note = [("format", f"could not be read ({type(e).__name__}): is the file whole?")], None
        if note:
            notes.append(f"  {path}: {note}")
        for rule, message in found:
            problems += 1
            print(f"{path}: {rule}: {message}")
    if notes:
        print("models:\n" + "\n".join(notes))
    if problems:
        print(f"\nasset-lint: {problems} problem(s). Exception: add the path to \"assetIgnore\" in ui.config.json and say why in the PR.")
        return 1
    print(f"asset-lint: {len(paths)} file(s) within budget")
    return 0


if __name__ == "__main__":
    sys.exit(main())
