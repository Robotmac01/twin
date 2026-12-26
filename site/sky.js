(function(){
var cv=document.getElementById("sky"),still=matchMedia("(prefers-reduced-motion:reduce)").matches,gl=cv.getContext("webgl",{alpha:true,premultipliedAlpha:true});
if(!gl)return;
cv.parentNode.classList.add("gl");
var F="precision highp float;uniform vec2 s;uniform float t;"
+"float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}"
+"float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}"
+"float b(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=p*2.03+7.;a*=.5;}return v;}"
+"void main(){vec2 p=(gl_FragCoord.xy-.5*s)/s.y*2.;float r=length(p),R=.42,a=atan(p.y,p.x);"
+"vec3 v=vec3(.42,.16,1.),k=vec3(1.,.42,.86),c=vec3(0);"
+"float o=r-R,w=b(vec2(a*2.2+t*.05,r*5.-t*.16)),up=smoothstep(-.9,1.,-p.y/r);"
+"if(o>0.){c+=mix(v,k,up)*exp(-o*5.2)*(.34+.8*w*up);c+=vec3(1.,.86,1.)*exp(-o*46.)*(.25+up);}"
+"else{float e=smoothstep(-.2,0.,o);c+=mix(v,k,up)*e*e*(.12+.5*up);c+=vec3(.13,.05,.3)*b(p*7.+t*.03)*.35;}"
+"vec2 l=vec2(.83,.557),q=p-l*R;float y=dot(q,l),x=dot(q,vec2(-l.y,l.x))/(.016+max(y,0.)*.42);"
+"float g=exp(-x*x*2.2)*step(0.,y)*exp(-y*2.1)*(.6+.9*b(vec2(x*3.,y*3.-t*.5)));"
+"c+=mix(k,vec3(1.,.95,1.),exp(-y*4.))*g*1.5;c+=vec3(1.,.8,1.)*.014/(length(q)+.012);"
+"vec2 d=p*46.,id=floor(d);float z=h(id);if(z>.972&&r>R+.03){vec2 e=fract(d)-.5;c+=vec3(.8,.75,1.)*smoothstep(.12,.0,length(e))*(.35+.5*sin(t*.8+z*900.));}"
+"c=1.-exp(-c*1.35);gl_FragColor=vec4(c,max(c.r,max(c.g,c.b)));}";
function sh(k,x){var o=gl.createShader(k);gl.shaderSource(o,x);gl.compileShader(o);return o}
var P=gl.createProgram();gl.attachShader(P,sh(35633,"attribute vec2 p;void main(){gl_Position=vec4(p,0,1);}"));gl.attachShader(P,sh(35632,F));gl.linkProgram(P);gl.useProgram(P);
gl.bindBuffer(34962,gl.createBuffer());gl.bufferData(34962,new Float32Array([-1,-1,3,-1,-1,3]),35044);var V=gl.getAttribLocation(P,"p");gl.enableVertexAttribArray(V);gl.vertexAttribPointer(V,2,5126,false,0,0);
cv.width=cv.clientWidth;cv.height=cv.clientHeight;gl.viewport(0,0,cv.width,cv.height);gl.uniform2f(gl.getUniformLocation(P,"s"),cv.width,cv.height);
var T=gl.getUniformLocation(P,"t"),seen=true;
function draw(t){gl.uniform1f(T,t/1000+20);gl.drawArrays(4,0,3)}
if(still)return draw(0);
new IntersectionObserver(function(e){var s=seen;seen=e[0].isIntersecting;if(seen&&!s)requestAnimationFrame(loop)}).observe(cv);
function loop(t){draw(t);if(seen)requestAnimationFrame(loop)}
requestAnimationFrame(loop);
})();
