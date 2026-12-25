import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import os;os.chdir(os.path.dirname(os.path.abspath(__file__)));os.makedirs('shots',exist_ok=True)
P='../../../../spacechase-art-incoming/palm_terrace.png';O='../art/'
im=Image.open(P).convert('RGB');A=np.asarray(im).astype(float)
rng=np.random.default_rng(4)
# woven table top: seamless by construction
cw,ch=11,11;nx,ny=22,22;W,H=cw*nx,ch*ny
y,x=np.mgrid[0:H,0:W].astype(float)
ci=(x//cw).astype(int);ri=(y//ch).astype(int);u=(x%cw)/cw-.5;v=(y%ch)/ch-.5
over=((ci+ri)%2==0)                                       # which thread is on top here
al=np.where(over,u,v);ac=np.where(over,v,u)               # along and across that thread
h=np.sqrt(np.clip(1-(ac*2.05)**2,0,1))*np.clip(1-(np.abs(al)*1.75)**3,0,1)
j=rng.normal(0,1,(ny,nx))[ri,ci]
lit=np.clip(h*.8+(-v*.35-u*.12)*h+.1,0,1)
base=np.array([211,198,181.]);top=np.array([243,235,222.])
T=base+(top-base)*lit[...,None]**.7+j[...,None]*2.2
n=rng.normal(0,2.0,(H,W,1));T=np.clip(T+n,0,255)
weave=Image.fromarray(T.astype('uint8')).filter(ImageFilter.GaussianBlur(.7))
# keep the seam: blur a wrapped copy
big=np.tile(T,(3,3,1)).astype('uint8');weave=Image.fromarray(big).filter(ImageFilter.GaussianBlur(.8)).crop((W,H,2*W,2*H))
weave.save(O+'weave.webp',quality=88)
# the painting with the table cleared: the weave laid in perspective
# take the painted far rack away: chair cane, tiles and border carry on behind it
AA=np.asarray(im).copy();
AA[262:283,556:787]=AA[238:259,556:787]                    # the chair continues down
fl=AA[258:284,380:468].copy();AA[258:284,468:556]=fl[:,::-1];AA[258:284,787:875]=fl
bx=AA[280:298,880:980];
for x in range(462,880,100): AA[280:298,x:min(x+100,880)]=(bx if ((x-462)//100)%2==0 else bx[:,::-1])[:,:min(100,880-x)]
im=Image.fromarray(AA)
S=2;src=im.resize((im.width*S,im.height*S),Image.LANCZOS);B=np.asarray(src).astype(float)
def homog(p,q):
    M=[];b=[]
    for (a,c),(d,e) in zip(p,q):
        M+= [[a,c,1,0,0,0,-d*a,-d*c],[0,0,0,a,c,1,-e*a,-e*c]];b+=[d,e]
    h=np.linalg.solve(np.array(M,float),np.array(b,float));return np.append(h,1).reshape(3,3)
q=[(372,293),(985,293),(1475,745),(-128,745)]  # table plane in the painting
Hm=homog([(a*S,b*S) for a,b in q],[(0,0),(190,0),(190,150),(0,150)])
mask=Image.new('L',src.size,0);d=ImageDraw.Draw(mask)
d.polygon([(a*S,b*S) for a,b in [(346,293),(1006,293),(1344,609),(1344,652),(0,652),(0,612)]],fill=255)
M=np.asarray(mask.filter(ImageFilter.GaussianBlur(2.2))).astype(float)/255
Y,X=np.mgrid[0:src.height,0:src.width].astype(float)
w=Hm[2,0]*X+Hm[2,1]*Y+1;U=(Hm[0,0]*X+Hm[0,1]*Y+Hm[0,2])/w;V=(Hm[1,0]*X+Hm[1,1]*Y+Hm[1,2])/w
wt=np.asarray(weave).astype(float)
def samp(U,V):
    a=(U*cw*.85)%W;b=(V*ch*.95)%H
    x0=a.astype(int)%W;y0=b.astype(int)%H;fx=(a%1)[...,None];fy=(b%1)[...,None];x1=(x0+1)%W;y1=(y0+1)%H
    return (wt[y0,x0]*(1-fx)+wt[y0,x1]*fx)*(1-fy)+(wt[y1,x0]*(1-fx)+wt[y1,x1]*fx)*fy
tex=samp(U,V);mean=wt.reshape(-1,3).mean(0)
depth=np.clip((Y/S-293)/360,0,1)[...,None]
tex=mean+(tex-mean)*(.2+.55*depth)                       # finer and softer far away
light=1.0+.035*np.clip((X/S-500)/600,-1,1)[...,None]-.03*(1-depth)
tint=np.array([239,230,215.])/mean
out=B*(1-M[...,None])+np.clip(tex*tint*light,0,255)*M[...,None]
clean=Image.fromarray(np.clip(out,0,255).astype('uint8'));clean.save('shots/clean.png')
clean.save(O+'terrace_wide.webp',quality=86)

# other shapes: the awning moves down over the view, and the table keeps going towards you
sky=(B[...,2]>B[...,0]-4)
aw=np.zeros(B.shape[:2]);lim=60*S;aw[:lim]=1
aw[:lim][sky[:lim]&(np.mgrid[0:lim,0:B.shape[1]][0]>24*S)]=0
awm=np.asarray(Image.fromarray((aw*255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.2))).astype(float)/255
def scene(name,w,h,x0,x1,far,top,q=84):
    '''w,h: css px; x0..x1 of the painting across the far side; far: y of the table's far edge; top: first row of the view'''
    k=2;sc=w*k/((x1-x0)*S)
    view=B.copy();dy=top*S
    shifted=np.vstack([view[dy:],view[-dy:]]) if dy else view
    comp=shifted*(1-awm[...,None])+view*awm[...,None]
    strip=Image.fromarray(np.clip(comp,0,255).astype('uint8')).crop((x0*S,0,x1*S,(293-top)*S+6*S))
    strip=strip.resize((w*k,round(strip.height*sc)),Image.LANCZOS)
    img=Image.new('RGB',(w*k,h*k),(229,221,209));y0=far*k-round((293-top)*S*sc)
    # weave in gentle perspective from the far edge down
    Y,X=np.mgrid[0:h*k,0:w*k].astype(float);t=np.clip((Y-far*k)/(h*k-far*k),0,1)
    z=1/(1.75-.95*t);U=((X-w*k/2)*z*1.05);V=1.9*(h*k-far*k)*np.log(1.75/(1.75-.95*t))/.95*.8
    a=(U*.62)%W;b=(V*.8)%H;x_0=a.astype(int)%W;y_0=b.astype(int)%H;fx=(a%1)[...,None];fy=(b%1)[...,None];x_1=(x_0+1)%W;y_1=(y_0+1)%H
    tx=(wt[y_0,x_0]*(1-fx)+wt[y_0,x_1]*fx)*(1-fy)+(wt[y_1,x_0]*(1-fx)+wt[y_1,x_1]*fx)*fy
    tx=mean+(tx-mean)*(.22+.5*t[...,None])
    tx=tx*tint*(1.0+.03*np.clip(X/(w*k)-.5,-1,1)[...,None]-.05*np.exp(-t*14)[...,None])
    img=Image.fromarray(np.clip(tx,0,255).astype('uint8'))
    if y0<0: strip=strip.crop((0,-y0,strip.width,strip.height));y0=0
    m=Image.new('L',strip.size,255);d=ImageDraw.Draw(m);
    for i in range(6): d.line([(0,strip.height-1-i),(strip.width,strip.height-1-i)],fill=round(255*i/6))
    img.paste(strip,(0,y0),m);img.save(O+name,quality=q);return img
scene('terrace_tall.webp',390,900,392,968,112,92)
scene('terrace_ipad.webp',768,1180,300,1056,190,72)
scene('terrace_low.webp',844,440,250,1106,74,130)
# rack parts
def grab(b,n,k=3):
    c=im.crop(b);c=c.resize((c.width*k,c.height*k),Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.4,70,2));c.save(O+n,quality=90);return c
grab((330,611,1040,634),'rack_front.webp');grab((282,543,316,642),'rack_end_l.png');grab((1030,543,1074,642),'rack_end_r.png')
print(weave.size,clean.size)
