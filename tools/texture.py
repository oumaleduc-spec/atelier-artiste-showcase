"""Generate the decorative backdrop for the empty installation."""
import math
import random
import struct
import zlib
from pathlib import Path

WIDTH, HEIGHT = 1000, 690
randomizer = random.Random(92531)
palette = [(30, 56, 62), (50, 103, 109), (113, 148, 144),
           (209, 180, 131), (169, 92, 63), (92, 54, 53)]
output = bytearray()
for row in range(HEIGHT):
    y = row / HEIGHT
    output.append(0)
    for column in range(WIDTH):
        x = column / WIDTH
        tide = x + .185 * math.sin(5.9*y+1.9*x) + .12 * math.sin(12*y-8*x)
        tide += .035 * math.sin(29*y+22*x) + .011 * math.sin(111*y-17*x)
        distance = abs((x-.66)**2 * .87 + (y-.46)**2 - .084)
        fine = math.sin(170 * tide + 5*math.sin(24*y+11*x))
        index = max(0, min(4.99, 4.9*tide + .36*math.sin(7*x+9*y)))
        low = int(index)
        mix = index - low
        fibers = 4*math.sin(290*x+5*math.sin(26*y)) + 3*math.sin(242*y+8*x)
        grain = randomizer.gauss(0, 4.7) + fibers
        grain += 22 * max(0, fine-.82) * (1+math.sin(73*y))
        grain += 29 * math.exp(-94*distance) * (.4+.6*math.sin(180*y)**2)
        vignette = 22 * ((x-.54)**2+(y-.43)**2)
        for left, right in zip(palette[low], palette[low+1]):
            output.append(max(0, min(255, round(left*(1-mix)+right*mix+grain-vignette))))

def thread_pixel(x, y, tint, strength):
    if 0 <= x < WIDTH and 0 <= y < HEIGHT:
        offset = y * (1 + 3 * WIDTH) + 1 + 3 * x
        for channel, color in enumerate(tint):
            output[offset + channel] = round(output[offset + channel] * (1 - strength) + color * strength)

def filament(origin, angle, length, depth, tint):
    x, y = origin
    bend = randomizer.uniform(-.65, .65)
    count = int(length)
    for step in range(count):
        ratio = step / count
        direction = angle + bend * ratio
        x += math.cos(direction)
        y += math.sin(direction)
        strength = min(.48, .10 + .055 * depth) * (.64 + .36 * math.sin(ratio * math.pi))
        thread_pixel(round(x), round(y), tint, strength)
        thread_pixel(round(x)+1, round(y), tint, strength*.21)
    if depth:
        for turn in (-1, 1):
            filament((x, y), angle + bend + turn * randomizer.uniform(.24, .61),
                     length * randomizer.uniform(.51, .73), depth - 1, tint)

for start, angle, length, depth, tint in [
    ((335, 700), -1.9, 152, 5, (225, 230, 209)),
    ((292, 694), -1.35, 114, 5, (243, 229, 192)),
    ((638, 730), -1.96, 218, 5, (246, 223, 177)),
    ((630, 717), -1.22, 162, 4, (248, 213, 167)),
    ((936, 433), -2.29, 117, 5, (211, 156, 120)),
]:
    filament(start, angle, length, depth, tint)

def png_chunk(name, content):
    return struct.pack(">I", len(content)) + name + content + struct.pack(">I", zlib.crc32(name+content))

header = struct.pack(">IIBBBBB", WIDTH, HEIGHT, 8, 2, 0, 0, 0)
png = b"\x89PNG\r\n\x1a\n" + png_chunk(b"IHDR", header) + png_chunk(b"IDAT", zlib.compress(output, 9)) + png_chunk(b"IEND", b"")
Path(__file__).resolve().parents[1].joinpath("site/assets/matiere.png").write_bytes(png)
