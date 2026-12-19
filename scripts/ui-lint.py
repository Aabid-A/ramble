#!/usr/bin/env python3
"""Fail on UI code that bypasses the design tokens or moves badly. No dependencies.

  scripts/ui-lint.py            lint the folders in ui.config.json "source"
  scripts/ui-lint.py <file>...  lint these files

Rules (the files in ui.config.json "tokens" are exempt from the raw-* rules):
  raw-colour     a hex, rgb() or hsl() colour, in CSS, markup, a Tailwind [#value] or script ('#1f4fd8', 0x1f4fd8)
  raw-length     a px value in spacing, size, radius or font-size (0 and 1px hairlines are fine)
  raw-motion     a duration, a cubic-bezier() or an ease keyword in CSS; `duration: 0.3` or `ease: '...'` in script
  raw-font       a font-family that names a font instead of var(--font-...)
  font-face      an @font-face without font-display, or with a source that is not woff2
  transition-all `transition: all` animates things you didn't mean to
  layout-motion  a transition on width, height, top, left, margin or padding

One-off exception: put `ui-lint-ignore: <reason>` in a comment on the same line.
"""
import json
import os
import re
import runpy
import subprocess
from pathlib import Path
import sys

STYLE = (".css", ".scss", ".less", ".html", ".vue", ".svelte", ".astro", ".tsx", ".jsx")
SCRIPT = (".ts", ".tsx", ".js", ".jsx", ".mjs", ".mts", ".vue", ".svelte", ".astro")
HEX = r"#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b"
COLOUR = re.compile(HEX + r"|\b(?:rgb|rgba|hsl|hsla|oklch|oklab)\(")
LENGTH_PROP = re.compile(
    r"(?:^|[\s;{\"'])(margin|padding|gap|inset|top|left|right|bottom|width|height|min-width|max-width|"
    r"min-height|max-height|font-size|border-radius|line-height|letter-spacing)(?:-[a-z]+)*\s*:\s*([^;}\n]+)")
PX = re.compile(r"(?<![\w.-])(\d*\.?\d+)px\b")
DURATION = re.compile(r"(?<![\w.-])\d*\.?\d+m?s\b")
EASE = re.compile(r"(?<![\w-])ease(?:-in|-out|-in-out)?(?![\w-])")
MOTION_PROP = re.compile(r"(?:^|[\s;{\"'])(transition|animation)(?:-[a-z]+)*\s*:\s*([^;}\n]+)")
LAYOUT = re.compile(r"(?<![\w-])(width|height|top|left|right|bottom|margin|padding)(?![\w-])")
FONT = re.compile(r"(?:^|[\s;{\"'])font-family\s*:\s*([^;}\n]+)")
FACE = re.compile(r"@font-face\s*\{[^}]*\}", re.S)
ARBITRARY = re.compile(r"[\w:/-]*-\[([^\]\s]+)\]")  # Tailwind: p-[13px], bg-[#fff], duration-[250ms]
SCRIPT_COLOUR = re.compile(r"[\"'`]" + HEX + r"[\"'`]|\b0x[0-9a-fA-F]{6}\b")
SCRIPT_MOTION = re.compile(r"\b(?:duration|delay|stagger)\s*:\s*-?\.?\d|\b(?:ease|easing)\s*:\s*[\"'`\[]")
MESSAGES = {
    "gradient-text": "use a solid text colour with readable contrast",
    "accent-hue": "choose one accent hue per theme, with distinct semantic status colours",
    "emoji-ui": "use a labelled control or an icon from the project set",
    "raw-colour": "use a colour token (var(--ink), var(--accent), ...); in script, read it from the tokens",
    "raw-length": "use a token (var(--space-4), var(--text-md), var(--radius-md), ...)",
    "raw-motion": "use var(--duration-...) and var(--ease-out); in script, import timings from the motion token module",
    "raw-font": "use var(--font-sans), var(--font-display) or var(--font-mono)",
    "font-face": "an @font-face needs font-display (swap or optional) and woff2 sources only",
    "transition-all": "name the properties: transition: opacity var(--duration-base) var(--ease-out)",
    "layout-motion": "animate transform and opacity instead; layout properties stutter",
}


def literal(value):
    """The value with every var(...) removed, nested fallbacks included."""
    while re.search(r"var\([^()]*\)", value):
        value = re.sub(r"var\([^()]*\)", "", value)
    return value


STYLE_RULES = runpy.run_path(str(Path(__file__).with_name("ui-style.py")))["findings"]
IGNORE = re.compile(r"(?:/\*|//|<!--)\s*ui-lint-ignore:\s*[\w][^\n]*")


def lint(path, is_token_file, added):
    found = []
    with open(path, encoding="utf-8", errors="replace") as f:
        text = f.read()
    style, script = path.endswith(STYLE), path.endswith(SCRIPT)
    lines = text.splitlines()
    for locations, rule in STYLE_RULES(text, is_token_file):
        active = locations if added is None else locations & added
        if active and not any(IGNORE.search(lines[n - 1]) for n in locations):
            n = min(active)
            found.append((path, n, rule, lines[n - 1].strip()))
    in_face = False
    for n, line in enumerate(text.splitlines(), 1):
        declares_face = in_face or "@font-face" in line
        in_face = declares_face and "}" not in line.split("@font-face")[-1]
        if IGNORE.search(line):
            continue
        code = re.sub(r"/\*.*?\*/|(?<![:\"'])//.*$", "", line)  # comments may mention anything
        hits = set()
        if style:
            for m in MOTION_PROP.finditer(code):
                value = m.group(2)
                if re.search(r"(?<![\w-])all(?![\w-])", value):
                    hits.add("transition-all")
                if m.group(1) == "transition" and LAYOUT.search(value):
                    hits.add("layout-motion")
                if not is_token_file and (DURATION.search(literal(value)) or "cubic-bezier(" in value or EASE.search(literal(value))):
                    hits.add("raw-motion")
            if not is_token_file:
                if COLOUR.search(re.sub(r"url\([^)]*\)|&#\w+;|href=\"#[^\"]*\"", "", literal(code))):
                    hits.add("raw-colour")
                for m in LENGTH_PROP.finditer(code):
                    if any(float(v) > 1 for v in PX.findall(m.group(2))):
                        hits.add("raw-length")
                for m in FONT.finditer(code):
                    named = re.sub(r"\b(?:inherit|initial|unset|revert)\b|[\s,!]|important", "", literal(m.group(1)))
                    if named and not declares_face:
                        hits.add("raw-font")
                for value in ARBITRARY.findall(code):
                    if re.fullmatch(HEX, value) or value.startswith(("rgb", "hsl", "oklch")):
                        hits.add("raw-colour")
                    elif any(float(v) > 1 for v in PX.findall(value)):
                        hits.add("raw-length")
                    elif DURATION.fullmatch(value) or value.startswith("cubic-bezier"):
                        hits.add("raw-motion")
        if script and not is_token_file:
            if SCRIPT_COLOUR.search(code):
                hits.add("raw-colour")
            if SCRIPT_MOTION.search(code):
                hits.add("raw-motion")
        found += [(path, n, rule, line.strip()) for rule in sorted(hits)]
    if style:
        for m in FACE.finditer(text):
            block = m.group(0)
            if IGNORE.search(block):
                continue
            sources = re.findall(r"url\(([^)]*)\)", block)
            if "font-display" not in block or any("woff2" not in s for s in sources):
                found.append((path, text.count("\n", 0, m.start()) + 1, "font-face", " ".join(block.split())))
    return found


def main():
    cfg = json.load(open("ui.config.json", encoding="utf-8"))
    tokens = {os.path.normpath(p) for p in cfg.get("tokens", [])}
    paths = sys.argv[1:]
    if not paths:
        paths = [p for p in tokens if os.path.isfile(p)]
        for root in cfg.get("source", ["src"]):
            for folder, dirs, names in os.walk(root):
                dirs[:] = [d for d in dirs if d not in ("node_modules", "dist", "build", ".next", "vendor")]
                paths += [os.path.join(folder, n) for n in names if n.endswith(STYLE + SCRIPT) and ".min." not in n]
    additions = None
    if subprocess.run(["git", "rev-parse", "--is-inside-work-tree"], capture_output=True).returncode == 0:
        changed = runpy.run_path(str(Path(__file__).with_name("slop-check.py")))["changed"]
        base = os.getenv("CHECK_BASE")
        additions = changed(base or "origin/main", bool(base))
    found = [hit for p in sorted(set(paths)) for hit in lint(p, os.path.normpath(p) in tokens,
             None if additions is None else additions.get(Path(p), set()))]
    for path, n, rule, text in found:
        print(f"{path}:{n}: {rule}: {MESSAGES[rule]}\n    {text[:120]}")
    if found:
        print(f"\nui-lint: {len(found)} problem(s). Exception: add a comment `ui-lint-ignore: <reason>` on the line.")
        return 1
    print(f"ui-lint: {len(paths)} file(s) clean")
    return 0


if __name__ == "__main__":
    sys.exit(main())
