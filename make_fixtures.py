#!/usr/bin/env python3
"""Erzeugt Testdateien für die Browser-Tests: Rezeptfoto, Text-PDF, Scan-PDF, Foto eines Gerichts."""
import sys
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

out = sys.argv[1]
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
LINES = [
    "Omas Apfelkuchen",
    "Portionen: 12",
    "Zubereitungszeit: 20 Min.",
    "",
    "Zutaten",
    "250 g Mehl",
    "200 g Zucker",
    "4 Eier",
    "1 kg Äpfel",
    "",
    "Zubereitung",
    "1. Den Ofen auf 180 Grad vorheizen.",
    "2. Alle Zutaten verrühren und in die Form geben.",
    "3. Eine Stunde backen.",
]
img = Image.new("RGB", (1400, 1000), "white")
d = ImageDraw.Draw(img)
f = ImageFont.truetype(FONT, 34)
y = 40
for line in LINES:
    d.text((60, y), line, fill="black", font=f)
    y += 34 + 22
img.save(f"{out}/rezept_foto.png")

pdfmetrics.registerFont(TTFont("DV", FONT))
c = canvas.Canvas(f"{out}/rezept_text.pdf", pagesize=A4)
c.setFont("DV", 14)
y = 800
for line in LINES:
    c.drawString(60, y, line)
    y -= 24
c.save()

c = canvas.Canvas(f"{out}/rezept_scan.pdf", pagesize=A4)
c.drawImage(ImageReader(f"{out}/rezept_foto.png"), 20, 300, width=555, height=396)
c.save()

# Foto eines Gerichts (Verlauf + Kreis), 3000x2000 -> prüft das Verkleinern
dish = Image.new("RGB", (3000, 2000), (230, 200, 160))
dd = ImageDraw.Draw(dish)
for i in range(0, 2000, 4):
    dd.line([(0, i), (3000, i)], fill=(230 - i // 20, 200 - i // 25, 160 - i // 30))
dd.ellipse((900, 400, 2100, 1600), fill=(250, 245, 235), outline=(120, 80, 40), width=24)
dd.ellipse((1100, 600, 1900, 1400), fill=(190, 70, 40))
dish.save(f"{out}/essen.jpg", quality=88)
print("ok")
