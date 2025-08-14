from reportlab.pdfgen import canvas
from reportlab.graphics.barcode import code128
from reportlab.lib.units import mm
from datetime import datetime
from pathlib import Path

# --- Configuración ---
LABEL_W_MM = 50
LABEL_H_MM = 25
TEXT_UNDER = True
LOGO_PATH = "logo.png"  # poné aquí el nombre del archivo de logo
PDF_NAME = f"etiquetas_{datetime.now().strftime('%Y%m%d_%H%M')}.pdf"

PAGE_SIZE = (LABEL_W_MM * mm, LABEL_H_MM * mm)

def parse_input_block():
    print("Pegá líneas:  CANTIDAD<tab/espacio>CODIGO")
    print("Ej:  3\t10a!!46")
    print("Cuando termines, dejá una línea vacía.\n")
    pares = []
    while True:
        line = input().strip()
        if not line:
            break
        parts = line.replace("\t", " ").split()
        if len(parts) < 2:
            print("Línea ignorada:", line)
            continue
        try:
            qty = int(parts[0])
        except ValueError:
            print("Cantidad inválida:", line)
            continue
        code = " ".join(parts[1:])
        pares.append((qty, code))
    return pares

def draw_label(c: canvas.Canvas, code: str):
    W, H = PAGE_SIZE
    top_pad = 2 * mm
    side_pad = 2 * mm
    bottom_pad = (4 * mm if TEXT_UNDER else 2 * mm)

    avail_w = W - 2 * side_pad
    avail_h = H - top_pad - bottom_pad

    # --- Código de barras ---
    bc = code128.Code128(code, barHeight=avail_h, humanReadable=False)
    scale_x = avail_w / bc.width
    scale_y = avail_h / bc.height
    scale = min(scale_x, scale_y)

    draw_w = bc.width * scale
    draw_h = bc.height * scale
    x = (W - draw_w) / 2
    y = bottom_pad + (avail_h - draw_h) / 2

    c.saveState()
    c.translate(x, y)
    c.scale(scale, scale)
    bc.drawOn(c, 0, 0)
    c.restoreState()

    if TEXT_UNDER:
        c.setFont("Helvetica", 8)
        c.drawCentredString(W / 2, 1.5 * mm, code)

    # --- Número grande a la derecha ---
    try:
        digits = "".join([ch for ch in code if ch.isdigit()])
        size_num = digits[-2:] if len(digits) >= 2 else digits
        if size_num:
            c.setFont("Helvetica-Bold", 14)
            c.drawRightString(W - 2*mm, H / 2, size_num)
    except Exception as e:
        print(f"Error extrayendo número: {e}")

    # --- Logo abajo a la izquierda ---
    logo_file = Path(LOGO_PATH)
    if logo_file.exists():
        logo_w = 8 * mm
        logo_h = 8 * mm
        c.drawImage(str(logo_file), 2*mm, 2*mm,
                    width=logo_w, height=logo_h,
                    preserveAspectRatio=True, mask='auto')

def main():
    pares = parse_input_block()
    if not pares:
        print("No se ingresaron datos.")
        return

    c = canvas.Canvas(PDF_NAME, pagesize=PAGE_SIZE)
    for qty, code in pares:
        for _ in range(qty):
            draw_label(c, code)
            c.showPage()

    c.save()
    print(f"✅ PDF generado: {PDF_NAME}")

if __name__ == "__main__":
    main()
