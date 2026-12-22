#!/usr/bin/env python3
"""Replace Argon logos/favicons and ImmortalWrt texts with WrtMax branding.
usage: brand.py <branding-dir> <openwrt-dir>"""
import base64, io, pathlib, re, subprocess, sys
from PIL import Image

brand, owrt = map(pathlib.Path, sys.argv[1:3])
png, svg = brand / "logo.png", brand / "logo.svg"
if not png.exists():
    if not svg.exists():
        sys.exit("branding/logo.png (or logo.svg) is missing")
    subprocess.run(["rsvg-convert", "-w", "512", "-h", "512", "-o", str(png), str(svg)], check=True)
logo = Image.open(png).convert("RGBA")

def square(size):
    im = logo.copy()
    im.thumbnail((size, size), Image.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(im, ((size - im.width) // 2, (size - im.height) // 2), im)
    return out

themes = [p for p in owrt.glob("feeds/*/**/luci-theme-argon") if (p / "htdocs").is_dir()]
themes += [p for p in owrt.glob("package/**/luci-theme-argon") if (p / "htdocs").is_dir()]
if not themes:
    sys.exit("luci-theme-argon sources not found")

buf = io.BytesIO(); square(256).save(buf, "PNG")
svg_text = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">'
            '<image width="256" height="256" href="data:image/png;base64,%s"/></svg>'
            % base64.b64encode(buf.getvalue()).decode())

for theme in themes:
    static = theme / "htdocs/luci-static/argon"
    logos = list(static.rglob("argon.svg"))
    if not logos:
        sys.exit("argon.svg not found - theme layout changed, update brand.py")
    for f in logos:
        f.write_text(svg_text)
    for f in static.rglob("*"):
        name = f.name.lower()
        if name == "favicon.ico":
            square(48).save(f, format="ICO", sizes=[(16, 16), (32, 32), (48, 48)])
        elif f.suffix == ".png" and re.match(r"(favicon|apple|android|ms-icon)", name):
            square(Image.open(f).width).save(f)
    for f in theme.rglob("*"):
        if f.is_file() and f.suffix in (".ut", ".htm"):
            t = f.read_text(encoding="utf-8")
            if "ImmortalWrt" in t:
                f.write_text(t.replace("ImmortalWrt", "WrtMax"), encoding="utf-8")
    print("branded:", theme)

(owrt / "files/etc").mkdir(parents=True, exist_ok=True)
(owrt / "files/etc/banner").write_text(r"""
 __        __    _   __  __
 \ \      / / __| |_|  \/  | __ ___  __
  \ \ /\ / / '__| __| |\/| |/ _` \ \/ /
   \ V  V /| |  | |_| |  | | (_| |>  <
    \_/\_/ |_|   \__|_|  |_|\__,_/_/\_\
 ------------------------------------------
   WrtMax Firmware Solutions  -  DW02-412H
 ------------------------------------------
""")
