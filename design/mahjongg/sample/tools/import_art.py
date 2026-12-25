"""Painted pieces -> what the game uses. Run again whenever a picture is redone: python3 import_art.py <folder with the PNGs>"""
import numpy as np,sys,os
from PIL import Image, ImageDraw, ImageFilter
D=sys.argv[1].rstrip('/')+'/';O=sys.argv[2].rstrip('/')+'/';T=sys.argv[3].rstrip('/')+'/'   # source, game art, pieces for the tile sheet
os.makedirs(O,exist_ok=True);os.makedirs(T,exist_ok=True)
def rgba(n):
    a=np.asarray(Image.open(D+n).convert('RGBA')).astype(float);a[...,3]=np.clip((a[...,3]-14)*255/235,0,255);return a          # drop the faint haze round cut-outs
def im(a):return Image.fromarray(np.clip(a,0,255).astype('uint8'),'RGBA')
def box(a,th=40):
    m=a[...,3]>th;y=np.where(m.any(1))[0];x=np.where(m.any(0))[0];return x[0],y[0],x[-1]+1,y[-1]+1
def fit(i,w=None,h=None):
    k=w/i.width if w else h/i.height;return i.resize((round(i.width*k),round(i.height*k)),Image.LANCZOS)
# ---- terraces: even out the blushes in the cloth, keep the weave
def even(n,poly):
    i=Image.open(D+n).convert('RGB');A=np.asarray(i).astype(float);H,W=A.shape[:2];m=Image.new('L',i.size,0);ImageDraw.Draw(m).polygon([(x*W,y*H) for x,y in poly],fill=255)
    M=np.asarray(m).astype(float)/255;k=8;s=(W//k,H//k);small=np.asarray(i.resize(s,Image.BOX)).astype(float);ms=np.asarray(m.resize(s,Image.BOX)).astype(float)/255
    def bl(z,r):
        for ax in (0,1,0,1):
            q=np.cumsum(np.concatenate([np.repeat(np.take(z,[0],ax),r+1,ax),z,np.repeat(np.take(z,[-1],ax),r,ax)],ax),ax);n=z.shape[ax];z=(np.take(q,range(2*r+1,n+2*r+1),ax)-np.take(q,range(n),ax))/(2*r+1)
        return z
    w=bl(ms,7)+1e-3;Y,X=np.mgrid[0:s[1],0:s[0]];x=X/s[0]-.5;y=Y/s[1]-.5;B=np.stack([np.ones_like(x),x,y,x*x,y*y,x*y],-1);sel=ms>.98;out=A.copy();f=np.asarray(m.filter(ImageFilter.GaussianBlur(5))).astype(float)/255
    for c in range(3):
        low=bl(small[...,c]*ms,7)/w;q=np.linalg.lstsq(B[sel],low[sel],rcond=None)[0];d=np.where(ms>.02,B@q-low,0);d=np.asarray(Image.fromarray(d.astype('float32')).resize((W,H),Image.BICUBIC));out[...,c]+=d*f
    return np.clip(out,0,255)
WP=[(.262,.3845),(.744,.3845),(1.0,.822),(1.0,.868),(0,.868),(0,.822)]
wide=even('terrace_wide.png',WP);Image.fromarray(wide.astype('uint8')).save(O+'terrace_wide.webp',quality=86)
H,W=wide.shape[:2];FAR=.3825;S=W/1344                                 # S: the old painting's units, still used for crops below
# a seamless piece of the painted cloth, from its near middle
p=wide[int(.735*H):int(.735*H)+230,int(.40*W):int(.40*W)+460];pl=np.asarray(Image.fromarray(p.astype('uint8')).filter(ImageFilter.GaussianBlur(22))).astype(float);p=p-pl+p.reshape(-1,3).mean(0)
def seam(p,ax,n):
    p=np.moveaxis(p,ax,0);t=(np.arange(n)/n)[:,None,None];t=t*t*(3-2*t);o=p[n:].copy();o[-n:]=o[-n:]*(1-t)+p[:n]*t;return np.moveaxis(o,0,ax)
wt=seam(seam(p,0,50),1,70);m0=wt.reshape(-1,3).mean(0);wt=wt-wt.mean(1,keepdims=True)+m0;wt=wt-wt.mean(0,keepdims=True)+m0
r0=wt.std(1,keepdims=True).mean(2,keepdims=True);wt=m0+(wt-m0)*(r0.mean()/r0);Image.fromarray(np.clip(wt,0,255).astype('uint8')).save(T+'cloth.png');cl=wide[int(.45*H):int(.82*H),int(.33*W):int(.67*W)].reshape(-1,3).mean(0);wt=wt*(cl/wt.reshape(-1,3).mean(0));mean=wt.reshape(-1,3).mean(0);th,tw=wt.shape[:2]
sky=wide[...,2]>wide[...,0]-4;lim=int(60*S);aw=np.zeros((H,W));aw[:lim]=1;aw[:lim][sky[:lim]&(np.mgrid[0:lim,0:W][0]>24*S)]=0;aw=np.asarray(Image.fromarray((aw*255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.2))).astype(float)[...,None]/255
def scene(name,w,h,x0,x1,far,top,q=84):
    k=2;fy=FAR*H;sc=w*k/((x1-x0)*S);dy=int(top*S);v=np.vstack([wide[dy:],wide[-dy:]]);c=v*(1-aw)+wide*aw
    st=Image.fromarray(np.clip(c,0,255).astype('uint8')).crop((int(x0*S),0,int(x1*S),int(fy-dy+3)));st=st.resize((w*k,round(st.height*sc)),Image.LANCZOS);y0=far*k-round((fy-dy)*sc)
    Y,X=np.mgrid[0:h*k,0:w*k].astype(float);t=np.clip((Y-far*k)/(h*k-far*k),0,1);z=1/(1.7-.9*t);U=(X-w*k/2)*z*1.25;V=(h*k-far*k)*np.log(1.7/(1.7-.9*t))/.9*1.55
    a=U%tw;b=V%th;xa=a.astype(int)%tw;ya=b.astype(int)%th;fx=(a%1)[...,None];f2=(b%1)[...,None];xb=(xa+1)%tw;yb=(ya+1)%th
    tx=(wt[ya,xa]*(1-fx)+wt[ya,xb]*fx)*(1-f2)+(wt[yb,xa]*(1-fx)+wt[yb,xb]*fx)*f2;tx=mean+(tx-mean)*(.4+.6*t[...,None]);tx=tx*(1+.02*(X/(w*k)-.5)[...,None]-.05*np.exp(-t*14)[...,None])
    img=Image.fromarray(np.clip(tx,0,255).astype('uint8'))
    if y0<0:st=st.crop((0,-y0,st.width,st.height));y0=0
    m=Image.new('L',st.size,255);d=ImageDraw.Draw(m)
    for i in range(6):d.line([(0,st.height-1-i),(st.width,st.height-1-i)],fill=round(255*i/6))
    img.paste(st,(0,y0),m);img.save(O+name,quality=q)
scene('terrace_tall.webp',390,900,392,968,112,92);scene('terrace_ipad.webp',768,1180,300,1056,190,72);scene('terrace_low.webp',844,440,250,1106,74,130)
Image.fromarray(wide.astype('uint8')).crop((int(.12*W),int(.868*H),int(.88*W),int(.955*H))).save(O+'table_edge.webp',quality=86)
# ---- tile bodies, 240 wide with 24 of room for the shadow. The painted ones are taller, so plain rows are left out of the middle
def body(n,h,base=1.0,sh=.34):
    a=rgba(n)
    if n=='tile_front.png':a[...,:3]=255-(255-a[...,:3])*.72                 # a touch brighter than the cloth it lies on
    else:
        lo=np.asarray(im(a).convert('RGB').filter(ImageFilter.GaussianBlur(60))).astype(float);inner=np.zeros(a.shape[:2],bool);inner[700:1700,520:1240]=True;a[...,:3]=np.where(inner[...,None],lo+(a[...,:3]-lo)*2.1,a[...,:3])   # the engraved leaf still shows when small
    x0,y0,x1,y1=box(a,120);i=im(a[y0:y1,x0:x1]);i=fit(i,w=480);b=np.asarray(i).astype(float);cut=b.shape[0]-round((h+ (h*.04 if base>1 else 0))*2)
    c=b.shape[0]//2;n2=90;t=(np.arange(n2)/n2)[:,None,None]
    if cut>0:
        up=b[:c-cut//2];lo=b[c-cut//2+cut:];j=up[-n2:]*(1-t)+b[c-cut//2+cut-n2:c-cut//2+cut]*t;b=np.vstack([up[:-n2],j,lo])
    if base>1:                                                           # lying on the cloth you see more of the side
        k=int(b.shape[0]*.925);s=im(b[k:]);s=s.resize((s.width,round(s.height*base)),Image.LANCZOS);b=np.vstack([b[:k],np.asarray(s).astype(float)])
    o=im(b);W2,H2=480+96,o.height+96;c=Image.new('RGBA',(W2,H2));s=Image.new('L',(W2,H2),0);s.paste(o.getchannel('A').point(lambda v:int(v*sh)),(62,66 if base>1 else 60));s=s.filter(ImageFilter.GaussianBlur(11));c.paste(Image.new('RGBA',(W2,H2),(82,50,28,255)),(0,0),s);c.alpha_composite(o,(48,36));c=c.resize((W2//2,H2//2),Image.LANCZOS);return c
for n,f,h,b in (('stand','tile_front.png',304,1),('lie','tile_front.png',308,2.0),('back','tile_back.png',304,1)):
    c=body(f,h,b,.42 if b>1 else .34);c.save(O+n+'.webp',quality=92);print(n,c.size)
# ---- the rack, made longer so it fits any width; and its right end on its own
a=rgba('rack.png');x0,y0,x1,y1=box(a,120);r=fit(im(a[y0:y1,x0:x1]),h=200);cap=150;mid=r.crop((cap,0,r.width-cap,200));L=Image.new('RGBA',(cap+mid.width*2,200));L.paste(r.crop((0,0,cap,200)),(0,0));L.paste(mid,(cap,0));L.paste(mid.transpose(Image.FLIP_LEFT_RIGHT),(cap+mid.width,0));L.save(O+'rack.webp',quality=88);r.crop((r.width-cap,0,r.width,200)).save(O+'rack_end.webp',quality=90);print('rack',L.size)
# ---- panels and buttons
u=rgba('ui_pieces.png')
for n,b,w in (('panel',(165,252,866,771),700),('btn_main',(1010,395,1710,628),420),('btn_plain',(1852,395,2553,628),420),('round',(360,970,671,1281),160),('plate',(1128,1029,1592,1222),300),('divider',(1856,1080,2550,1170),700)):fit(im(u[b[1]:b[3],b[0]:b[2]]),w=w).save(O+n+'.webp',quality=92)
# ---- pictures for the tile faces
for n in ('bird','flower','joker'):
    a=rgba(f'art_{n}.png');x0,y0,x1,y1=box(a);k={'bird':.80,'flower':.92,'joker':.78}[n];g=255*(a[...,:3]/255)**k;m=g.mean(2,keepdims=True);a[...,:3]=np.clip(m+(g-m)*(1.4 if n=='joker' else 1.18),0,255)   # small and dark closes up on a phone
    fit(im(a[y0:y1,x0:x1]),w=600).save(T+n+'.png')
q=rgba('art_pieces.png')
def solid(a,col,grow,tint,edge=False):
    """fill the inside of a line drawing with a soft tint and make its lines a little stronger"""
    i=im(a);al=i.getchannel('A');pad=Image.new('L',(i.width+20,i.height+20),0);pad.paste(al.point(lambda v:255 if v>90 else 0),(10,10));fl=pad.copy();ImageDraw.floodfill(fl,(0,0),128);ins=fl.point(lambda v:0 if v==128 else 255).crop((10,10,10+i.width,10+i.height)).filter(ImageFilter.GaussianBlur(1))
    line=al.filter(ImageFilter.MaxFilter(grow)).filter(ImageFilter.GaussianBlur(.8)) if grow>1 else al
    c=Image.new('RGBA',i.size,(0,0,0,0));c.paste(Image.new('RGBA',i.size,tint+(255,)),(0,0),ins);c.paste(Image.new('RGBA',i.size,col+(255,)),(0,0),line);return c
G,B,C=((29,82,55),(27,77,110),(163,60,46)),0,0
INKS={'g':((36,92,58),(190,219,190)),'c':((176,66,52),(249,205,190)),'b':((27,80,112),(186,214,228))}
for k,x in (('g',150),('b',620),('c',1091)):
    # the stalk alone: 278-347 in the first drawing, the others the same distance along
    s=q[238:790,x+126:x+199].copy();w=s.shape[1];hf=w//2
    s[120:204,:hf]=s[120:204,::-1][:,:hf];s[204:400,w-hf:]=s[204:400,::-1][:,w-hf:]     # where a leaf grew, use the clean side of the stalk
    full=solid(s,INKS[k][0],3,INKS[k][1]);full.crop((0,0,full.width,398)).save(T+f'stick2_{k}.png');full.crop((0,0,full.width,204)).save(T+f'stick1_{k}.png')
for k,x in (('b',1562),('g',2018),('c',2473)):solid(q[340:684,x-4:x+340],INKS[k][0],3,INKS[k][1]).save(T+f'disc_{k}.png')
a=q[262:762,2920:3420];b=im(a);w=Image.new('RGBA',b.size,(0,0,0,0));ImageDraw.Draw(w).ellipse((12,12,b.width-12,b.height-12),fill=(226,236,236,255));w.alpha_composite(b);w.alpha_composite(b);w.save(T+'big.png')
b=im(q[214:810,3525:3955]);b2=b.copy();b2.alpha_composite(b);b2.save(T+'soap.png')
print({f:Image.open(T+f).size for f in sorted(os.listdir(T))})
