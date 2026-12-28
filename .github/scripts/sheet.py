"""One small picture of every step, printed into the log as text, and the shared-calendar screens in full size."""
import base64, glob, io, sys
from PIL import Image
files = sorted(glob.glob(sys.argv[1] + '/**/[0-9][0-9]-*.png', recursive=True, include_hidden=True)) + glob.glob(sys.argv[1] + '/last-screen.png')
ims = [Image.open(f).convert('RGB') for f in files]
ims = [i.resize((300, i.height * 300 // i.width)) for i in ims]
cols, h = 8, max(i.height for i in ims)
rows = -(-len(ims) // cols)
sheet = Image.new('RGB', (308 * cols, (h + 8) * rows), '#888')
for n, i in enumerate(ims): sheet.paste(i, (n % cols * 308, n // cols * (h + 8)))
sheet.save(sys.argv[1] + '/sheet.jpg', quality=70)
print([f.split('/')[-1] for f in files])
def tell(name, picture):
    data = base64.b64encode(picture).decode()
    print(name + '-BEGIN')
    for n in range(0, len(data), 4000): print('S:' + data[n:n + 4000])
    print(name + '-END')
tell('SHEET', open(sys.argv[1] + '/sheet.jpg', 'rb').read())
for f in files:
    if f.split('/')[-1].startswith(('34-', '37-', '38-', '39-')):
        out = io.BytesIO(); Image.open(f).convert('RGB').save(out, 'JPEG', quality=92); tell(f.split('/')[-1], out.getvalue())
