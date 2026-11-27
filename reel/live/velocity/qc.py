from pathlib import Path
from PIL import Image,ImageDraw
import json
d=Path(__file__).parent
takes=sorted(p for p in d.iterdir() if p.is_dir() and list(p.glob('*.jpg')))
s=Image.new('RGB',(7*112,len(takes)*221));dr=ImageDraw.Draw(s)
for j,p in enumerate(takes):
 for k,i in enumerate([0,15,30,45,60,75,95]):
  f=p/f'{i:04}.jpg'
  if f.exists():s.paste(Image.open(f).resize((112,199)),(k*112,j*221))
 dr.text((2,j*221+200),p.name)
 if (p/'drive.json').exists():
  vals=json.loads((p/'drive.json').read_text());print(p.name, [(i, vals[i][:2]) for i in [0,15,30,45,60,75,95]])
s.save(d/'qc.jpg')
