"""Regenerate the iOS Allo faces from the shared source (requires fontTools and Brotli)."""

import json
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

MOBILE = Path(__file__).resolve().parents[1]
CORE = MOBILE.parent / "packages" / "core" / "src"
FONTS = MOBILE / "assets" / "fonts"
SOURCE = CORE / "fonts" / "AlloVariable.woff2"
LICENSE = MOBILE.parent / "LICENSES" / "Allo.txt"
STYLE_NAMES = {
    400: "Regular",
    500: "Medium",
    600: "Semibold",
    700: "Bold",
    750: "ExtraBold",
    800: "Heavy",
}


def save_face(family, roundness, weight):
    # Fix optical size at the original default. Dynamic Type still scales text size.
    with TTFont(SOURCE) as source:
        face = instantiateVariableFont(
            source, {"ROND": roundness, "wght": weight, "opsz": None}
        )
        style = STYLE_NAMES[weight]
        postscript = f"{family.replace(' ', '')}-{weight}"
        names = face["name"]
        values = {
            1: family,
            2: style,
            3: f"{postscript};{names.getDebugName(5)}",
            4: f"{family} {style}",
            6: postscript,
            13: LICENSE.read_text().strip(),
            16: family,
            17: style,
        }
        for record in names.names:
            if record.nameID in values:
                record.string = values[record.nameID]
        face.recalcTimestamp = False
        face.flavor = None
        face.save(FONTS / f"{postscript}.ttf")


def main():
    tokens = json.loads((CORE / "tokens" / "tokens.json").read_text())
    for key in ("display", "text"):
        family = tokens["typeface"][key]
        weights = {style["weight"] for style in tokens["type"].values() if style["family"] == key}
        for weight in sorted(weights):
            save_face(family["family"], family["rond"], weight)


if __name__ == "__main__":
    main()
