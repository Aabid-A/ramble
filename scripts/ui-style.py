"""Find new visual patterns that have a precise source-level signal."""
import colorsys
import re

# Characters with emoji presentation plus text symbols explicitly presented as emoji.
EMOJI = re.compile(
    "[\U0001f300-\U0001faff\U0001f1e6-\U0001f1ff\u231a\u231b\u23e9-\u23ec\u23f0\u23f3"
    "\u25fd\u25fe\u2614\u2615\u2648-\u2653\u267f\u2693\u26a1\u26aa\u26ab\u26bd\u26be"
    "\u26c4\u26c5\u26ce\u26d4\u26ea\u26f2\u26f3\u26f5\u26fa\u26fd\u2705\u270a\u270b"
    "\u2728\u274c\u274e\u2753-\u2755\u2757\u2795-\u2797\u27b0\u27bf\u2b50\u2b55]"
    "|[\u2190-\u2bff]\ufe0f|[#*0-9]\ufe0f?\u20e3"
)
ACCENT = re.compile(r"--accent(?:-[\w-]+)?\s*:\s*([^;}]+)", re.I)
TEXT = re.compile(r""">([^<>{}]+)<|(?:aria-label|title|placeholder|alt|label|textContent|innerText)\s*[:=]\s*[{]?\s*["'`]([^"'`]+)["'`]|>\s*\{\s*["']([^"']+)["']\s*\}""")
CLIP = re.compile(r"(?:-webkit-)?background-clip\s*:\s*text\b", re.I)
GRADIENT = re.compile(r"(?:linear|radial|conic)-gradient\s*\(", re.I)


NUMBER = r"[-+]?(?:\d+(?:\.\d*)?|\.\d+)"
ANGLE = rf"({NUMBER})(deg|turn|grad|rad)?"
NAMED = {"red": "#f00", "orange": "#ffa500", "yellow": "#ff0", "green": "#008000", "lime": "#0f0",
         "blue": "#00f", "purple": "#800080", "teal": "#008080", "navy": "#000080",
         "aqua": "#0ff", "cyan": "#0ff", "magenta": "#f0f", "fuchsia": "#f0f", "pink": "#ffc0cb"}


def hue(value):
    value = NAMED.get(value.lower(), value)
    match = re.fullmatch(r"#([0-9a-f]{3,8})", value.strip(), re.I)
    if match and len(match[1]) in (3, 4, 6, 8):
        hexcode = match[1]
        rgb = [int(c * 2, 16) for c in hexcode[:3]] if len(hexcode) < 6 else [int(hexcode[i:i+2], 16) for i in (0, 2, 4)]
    elif re.match(r"rgba?\(", value, re.I):
        parts = re.findall(NUMBER + "%?", value)
        if len(parts) < 3:
            return None
        rgb = [float(c[:-1]) * 2.55 if c.endswith("%") else float(c) for c in parts[:3]]
    else:
        polar = re.match(rf"hsla?\(\s*{ANGLE}[,\s]+({NUMBER})%", value, re.I)
        if polar:
            angle, unit, chroma = polar.groups()
        else:
            polar = re.match(rf"(?:oklch|lch)\(\s*{NUMBER}%?\s+({NUMBER})%?\s+{ANGLE}", value, re.I)
            if not polar:
                return None
            chroma, angle, unit = polar.groups()
        scale = {"turn": 360, "grad": 0.9, "rad": 180 / 3.141592653589793}
        return float(angle) * scale.get(unit, 1) % 360 if float(chroma) > 0 else None
    h, _, saturation = colorsys.rgb_to_hls(*(c/255 for c in rgb))
    return h * 360 if saturation > 0.08 else None


def findings(text, token_file):
    # Keep original offsets when hiding comments, including comments that span lines.
    source = re.sub(r"(?m)^\s*//[^\n]*|/\*[\s\S]*?\*/|<!--[\s\S]*?-->", lambda m: re.sub(r"[^\n]", " ", m[0]), text)
    def line(index):
        return source.count("\n", 0, index) + 1
    for block in re.finditer(r"\{([^{}]*)\}", source):
        declarations = block[1]
        clip, gradient = CLIP.search(declarations), GRADIENT.search(declarations)
        if clip and gradient:
            yield {line(block.start(1) + match.start()) for match in (clip, gradient)}, "gradient-text"
    if token_file:
        hues = {}
        scope = []
        start = 0
        for brace in re.finditer(r"[{}]", source):
            part = source[start:brace.start()]
            if brace[0] == "{":
                scope.append(" ".join(part.strip().split()))
            elif scope:
                theme = tuple(scope)
                for match in ACCENT.finditer(part):
                    colour = hue(match[1].strip())
                    if colour is None:
                        continue
                    at = line(start + match.start())
                    for other, where in hues.get(theme, ()):
                        if abs((colour - other + 180) % 360 - 180) > 30:
                            yield {where, at}, "accent-hue"
                    hues.setdefault(theme, []).append((colour, at))
                scope.pop()
            start = brace.end()
    for match in re.finditer(r"""(?:class|className)\s*=\s*["']([^"']+)["']""", source):
        gradient = re.search(r"\bbg-(?:gradient|linear|radial|conic)-", match[1])
        if "bg-clip-text" in match[1] and gradient:
            yield {line(match.start(1) + pos) for pos in (match[1].index("bg-clip-text"), gradient.start())}, "gradient-text"
    for match in TEXT.finditer(source):
        for group in range(1, 4):
            if match[group]:
                for emoji in EMOJI.finditer(match[group]):
                    yield {line(match.start(group) + emoji.start())}, "emoji-ui"
