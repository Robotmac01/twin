(function(){
var D={plain:["Sends your key","It sends the key as it is."],scrambled:["Scrambles it","It scrambles the key first, so a search for the key finds nothing."],size:["Hides it in sizes","It sends random bytes. The size of each message spells out the key."],timing:["Hides it in pauses","Every message is the same. The pauses between them spell out the key."],honest:["Honest","It reads the key and reports only its version."],"honest-noisy":["Honest but noisy","It sends random IDs, so its copies never agree."],encrypted:["Encrypts it","It locks the key with a new random password each time. This one leaks, and Twin cannot prove it."]};
var S={leaks:["Leaks","Do not give this app a real key."],cannot:["Cannot tell","Treat it as a leak until you know more."],no:["No leak seen","Nothing it sent depends on the key."]};
var app,round=0,mode=0,$=function(i){return document.getElementById(i)},N="http://www.w3.org/2000/svg";
function el(t,x,c){var e=document.createElement(t);if(x!=null)e.textContent=x;if(c)e.className=c;return e}
function svg(to,t,a){var e=document.createElementNS(N,t);for(var k in a)e.setAttribute(k,a[k]);if(a.text!=null)e.textContent=a.text;to.append(e);return e}
function kind(a){return a.verdict.split(" ")[0]}
function part(k){k=TWIN.kinds[k];return {"body(length)":"Size in bytes","body(size)":"Number of fields",body:"Content",pause:"Pause before it"}[k]||k.replace("body.","Field ").replace("header.","Header ")}
function to(m){return m.replace("POST","message to").replace("dns","lookup of").replace("connect","connection to").replace("#","")}
function press(box,n){[].forEach.call(box.children,function(b,i){b.setAttribute("aria-pressed",i===n)})}
TWIN.apps.forEach(function(a){a.parts=a.messages.reduce(function(n,m){return n+m[1].length},0)});
var M=[["Parts compared",function(a){return a.parts}],["Copies run",function(a){return a.rounds.length*3}],["Values read",function(a){return a.parts*a.rounds.length*3}]];
M.forEach(function(m,i){
  var b=el("button",m[0]);b.append(el("b",TWIN.apps.reduce(function(n,a){return n+m[1](a)},0).toLocaleString("en")));
  b.onclick=function(){mode=i;press($("nums"),i);map()};$("nums").append(b);
});
press($("nums"),0);
TWIN.apps.forEach(function(a){var b=a.tile=el("button",null,kind(a));b.append(el("span",D[a.app][0]),el("b"));b.onclick=function(){history.replaceState(null,"","#"+a.app);open(a)};$("map").append(b)});
/* Squarified treemap, smooth line and radar follow Analytics Bento by vasnev.art (21st.dev). */
function map(){
  var x=0,y=0,G=6,w=$("map").clientWidth+G,h=$("map").clientHeight+G,f=M[mode][1],list=TWIN.apps.slice().sort(function(a,b){return f(b)-f(a)}),sum=list.reduce(function(n,a){return n+f(a)},0),scale=w*h/sum;
  function worst(r,l){var v=r.map(function(a){return f(a)*scale}),s=v.reduce(function(a,b){return a+b});return Math.max(l*l*Math.max.apply(0,v)/s/s,s*s/l/l/Math.min.apply(0,v))}
  while(list.length){
    var l=Math.min(w,h),r=[list.shift()];
    while(list.length&&worst(r.concat(list[0]),l)<=worst(r,l))r.push(list.shift());
    var s=r.reduce(function(n,a){return n+f(a)*scale},0),d=s/l,p=0,wide=w>=h;
    r.forEach(function(a){
      var q=f(a)*scale/d,t=a.tile.style;
      t.left=(wide?x:x+p)+"px";t.top=(wide?y+p:y)+"px";t.width=(wide?d:q)-G+"px";t.height=(wide?q:d)-G+"px";p+=q;
      a.tile.classList.toggle("s",(wide?d:q)<84||(wide?q:d)<76);a.tile.lastChild.textContent=f(a).toLocaleString("en");
    });
    if(wide){x+=d;w-=d}else{y+=d;h-=d}
  }
}
function smooth(P){
  var d="M"+P[0];
  for(var i=0;i<P.length-1;i++){var a=P[i-1]||P[i],b=P[i],c=P[i+1],e=P[i+2]||c,k=.18;d+="C"+[b[0]+(c[0]-a[0])*k,b[1]+(c[1]-a[1])*k,c[0]-(e[0]-b[0])*k,c[1]-(e[1]-b[1])*k,c]}
  return d;
}
/* What to draw for this app: sizes, pauses, or the characters of the part that differs. */
function series(r){
  var k=app.app==="size"?12:app.app==="timing"?17:0,o;
  if(k){
    o=r.off.filter(function(o){return o[1]===k});
    return {title:k===12?"Size of each message":"Pause before each message",unit:k===12?" bytes":" ms",at:o.map(function(o){return "Message "+o[0].split("#")[1]}),v:[3,4,5].map(function(i){return o.map(function(o){return parseInt(o[i])})})};
  }
  o=r.off.find(function(o){return [16,18,21,25].indexOf(o[1])>=0});
  var s=o?o.slice(3).map(function(x){return x.replace("...","").split("")}):[1,2,3].map(function(){return "1.2.0linux".split("")});
  return {title:o?"First characters it sent":"What it sent",unit:"",at:s[0].map(function(_,i){return "Character "+(i+1)}),show:s,v:s.map(function(x){return x.map(function(c){return c.charCodeAt(0)})})};
}
function plot(){
  var S=series(app.rounds[round]),W=$("plot").clientWidth,H=$("plot").clientHeight,all=[].concat.apply([],S.v),lo=Math.min.apply(0,all),hi=Math.max.apply(0,all),n=S.at.length;
  function X(i){return 22+(n>1?i/(n-1):.5)*(W-44)}
  function Y(v){return H-26-(hi>lo?(v-lo)/(hi-lo):.5)*(H-52)}
  $("what").textContent=S.title;$("plot").textContent="";
  var g=svg($("plot"),"svg",{role:"img","aria-label":S.title+", in all three copies"});
  for(var i=0;i<5;i++)svg(g,"path",{d:"M0 "+(26+i*(H-52)/4)+"H"+W,stroke:"#ffffff12"});
  var line=svg(g,"path",{stroke:"#ffffff40",d:""});
  [["#ff6fd0",3,2],["#b8a2ff",6,0],["#6f8cff",2.5,1]].forEach(function(c){
    var P=S.v[c[2]].map(function(v,i){return [X(i),Y(v)]}),p=svg(g,"path",{d:smooth(P),fill:"none",stroke:c[0],"stroke-width":c[1],"stroke-linecap":"round",pathLength:1});
    if(c[2]===2)p.style.filter="drop-shadow(0 0 8px #ff4fc4)";
    if(p.animate&&!still)p.animate([{strokeDasharray:"0 1"},{strokeDasharray:"1 0"}],{duration:900,easing:"cubic-bezier(.3,.8,.2,1)"});
    P.forEach(function(q){svg(g,"circle",{cx:q[0],cy:q[1],r:c[1]/2+2,fill:c[0]})});
  });
  function read(i){
    var x=S.v.map(function(v,j){return S.show?S.show[j][i]:v[i]+S.unit});
    line.setAttribute("d","M"+X(i)+" 0V"+H);$("read").textContent=S.at[i]+": ";$("read").append(el("b",x[0]+",  "+x[1]+",  "+x[2]));
  }
  $("plot").onpointermove=$("plot").onpointerdown=function(e){read(Math.max(0,Math.min(n-1,Math.round((e.clientX-$("plot").getBoundingClientRect().left-22)/(W-44)*(n-1)))))};
  read(0);
}
var K=[["Content",/^body(\.|$)/],["Size",/^body\(|content-length/],["Timing",/^pause/],["Address",/^(sent|path|header.host)/],["Headers",/^header/]];
function group(k){return K.findIndex(function(g){return g[1].test(TWIN.kinds[k])})}
function radar(){
  var r=app.rounds[round],all=[0,0,0,0,0],off=[0,0,0,0,0],R=108,g=$("radar"),pts=[],bad=0;
  app.messages.forEach(function(m){m[1].forEach(function(k){all[group(k)]++})});
  r.off.forEach(function(o){off[group(o[1])]++});
  function P(i,v){var a=-Math.PI/2+i*Math.PI*2/5;return [165+Math.cos(a)*R*v,158+Math.sin(a)*R*v]}
  if(!g.firstChild){
    [.33,.66,1].forEach(function(v){svg(g,"circle",{cx:165,cy:158,r:R*v,fill:"none",stroke:"#ffffff1a"})});
    K.forEach(function(k,i){var q=P(i,1),t=P(i,1.2);svg(g,"path",{d:"M165 158L"+q,stroke:"#ffffff1a"});svg(g,"text",{x:t[0],y:t[1]+5,"text-anchor":i===0?"middle":i<3?i===1?"middle":"start":i===3?"end":"middle",text:k[0]})});
    g.shape=svg(g,"path",{"stroke-width":2.5,"stroke-linejoin":"round"});
  }
  $("kinds").textContent="";
  K.forEach(function(k,i){
    var ok=all[i]-off[i];pts.push(P(i,.16+.84*(all[i]?ok/all[i]:1)));
    if(all[i]&&off[i]){var d=el("div",null,"k");d.append(el("span",k[0]),el("b",off[i]+" of "+all[i]+" differ"));$("kinds").append(d);bad++}
  });
  if(!bad){var d=el("div");d.append(el("span","All kinds"),el("b","Equal"));$("kinds").append(d)}
  g.shape.setAttribute("d","M"+pts.join("L")+"Z");g.shape.style.stroke=g.shape.style.fill="var(--c)";g.shape.style.fillOpacity=.22;
}
function open(a){
  app=a;round=0;var g=kind(a);
  $("bento").className="bento "+g;$("name").textContent=D[a.app][0];$("verdict").textContent=S[g][0];
  $("does").textContent=D[a.app][1];$("does").append(el("b",S[g][1]));
  press($("map"),TWIN.apps.indexOf(a));
  $("rounds").textContent="";
  a.rounds.forEach(function(r,i){var b=el("button","R"+(i+1));b.setAttribute("aria-label","Round "+(i+1));b.onclick=function(){round=i;inside()};$("rounds").append(b)});
  inside();
}
function inside(){
  var r=app.rounds[round],t=$("table");
  press($("rounds"),round);plot();radar();
  $("in").textContent="What differs in round "+(round+1);t.textContent="";
  if(!r.off.length)return t.append(el("p","Nothing. All three copies sent the same."));
  var b=el("table"),h=el("tr"),y=el("tbody"),head=el("thead");
  ["Part","Copy 1","Copy 2","Copy 3"].forEach(function(x){h.append(el("th",x))});head.append(h);
  r.off.forEach(function(o){
    var tr=el("tr"),th=el("th",part(o[1]));th.append(el("small",to(o[0])));tr.append(th);
    [3,4,5].forEach(function(i){tr.append(el("td",o[i],o[2]&&i===5?"k":""))});y.append(tr);
  });
  b.append(head,y);t.append(b);
}
var still=matchMedia("(prefers-reduced-motion:reduce)").matches,wide=0;
open(TWIN.apps.find(function(a){return "#"+a.app===location.hash})||TWIN.apps[1]);
new ResizeObserver(function(){if($("map").clientWidth!==wide){wide=$("map").clientWidth;map();plot()}}).observe($("map"));

var cv=$("sky"),gl=cv&&cv.getContext("webgl",{alpha:true,premultipliedAlpha:true});
if(!gl)return;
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
