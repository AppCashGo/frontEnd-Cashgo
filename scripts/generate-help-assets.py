#!/usr/bin/env python3
"""Generate the downloadable Cashgo help guides and narrated tutorial videos."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase import pdfmetrics
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    KeepTogether,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)


ROOT = Path(__file__).resolve().parents[1]
CONTENT_PATH = ROOT / "src/modules/help/data/help-guides.json"
GUIDES_DIR = ROOT / "public/help/guides"

INK = colors.HexColor("#172033")
MUTED = colors.HexColor("#5F6E82")
BLUE = colors.HexColor("#1457D9")
INDIGO = colors.HexColor("#4F46E5")
SOFT_BLUE = colors.HexColor("#EDF4FF")
SOFT_GREEN = colors.HexColor("#EAF9F1")
GREEN = colors.HexColor("#159957")
LINE = colors.HexColor("#DCE4EE")

FONT_REGULAR_PATH = Path("/System/Library/Fonts/Supplemental/Arial.ttf")
FONT_BOLD_PATH = Path("/System/Library/Fonts/Supplemental/Arial Bold.ttf")
PDF_FONT = "Helvetica"
PDF_FONT_BOLD = "Helvetica-Bold"


def register_fonts() -> None:
    global PDF_FONT, PDF_FONT_BOLD
    if FONT_REGULAR_PATH.exists() and FONT_BOLD_PATH.exists():
        pdfmetrics.registerFont(TTFont("CashgoSans", str(FONT_REGULAR_PATH)))
        pdfmetrics.registerFont(TTFont("CashgoSans-Bold", str(FONT_BOLD_PATH)))
        PDF_FONT = "CashgoSans"
        PDF_FONT_BOLD = "CashgoSans-Bold"


def draw_pdf_header(canvas, doc) -> None:
    width, height = A4
    canvas.saveState()
    canvas.setFillColor(colors.white)
    canvas.rect(0, 0, width, height, fill=1, stroke=0)
    canvas.setFillColor(BLUE)
    canvas.roundRect(18 * mm, height - 22 * mm, 10 * mm, 10 * mm, 3 * mm, fill=1, stroke=0)
    canvas.setFillColor(colors.white)
    canvas.setFont(PDF_FONT_BOLD, 14)
    canvas.drawCentredString(23 * mm, height - 18.8 * mm, "C")
    canvas.setFillColor(INK)
    canvas.setFont(PDF_FONT_BOLD, 14)
    canvas.drawString(32 * mm, height - 16.5 * mm, "Cashgo")
    canvas.setFillColor(MUTED)
    canvas.setFont(PDF_FONT, 8.5)
    canvas.drawString(32 * mm, height - 21 * mm, "Centro de ayuda")
    canvas.setStrokeColor(LINE)
    canvas.line(18 * mm, height - 27 * mm, width - 18 * mm, height - 27 * mm)

    canvas.setFillColor(MUTED)
    canvas.setFont(PDF_FONT, 8)
    canvas.drawString(18 * mm, 12 * mm, "Guía oficial de uso y configuración")
    canvas.drawRightString(width - 18 * mm, 12 * mm, f"Página {doc.page}")
    canvas.restoreState()


def build_pdf(guide: dict) -> None:
    output = GUIDES_DIR / f"{guide['id']}.pdf"
    doc = BaseDocTemplate(
        str(output),
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=31 * mm,
        bottomMargin=16 * mm,
        title=f"Cashgo - {guide['title']}",
        author="Cashgo",
        subject="Guía de uso y configuración",
    )
    frame = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="guide")
    doc.addPageTemplates(PageTemplate(id="cashgo", frames=[frame], onPage=draw_pdf_header))

    styles = getSampleStyleSheet()
    compact = len(guide["steps"]) > 4
    title = ParagraphStyle(
        "Title",
        parent=styles["Title"],
        fontName=PDF_FONT_BOLD,
        fontSize=23,
        leading=26,
        textColor=INK,
        spaceAfter=10,
    )
    eyebrow = ParagraphStyle(
        "Eyebrow",
        parent=styles["Normal"],
        fontName=PDF_FONT_BOLD,
        fontSize=9,
        leading=12,
        tracking=1.4,
        textColor=INDIGO,
        spaceAfter=7,
    )
    body = ParagraphStyle(
        "Body",
        parent=styles["BodyText"],
        fontName=PDF_FONT,
        fontSize=9.5 if compact else 10.5,
        leading=12 if compact else 14,
        textColor=MUTED,
    )
    section = ParagraphStyle(
        "Section",
        parent=styles["Heading2"],
        fontName=PDF_FONT_BOLD,
        fontSize=15,
        leading=18,
        textColor=INK,
        spaceBefore=8,
        spaceAfter=5,
    )
    item_title = ParagraphStyle(
        "ItemTitle",
        parent=styles["Heading3"],
        fontName=PDF_FONT_BOLD,
        fontSize=10.5,
        leading=13,
        textColor=INK,
        spaceAfter=3,
    )
    small = ParagraphStyle(
        "Small",
        parent=body,
        fontSize=9,
        leading=13,
    )
    center = ParagraphStyle(
        "Center",
        parent=small,
        alignment=TA_CENTER,
        textColor=MUTED,
    )

    number = ParagraphStyle("StepNumber", parent=center, textColor=colors.white, fontName=PDF_FONT_BOLD)

    story = [
        Paragraph(guide["category"].upper(), eyebrow),
        Paragraph(guide["title"], title),
        Paragraph(guide["description"], body),
        Spacer(1, 4 * mm),
    ]

    info_table = Table(
        [
            [Paragraph("RUTA EN CASHGO", eyebrow), Paragraph("PARA QUIÉN ES", eyebrow)],
            [Paragraph(guide["route"], item_title), Paragraph(guide["audience"], small)],
        ],
        colWidths=[45 * mm, 120 * mm],
    )
    info_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), SOFT_BLUE),
                ("BOX", (0, 0), (-1, -1), 0.8, LINE),
                ("INNERGRID", (0, 0), (-1, -1), 0.5, LINE),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.extend([info_table, Paragraph("Lo que aprenderás", section)])

    goal_cells = []
    for index, goal in enumerate(guide["goals"], start=1):
        goal_cells.append(
            Table(
                [[Paragraph(str(index), center), Paragraph(goal, item_title)]],
                colWidths=[9 * mm, 43 * mm],
                style=TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (0, 0), colors.HexColor("#DFE9FF")),
                        ("BACKGROUND", (1, 0), (1, 0), colors.white),
                        ("BOX", (0, 0), (-1, -1), 0.7, LINE),
                        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                        ("LEFTPADDING", (0, 0), (-1, -1), 7),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                        ("TOPPADDING", (0, 0), (-1, -1), 6),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                    ]
                ),
            )
        )
    goals_table = Table([goal_cells], colWidths=[55 * mm] * 3, hAlign="LEFT")
    goals_table.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 4)]))
    story.extend([goals_table, Paragraph("Paso a paso", section)])

    for index, step in enumerate(guide["steps"], start=1):
        step_number = Table(
            [[Paragraph(str(index), number)]],
            colWidths=[10 * mm],
            rowHeights=[9 * mm if compact else 10 * mm],
            style=TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), BLUE),
                    ("TEXTCOLOR", (0, 0), (-1, -1), colors.white),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ]
            ),
        )
        step_copy = [Paragraph(step["title"], item_title), Paragraph(step["body"], body)]
        block = Table([[step_number, step_copy]], colWidths=[13 * mm, 150 * mm])
        block.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), colors.white),
                    ("BOX", (0, 0), (-1, -1), 0.7, LINE),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 8),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                    ("TOPPADDING", (0, 0), (-1, -1), 3 if compact else 6),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3 if compact else 6),
                ]
            )
        )
        story.extend([KeepTogether(block), Spacer(1, 1 * mm if compact else 2 * mm)])

    story.append(Paragraph("Buenas prácticas", section))
    for tip in guide["tips"]:
        tip_table = Table(
            [[Paragraph("TIP", eyebrow), Paragraph(tip, body)]],
            colWidths=[13 * mm, 150 * mm],
        )
        tip_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), SOFT_GREEN),
                    ("BOX", (0, 0), (-1, -1), 0.7, colors.HexColor("#BDE8D0")),
                    ("TEXTCOLOR", (0, 0), (0, 0), GREEN),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 9),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 9),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.extend([tip_table, Spacer(1, 1.5 * mm)])

    doc.build(story)



def main() -> None:
    register_fonts()
    GUIDES_DIR.mkdir(parents=True, exist_ok=True)
    guides = json.loads(CONTENT_PATH.read_text(encoding="utf-8"))
    if "--videos-only" not in sys.argv:
        for guide in guides:
            print(f"Generating PDF {guide['id']}...")
            build_pdf(guide)
        print(f"Generated {len(guides)} PDF guides.")
    if "--pdf-only" not in sys.argv:
        subprocess.run([sys.executable, str(ROOT / "scripts/render-help-tutorials.py")], check=True)


if __name__ == "__main__":
    main()
