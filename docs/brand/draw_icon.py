# Draws the Huginn app icon from the Start screen's CSS mark (.logo in the design):
# a 32 px ink square (radius 10) holding a 12 px paper circle, with the blue accent as a
# box-shadow 6px 6px 0 -2px (an 8 px circle offset 6,6 behind it). Scaled onto the macOS
# icon grid: the shape fills 824 of 1024 px, centred. Drawn 4x larger, then reduced, for smooth edges.
import sys
from PIL import Image, ImageDraw

OUT = sys.argv[1]
SS = 4                       # supersampling factor
SIZE = 1024 * SS
BOX = 824 * SS               # macOS icon grid: artwork 824 px inside 1024
SCALE = BOX / 32             # CSS px -> icon px
INK, PAPER, BLUE = (0x1C, 0x1B, 0x19, 255), (0xF7, 0xF6, 0xF2, 255), (0x2A, 0x44, 0xE0, 255)

img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
left = (SIZE - BOX) // 2
d.rounded_rectangle([left, left, left + BOX, left + BOX], radius=int(10 * SCALE), fill=INK)

cx = cy = SIZE / 2
r = 6 * SCALE                # the 12 px circle
dot_r = 4 * SCALE            # 8 px shadow circle (12 px minus 2 px spread on each side)
off = 6 * SCALE              # shadow offset 6px, 6px
d.ellipse([cx + off - dot_r, cy + off - dot_r, cx + off + dot_r, cy + off + dot_r], fill=BLUE)
d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=PAPER)

img.resize((1024, 1024), Image.LANCZOS).save(OUT)
