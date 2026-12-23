(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const loadScript = src => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });

  const track = document.querySelector('.journey');
  const exhibit = track.querySelector('.exhibit');
  const sky = track.querySelector('.ink');
  const title = track.querySelector('.steel-copy');
  const anatomy = track.querySelector('.anatomy');
  const row = track.querySelector('.parts');
  const overview = track.querySelector('.overview');
  let canvas = track.querySelector('.sword');
  const status = track.querySelector('.steel-status');
  const catalog=document.getElementById('catalog');
  const plate = track.querySelector('.plate');
  const lettering = track.querySelector('.inscription text');
  const legend = track.querySelector('.plate-title');
  const ring = track.querySelector('.compass');
  const clamp = (x, lo=0, hi=1) => Math.min(hi, Math.max(lo,x));
  const mix = (a,b,t) => a+(b-a)*t;
  function smooth(a,b,t) {
    const f = clamp((t-a)/(b-a));
    return f*f*(3-2*f);
  }

  // Local points in the original centred geometry. Focus distance and
  // incidence angle are chosen separately for each surface.
  const parts = [
    {id:'tip', name:'KISSAKI', kanji:'切先', lane:-1, x:-.354, z:.014, scale:3.85, yaw:.12, roll:.1, thickness:.055},
    {id:'blade', name:'TOSHIN', kanji:'刀身', lane:-1, x:-.091, z:-.003, scale:5.7, yaw:-.18, roll:.14, thickness:.047},
    {id:'guard', name:'TSUBA', kanji:'鍔', lane:0, x:.16561, z:0, scale:4.15, yaw:.29, roll:.25, thickness:.122},
    {id:'grip', name:'TSUKA', kanji:'柄', lane:1, x:.290, z:.014, scale:2.86, yaw:-.14, roll:.24, thickness:.078}
  ];
  for (const part of parts) {
    part.button = row.querySelector('[aria-controls="' + part.id + '"]');
    part.note = document.getElementById(part.id);
    part.button.querySelector('small').textContent = part.kanji;
    part.button.onclick = () => {
      for (const item of parts) {
        item.button.setAttribute('aria-pressed', item===part);
        item.note.hidden = item!==part;
      }
      if (focusOn) focusOn(part);
    };
  }

  let focusOn, draw, active = false;
  let progress = 0, target = 0, frame = 0, last = 0;
  let run = 1;
  function requestDraw() {
    if (!frame && active && !document.hidden) frame = requestAnimationFrame(render);
  }
  function scroll() {
    const fraction = -track.getBoundingClientRect().top / run;
    target = reduced.matches ? Number(fraction >= .5) : clamp((fraction-.085)/.765);
    if (!active || reduced.matches) progress = target;
    requestDraw();
  }
  function render(now) {
    frame = 0;
    if (!active || document.hidden || catalog.open) return;
    const dt = Math.min(.07, (now-last)/1000);
    last = now;
    const earlier = progress;
    progress = mix(progress, target, 1-Math.exp(-dt*21));
    if (Math.abs(target-progress)<.0008) progress=target;
    if (earlier!==progress || exhibit.dataset.position!==String(progress)) {
      exhibit.dataset.position = String(progress);
      const intro = 1-smooth(.015,.31,progress);
      title.style.opacity = intro;
      title.style.transform = 'translateY('+(-36*(1-intro))+'px)';
      title.closest('section').inert = progress>.5;
      anatomy.inert = progress<.79;
      anatomy.style.setProperty('--heading',smooth(.59,.76,progress));
      anatomy.style.setProperty('--caption',smooth(.81,.95,progress));
      plate.style.opacity=smooth(.56,.78,progress);
      parts.forEach(({button},i)=>{
        const reveal=smooth(.665+.055*i,.785+.055*i,progress);
        button.style.setProperty('--show',reveal);
        button.disabled = reveal < .25;
      });
      if (progress<=.76 && !overview.hidden) focusOn(null,true);
      if (!exhibit.classList.contains('ready')) sky.style.opacity = 1-smooth(.25,.68,progress);
    }
    const animate = !exhibit.inert && draw?.(now,dt);
    if (animate || progress!==target) requestDraw();
  }

  let skyUrl;
  async function loadAssets() {
    const local=location.protocol==='file:';
    const get=async (path,format)=>{
      const result=await fetch(path);
      if(!result.ok) throw new Error(path+' '+result.status);
      return result[format]();
    };
    // The fallback background and WebGL texture share a single download.
    const backdrop = local
      ? loadScript('assets/ink-file.js').then(()=>window.inkSource)
      : get('assets/ink.webp','blob');
    const [,model,picture]=await Promise.all([
      loadScript('assets/three-katana.min.js'),
      local ? loadScript('assets/katana-file.js').then(()=>window.katanaBytes) : get('assets/katana.glb','arrayBuffer'),
      backdrop.then(source=>{
        skyUrl=local ? source : URL.createObjectURL(source);
        sky.style.backgroundImage='url("'+skyUrl+'")';
        return source;
      })
    ]);
    delete window.inkSource;
    delete window.katanaBytes;
    const assets={model,picture,points:parts.map(({x,z,lane})=>({x,z,lane}))};
    if (canvas.transferControlToOffscreen && window.Worker && window.createImageBitmap) {
      // Blob workers also work with the standalone file:// edition.
      let worker, url, surface;
      try {
        const source=[katanaEngine,makeLandscape,lightBlade,createSwordRenderer,swordWorker]
          .map(fn=>fn.toString()).join('\n')+'\nswordWorker();';
        url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
        worker=new Worker(url);
        surface=canvas.transferControlToOffscreen();
        await new Promise((resolve,reject)=>{
          worker.onerror=event=>reject(Error(event.message));
          worker.onmessage=({data})=>data.ready ? resolve() : reject(Error(data.error));
          worker.postMessage({...assets,canvas:surface},[surface]);
        });
        return worker;
      } catch(error) {
        worker?.terminate();
        if (surface) {
          const fresh=canvas.cloneNode(false);
          canvas.replaceWith(fresh);
          canvas=fresh;
        }
        console.warn('Using main-thread WebGL:',error);
      } finally {
        if (url) URL.revokeObjectURL(url);
      }
    }
    return createSwordRenderer({...assets,canvas});
  }

  function build(backend) {
    // At most one frame in transit. Replace queued camera poses when
    // scrolling outruns the GPU instead of replaying obsolete input.
    let pending=null,queued=null;
    const threaded=typeof backend!=='function';
    function present(view,pins) {
      if(pins) labels(view.zoom,view.diagramScale,view.spread,pins);
      if (!exhibit.classList.contains('ready')) {
        exhibit.classList.add('ready');
        sky.hidden=true;
        sky.style.backgroundImage='';
        if (skyUrl?.startsWith('blob:')) URL.revokeObjectURL(skyUrl);
        skyUrl=null;
      }
    }
    function submit(view) {
      if(!threaded) return present(view,backend(view));
      if(pending) { queued=view;return; }
      pending=view;
      backend.postMessage(view);
    }
    if(threaded) {
      backend.onmessage=({data})=>{
        if(data.error) { backend.terminate();unavailable(data.error);return; }
        present(pending,data.pins);
        pending=null;
        if(queued) { const next=queued;queued=null;submit(next); }
      };
      backend.onerror=unavailable;
    }
    let ratio,portrait,ceiling,slow=0,fast=0;
    let width, height, from, to, screenY, labelY, angle, scale, detailScale, zoomSpace, stagger;
    const startBox = track.querySelector('.steel-art');
    const endBox = track.querySelector('.detail-art');
    function resize() {
      width = exhibit.clientWidth;
      height = exhibit.clientHeight;
      if (!width || !height) return;
      const rect = exhibit.getBoundingClientRect();
      from = startBox.getBoundingClientRect();
      to = endBox.getBoundingClientRect();
      const bounds = row.getBoundingClientRect();
      labelY = bounds.top - rect.top;
      screenY = to.top-rect.top + to.height/2;
      stagger = innerWidth<350 && innerHeight>480 ? 23 : 0;
      plate.style.setProperty('--axis',screenY+'px');
      zoomSpace = to.height + .85*parseFloat(getComputedStyle(endBox.parentElement).marginTop);
      canvas.style.setProperty('--top',to.bottom-rect.top-zoomSpace+'px');
      canvas.style.setProperty('--bottom',labelY+'px');
      angle = clamp(Math.atan2(from.height,from.width)-.07, .40,.73);
      scale = Math.min(.807*from.width/Math.cos(angle), .77*from.height/Math.sin(angle));
      detailScale = Math.min(to.width/1.055,to.height/.125);
      from = { x:from.left-rect.left+from.width/2, y:from.top-rect.top+from.height/2 };
      to = { x:width/2, y:screenY, width:to.width, height:to.height };
      ceiling=Math.min(2,Math.max(1,devicePixelRatio),Math.sqrt(2350000/(width*height)),2300/Math.max(width,height));
      ratio=ceiling;
      slow=fast=0;
      portrait=matchMedia('(max-width:700px) and (max-aspect-ratio:1/1)').matches;
      requestDraw();
    }

    const origin = { zoom:0, x:0, z:0, yaw:0, roll:0, scale:0, thickness:0, lane:0 };
    let focus = null, flight = null, pose = {...origin};
    let time = 0, drag = null, focusLimit = 1;
    const spins = [{yaw:0,roll:0}, {yaw:0,roll:0}, {yaw:0,roll:0}];
    const mouse = { x:0,y:0 };
    let lightX=0,lightY=0;
    const mode = () => focus ? 2 : progress>.54 ? 1 : 0;
    focusOn = (part,instant=false) => {
      if (focus===part) part=null;
      // Complete a partially revealed diagram on selection so the four
      // controls and the caption remain available throughout a close-up.
      if (part && progress<.95 && !reduced.matches) {
        window.scrollTo({top:track.offsetTop+run*.86,behavior:'smooth'});
      }
      if (part) focusLimit = Math.min(progress,.96);
      // Start a new camera move from the angle left by the last drag.
      pose.roll += spins[2].roll;
      pose.yaw += spins[2].yaw;
      focus = part;
      spins[2] = {yaw:0,roll:0};
      const next = part ? {...part,zoom:1} : origin;
      if (instant || reduced.matches) {
        for (const k of Object.keys(origin)) pose[k]=next[k];
        flight=null;
      } else {
        flight = {start:performance.now(),from:{...pose},to:next};
      }
      anatomy.classList.toggle('closeup',!!part);
      if (part) {
        lettering.textContent=part.name;
        legend.textContent=part.kanji;
        if (!reduced.matches) lettering.parentNode.animate(
          [{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'none'}],
          {duration:520,easing:'ease-out'});
      }
      overview.hidden = !part;
      requestDraw();
    };
    overview.onclick = () => {
      const current = focus;
      focusOn(null);
      current?.button.focus({preventScroll:true});
    };
    document.addEventListener('keydown', e=>{
      if (e.key==='Escape' && focus && !document.querySelector('dialog[open]')) overview.click();
    });

    function labels(zoom, diagramScale, spread, positions) {
      const pins = 1-smooth(0,.35,zoom);
      row.style.setProperty('--pins',pins);
      const spacing = Math.min(to.width/4, 154);
      parts.forEach(({button},i)=>{
        // Keep the labels in the overview frame while the camera zooms in.
        const x=width/2+positions[i][0]*diagramScale;
        const y=screenY-positions[i][1]*diagramScale;
        parts[i].pin={x,y};
        if(i===2) {
          ring.style.left=Math.round(x)+'px';
          ring.style.top=Math.round(y)+'px';
          ring.style.opacity=spread*pins;
          ring.style.width=(diagramScale*.175)+'px';
        }
        const stem = labelY - y + (i===2 ? stagger*pins : 0);
        const selectedX = width/2 + (i-1.5)*spacing;
        const spot = mix(x,selectedX,smooth(.01,.56,zoom));
        button.style.setProperty('--spot', Math.round(spot-(width-to.width)/2)+'px');
        button.style.setProperty('--stem',Math.round(Math.max(0,stem))+'px');
      });
    }
    draw = (now,dt) => {
      // Ignore a single hitch. Only resize the buffer after sustained load.
      if (dt>0 && !reduced.matches) {
        slow=dt>.026 ? slow+1 : Math.max(0,slow-1);
        fast=dt<.018 ? fast+1 : 0;
        if (slow>=14 && ratio>ceiling*.7) {
          ratio=Math.max(ceiling*.7,ratio*.84);
          slow=0;
        } else if (fast>=240 && ratio<ceiling) {
          ratio=Math.min(ceiling,ratio/.84);
          fast=0;
        }
      }
      if (flight) {
        const f = reduced.matches ? 1 : smooth(0,1,(now-flight.start)/740);
        for (const k of Object.keys(origin)) pose[k]=mix(flight.from[k],flight.to[k],f);
        if (f===1) flight=null;
      }
      const moving=!reduced.matches && !drag;
      if (moving) time+=dt;
      const t = smooth(.035,.68,progress);
      const hold = smooth(.76,focusLimit,progress);
      const zoom = pose.zoom*hold;
      const spread = smooth(.62,.94,progress);
      const gap=.118*spread+.225*zoom;
      const guardSpin=spread*(.83+.18*zoom*Math.sin(time*.66));
      const diagramScale=detailScale/(1+.286*spread);
      const macro=String(smooth(.04,.82,zoom));
      if (exhibit.style.getPropertyValue('--macro')!==macro) exhibit.style.setProperty('--macro',macro);
      canvas.classList.toggle('framed', zoom>0);
      const yaw = mix(spins[0].yaw+.19*Math.cos(time*.57),spins[1].yaw+.04*Math.sin(time*.57),t);
      const roll = mix(spins[0].roll+.18+.34*Math.sin(time*.84),spins[1].roll+.2+.18*Math.sin(time*.83),t);
      // Frame a real point on the mesh. Zoom out slightly during the pan
      // between distant details, keeping the focus attached during rotation.
      const closeScale = zoom ? Math.min(width*pose.scale/pose.zoom, zoomSpace*pose.zoom/pose.thickness) : 0;
      let pixels = mix(mix(scale,diagramScale,t),closeScale,zoom);
      // Interpolate on screen so the selected end of the blade stays in
      // view throughout the move, including a partial scroll back.
      const focusScale=closeScale/pixels;
      if (flight && flight.from.zoom>.99 && flight.to.zoom===1) {
        const pan = Math.abs(flight.from.x-flight.to.x);
        pixels /= 1 + pan*1.25*hold*Math.sin(Math.PI*clamp((now-flight.start)/740));
      }
      const centreX = mix(from.x,to.x,t);
      const centreY = mix(from.y,to.y,smooth(.08,.69,progress)) - zoom*(zoomSpace-to.height)*.48;


      lightX = mix(lightX,mouse.x,1-Math.exp(-6*dt));
      lightY = mix(lightY,mouse.y,1-Math.exp(-6*dt));
      submit({width,height,ratio,portrait,progress,zoom,gap,guardSpin,
        roll:mix(roll,pose.roll+spins[2].roll+.055*Math.sin(time*.8),zoom),
        yaw:mix(yaw,pose.yaw+spins[2].yaw,zoom), tiltAngle:angle*(1-t),
        pointX:(pose.x+pose.lane*gap)*hold,pointZ:pose.z*hold,
        pixels,focusScale,centreX,centreY,lightX,lightY,
        glint:mix(-.56,.36,smooth(.33,.79,progress)),diagramScale,spread});
      return moving || !!flight;
    };

    const watchLayout = new ResizeObserver(resize);
    for (const box of [exhibit,endBox,track.querySelector('.notes')]) watchLayout.observe(box);
    window.addEventListener('resize',resize);
    document.fonts.ready.then(resize);
    // Give thin geometry a finger-sized hit area without hiding it under
    // a large dot. The two pins on the same blade define its projected scale.
    function hitPart(e) {
      if (anatomy.inert || focus || flight || !parts[0].pin) return;
      const rect=canvas.getBoundingClientRect();
      const x=e.clientX-rect.left, y=e.clientY-rect.top;
      const scaleX=(parts[1].pin.x-parts[0].pin.x)/(parts[1].x-parts[0].x);
      const guard=parts[2].pin;
      if (Math.hypot(x-guard.x,y-guard.y)<Math.max(14,.056*scaleX)) return parts[2];
      const bladeX=parts[0].x+(x-parts[0].pin.x)/scaleX;
      const i=bladeX<-.29 ? 0 : bladeX<.164 ? 1 : 3;
      const part=parts[i];
      const dx=(x-part.pin.x)/scaleX;
      if (Math.abs(y-part.pin.y)>Math.max(16,scaleX*.034)) return;
      if (i===3 ? Math.abs(dx)<.128 : bladeX>-.418) return part;
    }
    canvas.addEventListener('pointerdown', e=>{
      if (!e.isPrimary || e.button!==0) return;
      const index = mode();
      canvas.setPointerCapture(e.pointerId);
      drag={x:e.clientX,y:e.clientY,id:e.pointerId,index,...spins[index]};
    });
    canvas.addEventListener('pointerup',e=>{
      if (e.pointerId!==drag?.id || drag.index!==1 || Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>6) return;
      const part=hitPart(e);
      if(part) part.button.click();
      canvas.style.cursor='';
    });
    canvas.addEventListener('pointermove', e=>{
      if (e.pointerType==='mouse') canvas.style.cursor=!drag && hitPart(e) ? 'zoom-in' : '';
      if (!reduced.matches && e.pointerType==='mouse') {
        mouse.x=2*e.clientX/width-1;
        mouse.y=1-2*e.clientY/height;
      }
      if (e.pointerId!==drag?.id) return;
      const dx=(e.clientX-drag.x)/width;
      const dy=(e.clientY-drag.y)/height;
      const spin=spins[drag.index];
      if (drag.index===0) {
        spin.yaw=drag.yaw+dx*6;
        spin.roll=drag.roll+dy*6+dx*2;
      } else {
        spin.yaw=clamp(drag.yaw+dx*1.8,-.49,.49);
        spin.roll=drag.roll+dy*6+dx*7;
      }
      requestDraw();
    });
    canvas.addEventListener('pointerleave',()=>{mouse.x=mouse.y=0;});
    canvas.addEventListener('lostpointercapture',e=>{
      if (drag?.id===e.pointerId) {drag=null;requestDraw();}
    });
    canvas.addEventListener('keydown', e=>{
      const index=mode(), spin=spins[index];
      switch (e.key) {
        case 'ArrowLeft': spin.yaw-=.18;break;
        case 'ArrowRight': spin.yaw+=.18;break;
        case 'ArrowUp': spin.roll-=.18;break;
        case 'ArrowDown': spin.roll+=.18;break;
        case ' ': case 'Home':
          spin.yaw=spin.roll=time=0;
          if (focus) focusOn(null);
          break;
        default: return;
      }
      if(index) spin.yaw=clamp(spin.yaw,-.49,.49);
      e.preventDefault();
      e.stopPropagation();
      requestDraw();
    });
    resize();
    if (!active) draw(performance.now(),0);
  }
  function measure() {
    // The final stretch of the sticky area belongs to the ink transition.
    run=Math.max(1,track.offsetHeight-exhibit.offsetHeight-document.querySelector('#about').offsetTop);
    scroll();
  }
  new ResizeObserver(measure).observe(track);
  window.addEventListener('scroll',scroll,{passive:true});
  exhibit.addEventListener('uncovered',requestDraw);
  catalog.addEventListener('close',requestDraw);
  reduced.addEventListener('change',measure);
  document.addEventListener('visibilitychange',requestDraw);
  new IntersectionObserver(([entry])=>{
    active=entry.intersectionRatio>0;
    if (active) exhibit.classList.add('nearby');
    scroll();
  },{threshold:[0,.001]}).observe(exhibit);
  function unavailable(error) {
    console.error(error);
    draw=null;
    status.textContent='Для отображения катаны требуется поддержка WebGL 2.';
    status.hidden=false;
    exhibit.classList.add('unavailable');
  }
  // A fast scroll can start the viewer before load. Otherwise let the hero
  // finish first, even on a connection that takes seconds to deliver it.
  let started=false;
  function startViewer() {
    if (started) return;
    started=true;
    preload.disconnect();
    loadAssets().then(build).catch(unavailable);
  }
  const preload = new IntersectionObserver(([entry])=>{
    if (entry.isIntersecting) startViewer();
  },{rootMargin:'0px 0px -1px 0px'});
  window.addEventListener('load',()=>{
    if (!navigator.connection?.saveData) setTimeout(startViewer,150);
  },{once:true});
  const seal = new IntersectionObserver(([entry])=>{
    if (entry.intersectionRatio < .55) return;
    title.classList.add('stamped');
    seal.disconnect();
  },{threshold:.55});
  seal.observe(title);
  preload.observe(track);
  measure();
})();
