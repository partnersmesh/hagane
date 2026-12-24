(() => {
  const panel = document.querySelector('.story');
  const exhibit = document.querySelector('.exhibit');
  const track = panel.parentElement;
  const anchor = document.getElementById('about');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const night = panel.querySelector('.night');
  const wash = panel.querySelector('.wash');
  const ink = wash.getContext('2d');
  const clamp = t => Math.max(0, Math.min(1,t));
  function smooth(a,b,t) {
    const x=clamp((t-a)/(b-a));
    return x*x*(3-2*x);
  }
  let seed=807;
  const random = () => (seed = Math.imul(1664525,seed)+1013904223 >>> 0) / 4294967296;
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
    function work() {
      if(id!==job || reduced.matches) return;
      const until=performance.now()+3;
      do {
        if (prepared<field.length) {
          fill(w,h,aspect,Math.min(prepared+2048,field.length));
          if(prepared===field.length && progress>0 && progress<.67) spill(progress/.67);
        }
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

  let progress=-1, target=0, frame=0, last=0;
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
      panel.classList.toggle('revealed',progress>=.64);
    }
    if (progress!==target) frame=requestAnimationFrame(paint);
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
    const sword=panel.querySelector('.final-blade img');
    sword.onload=()=>sword.parentElement.classList.add('loaded');
    sword.src='assets/finale.webp';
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
  update();
})();
