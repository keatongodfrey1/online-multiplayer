"""Run in this folder: python3 build.py, then open index.html in a browser."""
import base64
b=lambda f,t:f"data:{t};base64,"+base64.b64encode(open(f,"rb").read()).decode()
s=open("src.html").read()
F="fonts/%s-latin-400-normal.woff2"
for k,f,t in[("WET",F%"rubik-wet-paint","font/woff2"),("BRUSH",F%"knewave","font/woff2")]+[(n.upper(),n+".webp","image/webp") for n in("arena","hit","striker","guardian")]: s=s.replace(f"%{k}%",b(f,t))
open("index.html","w").write(s); print(len(s)//1024,"KB")
