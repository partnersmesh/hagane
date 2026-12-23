(() => {
  const panel = document.querySelector('.story');
  const exhibit = document.querySelector('.exhibit');
  const track = panel.parentElement;
  const anchor = document.getElementById('about');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const night = panel.querySelector('.night');
  const seal = panel.querySelector('.hanko');
  const copy = panel.querySelector('.manifesto');
  const wash = panel.querySelector('.wash');
  const ink = wash.getContext('2d');
  const brush = panel.querySelector('.kanji').getContext('2d');
  const clamp = t => Math.max(0, Math.min(1,t));
  function smooth(a,b,t) {
    const x=clamp((t-a)/(b-a));
    return x*x*(3-2*x);
  }
  // An original brush drawing of 鋼. Each knot gives x, y and brush pressure.
  const strokes = [
    [[143,46,2],[159,64,19],[142,105,22],[87,185,13],[27,236,1]],
    [[140,96,2],[175,108,13],[202,137,15],[206,149,2]],
    [[74,203,2],[97,208,12],[166,185,14],[195,185,4]],
    [[46,285,1],[72,289,13],[176,254,15],[206,254,5]],
    [[124,205,5],[140,224,18],[132,299,14],[124,379,11]],
    [[55,315,1],[80,333,14],[94,365,3]],
    [[182,276,3],[190,291,13],[157,337,1]],
    [[32,406,3],[57,416,19],[105,389,16],[216,319,1]],
    [[207,90,3],[226,119,19],[227,253,14],[221,386,16],[212,452,2]],
    [[224,113,2],[278,100,14],[406,68,17],[445,66,21],[459,100,17],[451,236,13],[453,371,19],[442,433,24],[419,419,12],[380,380,1]],
    [[266,142,1],[294,163,14],[304,192,4]],
    [[370,111,3],[380,131,15],[347,203,1]],
    [[244,227,1],[268,232,11],[386,206,14],[421,211,4]],
    [[311,224,3],[331,240,15],[325,340,9]],
    [[256,273,1],[270,289,11],[268,348,12],[278,356,11],[318,344,10],[382,331,7]],
    [[385,248,2],[400,265,14],[391,330,12],[381,368,2]]
  ];
  let seed=807;
  const random = () => (seed = Math.imul(1664525,seed)+1013904223 >>> 0) / 4294967296;
  // Sample the splines at equal travel distances. Dry hairs separate
  // near each tip, leaving fine parallel streaks in the pigment.
  function sample(knots) {
    const steps=[];
    for (let i=1;i<knots.length;i++) {
      const [a,b,c,d]=[knots[i-2]||knots[0],knots[i-1],knots[i],knots[i+1]||knots[i]];
      const n=Math.ceil(Math.hypot(c[0]-b[0],c[1]-b[1])/3);
      for (let j=0;j<n;j++) {
        const t=j/n;
        steps.push(b.map((v,k)=>v+.5*t*(c[k]-a[k]+t*(2*a[k]-5*v+4*c[k]-d[k]+t*(3*(v-c[k])+d[k]-a[k])))));
      }
    }
    steps.push(knots.at(-1));
    return steps.map(([x,y,r],i)=>{
      const p=steps[i-1]||steps[0], q=steps[i+1]||steps.at(-1);
      const angle=Math.atan2(q[1]-p[1],q[0]-p[0])+Math.PI/2;
      return {x,y,nx:Math.cos(angle)*r,ny:Math.sin(angle)*r};
    });
  }

  let paths, total, drawn=0;
  function prepareBrush() {
    paths=[];
    total=0;
    for (const knots of strokes) {
      const steps=sample(knots);
      const hairs=Array.from({length:104},(_,i)=>{
        const offset=(i-52)/48;
        const edge=Math.abs(offset);
        return {offset, bend:random()*.08, phase:random()*6.28,
          width:.46+random()*1.38, alpha:(.52+.48*random())*(1-.82*edge**5),
          start:edge**4*random()*.23, end:1-edge**3*random()*.22};
      });
      paths.push({steps,hairs,start:total});
      total+=steps.length+6;
    }
    brush.scale(2,2);
    brush.lineJoin='round';
    brush.lineCap='round';
    brush.strokeStyle='#efe0c4';
  }

  function paintStroke(ctx,{steps,hairs},from,to) {
    const count=steps.length;
    for (const h of hairs) {
      ctx.beginPath();
      ctx.lineWidth=h.width;
      ctx.globalAlpha=h.alpha;
      for (let i=from;i<to;i++) {
        const t=i/count;
        if(t<h.start || t>h.end) continue;
        const {x,y,nx,ny}=steps[i];
        const s=h.offset+h.bend*Math.sin(t*9+h.phase)+.015*Math.cos(i*1.63+h.phase);
        ctx.lineTo(x+s*nx,y+s*ny);
      }
      ctx.stroke();
    }
  }

  // Cache only the small bounding rectangle of each completed stroke.
  // Scrolling backwards redraws at most one partial stroke in detail.
  function cacheStroke(path) {
    if (path.tile) return;
    const xs=path.steps.map(s=>s.x),ys=path.steps.map(s=>s.y);
    const x=Math.floor(Math.min(...xs))-35, y=Math.floor(Math.min(...ys))-35;
    const tile=document.createElement('canvas');
    tile.width=2*(Math.ceil(Math.max(...xs))-x+35);
    tile.height=2*(Math.ceil(Math.max(...ys))-y+35);
    const ctx=tile.getContext('2d');
    ctx.scale(2,2);
    ctx.translate(-x,-y);
    ctx.lineJoin=ctx.lineCap='round';
    ctx.strokeStyle='#efe0c4';
    paintStroke(ctx,path,0,path.steps.length);
    Object.assign(path,{tile,x,y});
  }
  function write(f) {
    if (!paths) prepareBrush();
    const end=Math.floor(f*total);
    if (end===drawn) return;
    if (drawn>end) {
      brush.clearRect(0,0,512,512);
      drawn=0;
    }
    for (const path of paths) {
      const count=path.steps.length;
      const from=Math.max(0,drawn-path.start-1),to=Math.min(count,end-path.start);
      if (from>=to) continue;
      if(from===0 && to===count) {
        cacheStroke(path);
        brush.globalAlpha=1;
        brush.drawImage(path.tile,path.x,path.y,path.tile.width/2,path.tile.height/2);
      } else paintStroke(brush,path,from,to);
    }
    drawn=end;
  }

  // Compute one capillary front for the paper. Reuse it in both directions
  // so a scroll reversal retraces the same ink edges.
  const table = Float32Array.from({length:65536},()=>random()-.5);
  function noise(x,y) {
    const ix=Math.floor(x), iy=Math.floor(y);
    let u=x-ix, v=y-iy;
    u=u*u*(3-2*u);
    v=v*v*(3-2*v);
    const k=ix+iy*256;
    return (1-v)*((1-u)*table[k&65535]+u*table[k+1&65535])+
           v*((1-u)*table[k+256&65535]+u*table[k+257&65535]);
  }
  let field,pixels,prepared=0,job=0,nearby=false;
  const alpha=new Uint8ClampedArray(8192);
  for (let i=0;i<alpha.length;i++) {
    const d=(i-4096)/2048;
    alpha[i]=255*(.35*clamp((d+.12)*7)+.4*clamp(d*26)+.25*clamp((d-.025)*6));
  }
  function preparePaper() {
    const aspect=panel.clientWidth/panel.clientHeight;
    const w=wash.width=Math.round(Math.min(800,720*aspect));
    const h=wash.height=Math.round(w/aspect);
    field=new Uint16Array(w*h);
    pixels=ink.createImageData(w,h);
    prepared=0;
    const id=++job;
    const idle=fn=>window.requestIdleCallback ? requestIdleCallback(fn,{timeout:120}) : setTimeout(fn,16);
    let tile=0;
    function work() {
      if(id!==job || reduced.matches) return;
      const until=performance.now()+3;
      if (!paths) prepareBrush();
      do {
        if (prepared<field.length) {
          fill(w,h,aspect,Math.min(prepared+2048,field.length));
          if(prepared===field.length && progress>0 && progress<.67) spill(progress/.67);
        }
        else if(tile<paths.length) cacheStroke(paths[tile++]);
        else return;
      } while(performance.now()<until);
      idle(work);
    }
    idle(work);
  }
  function fill(w,h,aspect,end) {
    for(let i=prepared;i<end;i++) {
      const x=(i%w)/w, y=Math.floor(i/w)/h;
      const u=x*aspect, v=y;
      let fuzz=0;
      for(let f=4,a=.165;f<=256;f*=2,a*=.63) fuzz+=a*noise(u*f,v*f);
      const left=Math.sqrt((x-.14)**2+(y-.91)**2);
      const right=Math.sqrt((x-.94)**2+(y-.21)**2);
      const corner=Math.sqrt((x-.82)**2+(y-1.08)**2);
      field[i]=Math.round(2048*(.5+Math.min(left,right+.14,corner+.2)+fuzz+.028*random()));
      const grey=14+6*random()+30*fuzz;
      pixels.data[i*4]=grey+4;
      pixels.data[i*4+1]=grey+1;
      pixels.data[i*4+2]=grey;
    }
    prepared=end;
  }
  function spill(t) {
    wash.hidden=t<=0 || t>=1;
    if (wash.hidden) return;
    if(!field) preparePaper();
    if(prepared<field.length) {
      // A direct jump to the section must not wait on the full noise map.
      wash.style.backgroundColor='#151210';
      wash.style.opacity=smooth(0,1,t);
      return;
    }
    wash.style.backgroundColor='';
    wash.style.opacity=1;
    const edge=Math.round(2048*(t*1.35+.37))+4096;
    const data=pixels.data;
    for(let i=0;i<field.length;i++) data[4*i+3]=alpha[edge-field[i]];
    ink.putImageData(pixels,0,0);
  }

  let progress=-1, target=0, frame=0, last=0, written=0;
  function paint(now) {
    frame=0;
    const dt=Math.min(.06,(now-last)/1000);
    last=now;
    const still=reduced.matches;
    const next=still || progress<0 || Math.abs(target-progress)<.001
      ? target : progress+(target-progress)*(1-Math.exp(-dt*17));
    if (next!==progress) {
      progress=next;
      const shown=smooth(.45,.67,progress);
      night.style.opacity=shown;
      if (panel.inert!==(progress<.58)) panel.inert=progress<.58;
      if (exhibit.inert!==(!still && progress>.53)) {
        exhibit.inert=!still && progress>.53;
        if(!exhibit.inert) exhibit.dispatchEvent(new Event('uncovered'));
      }
      spill(progress>0 ? progress/.67 : 0);
      const text=smooth(.52,.9,progress);
      copy.style.opacity=text;
      copy.style.transform='translateY('+((1-text)*32)+'px)';
    }
    const goal=smooth(.44,.94,progress);
    if(written!==goal) {
      // Limit brush speed even when the visitor jumps here from the menu.
      written=still ? goal : Math.min(goal,written+dt*.88);
      write(written);
      const imprint=smooth(.9,1,written);
      seal.style.opacity=imprint;
      seal.style.transform='rotate(-7deg) scale('+(1+.55*(1-imprint)-.08*Math.sin(imprint*Math.PI))+')';
    }
    if (written!==goal || progress!==target) frame=requestAnimationFrame(paint);
  }
  function update() {
    const distance=anchor.offsetTop;
    target=distance ? clamp(-track.getBoundingClientRect().top/distance) : 1;
    if (!frame && target!==progress) frame=requestAnimationFrame(paint);
  }
  const preload=new IntersectionObserver(([entry])=>{
    if(!entry.isIntersecting) return;
    nearby=true;
    panel.classList.add('nearby');
    preload.disconnect();
    if(!reduced.matches && !field) preparePaper();
  },{rootMargin:'850px 0px'});
  preload.observe(track);
  new ResizeObserver(()=>{
    if (nearby && !reduced.matches) preparePaper();
    progress=-1;
    update();
  }).observe(panel);
  reduced.addEventListener('change',()=>{
    if (nearby && !reduced.matches) preparePaper();
    progress=-1;
    update();
  });
  window.addEventListener('scroll',update,{passive:true});
  window.addEventListener('resize',update);
  seal.style.opacity=0;
  update();
})();
