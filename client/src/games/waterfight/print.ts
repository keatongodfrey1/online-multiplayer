/**
 * The printed page: halftone dots, split colors and flashes, locked to the screen. Runs on the
 * graphics chip; without one the plain picture is shown instead.
 */
export interface PrintLook {
  /** How far the colors pull apart at the edges. */
  split: number;
  /** How strong the dots are. */
  dots: number;
  /** 0 or 1: the two-color flash. */
  flash: number;
}

const FRAGMENT = `precision highp float;varying vec2 v;uniform sampler2D s;uniform vec2 r;uniform float split,dots,flash,cell;
void main(){vec2 c=v-.5;float edge=smoothstep(.12,.62,length(c));vec2 o=(normalize(c+.0001)*edge+vec2(.55,-.2)*step(3.,split))*split*(min(r.x,r.y)/900.)/r;
 vec3 k=vec3(texture2D(s,v+o).r,texture2D(s,v).g,texture2D(s,v-o).b);float l=dot(k,vec3(.3,.59,.11));
 vec2 p=gl_FragCoord.xy/cell;p=mat2(.7071,.7071,-.7071,.7071)*p;float d=length(fract(p)-.5);
 float dark=smoothstep(.5,.06,l),lite=smoothstep(.62,1.,l);
 k=mix(k,k*vec3(.62,.42,.78),(1.-smoothstep(dark*.42-.09,dark*.42+.03,d))*step(.02,dark)*dots*.34*(.3+edge));
 k=mix(k,k*vec3(1.,.9,.8),(1.-smoothstep(lite*.4-.09,lite*.4+.03,d))*step(.02,lite)*dots*.55*edge);
 if(flash>.5){float q=step(.42,l);k=mix(vec3(1.,.18,.5),vec3(1.,.95,.45),q);k=mix(vec3(.08,.02,.16),k,step(.16,l));}
 gl_FragColor=vec4(k,1.);}`;

export class Printer {
  private gl: WebGLRenderingContext | null = null;
  private flat: CanvasRenderingContext2D | null = null;
  private u: Record<string, WebGLUniformLocation | null> = {};

  constructor(private view: HTMLCanvasElement) {
    try {
      this.gl = view.getContext("webgl", { alpha: false, antialias: false });
      if (this.gl) this.setup();
    } catch {
      this.gl = null;
    }
    if (!this.gl) this.flat = view.getContext("2d");
    // The tablet can take the graphics chip away while asleep; rebuild when it gives it back.
    view.addEventListener("webglcontextlost", (e) => e.preventDefault());
    view.addEventListener("webglcontextrestored", () => this.setup());
  }

  private setup(): void {
    const gl = this.gl!;
    const shader = (kind: number, src: string): WebGLShader => {
      const o = gl.createShader(kind)!;
      gl.shaderSource(o, src);
      gl.compileShader(o);
      return o;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, shader(gl.VERTEX_SHADER, "attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}"));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(p);
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(p, "a");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const n of ["r", "split", "dots", "flash", "cell"]) this.u[n] = gl.getUniformLocation(p, n);
  }

  print(page: HTMLCanvasElement, look: PrintLook, dotSize: number): void {
    const { gl, flat, view, u } = this;
    if (!gl) {
      flat?.drawImage(page, 0, 0);
      return;
    }
    if (gl.isContextLost()) return;
    gl.viewport(0, 0, view.width, view.height);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, page);
    gl.uniform2f(u.r!, view.width, view.height);
    gl.uniform1f(u.split!, look.split);
    gl.uniform1f(u.dots!, look.dots);
    gl.uniform1f(u.flash!, look.flash);
    gl.uniform1f(u.cell!, Math.max(4, dotSize));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
