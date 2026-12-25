from PIL import Image
import sys
import os;os.chdir(os.path.dirname(os.path.abspath(__file__)))
O='';A='../art/'
for k in ('p','l','m'):
    i=Image.open(O+f'shots/face_{k}.png');i=i.resize((1080,600) if k=='m' else (1728,960),Image.LANCZOS);i.save(A+f'face_{k}.webp',quality=88)
Image.open(O+'shots/body_fronds.png').resize((700,490)).save(A+'fronds.webp',quality=60)
# No tile may come out blank: a font that arrives late leaves a hole.
import sys
for k in ('p','l'):
    i=Image.open(A+f'face_{k}.webp').convert('RGBA');w,h=i.width//9,i.height//4
    bad=[(r,c) for r in range(4) for c in range(9) if sum(a>128 for a in i.crop((c*w+w//5,r*h+h*2//5,c*w+w*4//5,r*h+h*4//5)).getchannel('A').getdata())<200]
    if bad: sys.exit(f'face_{k}: blank tiles at (row, column) {bad}')
