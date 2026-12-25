from PIL import Image
import sys
import os;os.chdir(os.path.dirname(os.path.abspath(__file__)))
O='';A='../art/'
for k in ('p','l','m'):
    i=Image.open(O+f'shots/face_{k}.png');i=i.resize((1080,600) if k=='m' else (1728,960),Image.LANCZOS);i.save(A+f'face_{k}.webp',quality=88)
Image.open(O+'shots/body_fronds.png').resize((700,490)).save(A+'fronds.webp',quality=60)
