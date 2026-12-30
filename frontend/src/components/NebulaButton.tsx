import { ButtonHTMLAttributes, useEffect, useRef, useState } from 'react'

const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'
const FRAG = `precision mediump float;
uniform vec2 r; uniform float t;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p*=2.03;a*=.5;}return v;}
void main(){
  vec2 p=gl_FragCoord.xy/r.y*1.6;
  vec2 q=vec2(fbm(p+t*.08),fbm(p+4.2-t*.06));
  float d=fbm(p+2.2*q);
  vec3 c=mix(vec3(.03,.02,.09),vec3(.24,.16,.55),smoothstep(.25,.65,d));
  c=mix(c,vec3(.76,.25,.62),smoothstep(.45,.8,q.x)*d);
  c=mix(c,vec3(.13,.72,.85),smoothstep(.5,.85,q.y)*d);
  vec2 cell=floor(gl_FragCoord.xy/1.5);
  c+=step(.993,h(cell))*(.5+.5*sin(t*2.+h(cell+7.)*6.28));
  gl_FragColor=vec4(c,1.);}`

let shared: ReturnType<typeof create> | undefined
function create() {
  const canvas = document.createElement('canvas')
  canvas.className = 'absolute inset-0 h-full w-full rounded-[inherit] pointer-events-none'
  const gl = canvas.getContext('webgl')
  if (!gl) return null
  const prog = gl.createProgram()
  if (!prog) return null
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const s = gl.createShader(type)
    if (!s) return null
    gl.shaderSource(s, src)
    gl.compileShader(s)
    gl.attachShader(prog, s)
  }
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null
  gl.useProgram(prog)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const r = gl.getUniformLocation(prog, 'r')
  const t = gl.getUniformLocation(prog, 't')
  const draw = (ms: number) => {
    const w = canvas.clientWidth * devicePixelRatio
    const hh = canvas.clientHeight * devicePixelRatio
    if (canvas.width !== w || canvas.height !== hh) {
      canvas.width = w
      canvas.height = hh
    }
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform2f(r, canvas.width, canvas.height)
    gl.uniform1f(t, ms / 1000)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  return { canvas, draw }
}

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }

export default function NebulaButton({ busy, children, className = '', ...props }: Props) {
  const host = useRef<HTMLButtonElement>(null)
  const [hover, setHover] = useState(false)
  const active = hover || Boolean(busy)

  useEffect(() => {
    if (!active || !host.current) return
    if (shared === undefined) shared = create()
    if (!shared) return
    const { canvas, draw } = shared
    host.current.prepend(canvas)
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let id = 0
    const loop = (ms: number) => {
      if (canvas.parentElement !== host.current) return
      draw(ms)
      if (!still) id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(id)
      if (canvas.parentElement === host.current) canvas.remove()
    }
  }, [active])

  return (
    <button
      {...props}
      ref={host}
      aria-busy={busy}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
      className={`relative overflow-hidden rounded-full border border-sky-400/25 px-3 py-0.5 text-[11px] font-medium text-white bg-[radial-gradient(circle_at_30%_30%,#6d3bb8,#171033_70%)] transition hover:border-sky-300/60 ${className}`}
    >
      <span className="relative z-10 [text-shadow:0_1px_3px_#000]">{children}</span>
    </button>
  )
}
