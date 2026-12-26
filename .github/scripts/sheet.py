"""One small picture of every step, printed into the log as text."""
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
data = base64.b64encode(open(sys.argv[1] + '/sheet.jpg', 'rb').read()).decode()
print('SHEET-BEGIN')
for n in range(0, len(data), 4000): print('S:' + data[n:n + 4000])
print('SHEET-END')
