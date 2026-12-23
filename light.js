// The landscape shares the sword's WebGL context. Only the sky changes
// during sunset, leaving the foreground pine silhouette and ridges in place.
function makeLandscape(T, texture) {
  const uniforms = {
    ink: { value: texture },
    progress: { value: 0 },
    screen: { value: new T.Vector2() },
    portrait: { value: false }
  };
  const material = new T.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false,
    vertexShader: `
      varying vec2 coord;
      void main() {
        coord = vec2(uv.x, 1.0 - uv.y);
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D ink;
      uniform float progress;
      uniform vec2 screen;
      uniform bool portrait;
      varying vec2 coord;
      float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx)*.1031);
        q += dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = smoothstep(vec2(0.), vec2(1.),fract(p));
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
      }
      void main() {
        float aspect = 1672.0/941.0;
        float height = portrait ? min(screen.x*1.05,screen.y*.62) : max(screen.y,screen.x/aspect);
        vec2 scale = screen / vec2(height*aspect,height);
        vec2 anchor = portrait ? vec2(.89,1.) : vec2(.5,.5);
        vec2 uv = (coord-anchor)*scale+anchor;
        vec3 color = texture2D(ink,vec2(uv.x,1.-uv.y)).rgb;
        float grain = hash(floor(coord*screen))-.5;
        if (progress>.001) {
          float dusk = smoothstep(.015,.58,progress);
          vec2 offset = (uv - vec2(.709,.393))*vec2(aspect,1.);
          float edge = .365 + .006*grain;
          float disc = 1.-smoothstep(edge-.005, edge+.005, length(offset-vec2(0.,dusk*.655)));
          // Isolate vermilion pigment rather than displacing the branches.
          float pigment = max(0., color.r-color.g*1.15);
          float forest = smoothstep(.03,.16,color.r);
          float mist = smoothstep(.44,.715,uv.y);
          float side = smoothstep(.66,1.,uv.x);
          vec3 sky = vec3(1.,.91,.86)*(.047 + .025*grain + .19*side + .22*mist);
          float area = 1.-smoothstep(.325,.46,length(offset));
          // Rebuild the sky from the shadow channel, keeping fine branches
          // and cloud edges while fading out the original disk.
          float clouds = max(0.,color.g-.2*pigment);
          vec3 shade = mix(sky,vec3(1.09,1.,.94)*clouds,.21+.79*mist);
          vec3 night = mix(color,shade,area*forest*(1.-mist));
          night -= vec3(1.13,.23,.145)*pigment*(1.-area*forest*(1.-mist));
          vec3 red = vec3(.62,.136,.092)+vec3(.11,.055,.035)*grain;
          vec3 sunset = mix(color,red,(1.-smoothstep(.02,.31,pigment))*.75*forest*(1.-mist));
          night = mix(night,sunset,disc);
          color = mix(color,night,smoothstep(.0,.09,progress));
        }
        if (portrait) color = mix(vec3(.035,.031,.027),color,smoothstep(0.,.24,uv.y));
        color *= 1. - .21*(1.-smoothstep(0.,.54,coord.x));
        // A feathered wash of paper moves from the sky to the foreground.
        float alpha = 1.;
        if (progress>.23) {
          vec2 p = (coord*screen)/screen.y;
          float n = noise(p*4.)*.52 + noise(p*13.)*.25 + noise(p*31.)*.13 + noise(p*86.)*.1;
          float rim = coord.y*.77 + coord.x*.13 + .48*(n-.5) + .08*grain;
          float tide = mix(-.55,1.52,smoothstep(.23,.76,progress));
          alpha = smoothstep(tide-.45,tide+.42,rim);
        }
        gl_FragColor = vec4(color*alpha,alpha);
      }
    `
  });
  const backdrop = new T.Mesh(new T.PlaneGeometry(2,2),material);
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -10;
  return {
    backdrop,
    resize(w,h,portrait) {
      uniforms.screen.value.set(w,h);
      uniforms.portrait.value = portrait;
    },
    update(progress) {
      backdrop.visible = progress < .76;
      uniforms.progress.value = progress;
    }
  };
}

// Measure across the curved face once, in the model's own coordinates.
// The blade, guard and grip share one material and one shader program.
function lightBlade(mounts) {
  const blade = mounts[0].children[0];
  const material = blade.material;
  for (const mount of mounts) {
    const mesh = mount.children[0];
    const p = mesh.geometry.attributes.position;
    const depths = new Float32Array(p.count).fill(-1);
    if (mesh === blade) {
      // The centre seam contains both the edge and spine. Follow only the
      // lower contour, including the upturned tip, stopping before the collar.
      const edge = [];
      for (let i=0; i<p.count; i++) {
        const x=p.getX(i), z=p.getZ(i);
        if (Math.abs(p.getY(i))<.00008 && x<.138 &&
            (x<-.405 || z<Math.max(.002,-.016-.088*x))) edge.push([x,z]);
      }
      edge.sort((a,b)=>a[0]-b[0]);
      for (let i=0; i<p.count; i++) {
        const x=p.getX(i), z=p.getZ(i);
        let distance=Infinity;
        for (let j=1; j<edge.length; j++) {
          const [a,b]=edge[j-1], dx=edge[j][0]-a, dz=edge[j][1]-b;
          const len2=dx*dx+dz*dz;
          if (len2<1e-12) continue;
          const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/len2));
          distance=Math.min(distance,Math.hypot(x-a-t*dx,z-b-t*dz));
        }
        depths[i]=distance/.022;
      }
    }
    mesh.geometry.setAttribute('edgeDepth',new p.constructor(depths,1));
  }
  const sweep = { value: -1 };
  material.onBeforeCompile = shader => {
    shader.uniforms.sweep = sweep;
    shader.vertexShader = 'attribute float edgeDepth; varying vec3 steelPosition;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nsteelPosition = vec3(position.x,edgeDepth,position.z);');
    shader.fragmentShader = 'uniform float sweep; varying vec3 steelPosition;\n' +
      shader.fragmentShader.replace('#include <normal_fragment_maps>', `
        vec3 facet = normal;
        #include <normal_fragment_maps>
        // Use the actual bevels in close-ups instead of magnifying the low
        // resolution normal map. Leave the engraved collar and hilt alone.
        if (steelPosition.y >= 0. && steelPosition.x < .14) {
          float polish = 1.-smoothstep(.132,.14,steelPosition.x);
          normal = normalize(mix(normal,facet,.96*polish));
          roughnessFactor = mix(roughnessFactor,.265,polish);
          metalnessFactor = mix(metalnessFactor,.94,polish);
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.39,.425,.46),.92*polish);
        }
      `).replace('#include <opaque_fragment>', `
        // Keep the black wrap matte and the gilding warm under bright reflections.
        float gold = smoothstep(.055,.28,diffuseColor.r-diffuseColor.b);
        float dark = 1.-smoothstep(.015,.13,diffuseColor.r);
        outgoingLight *= mix(vec3(1.),vec3(1.12,.84,.48),gold);
        outgoingLight *= 1.-.44*dark;
        float x = steelPosition.x;
        float h = steelPosition.y;
        float pixel = max(.001, fwidth(h));
        if (h >= 0. && x < .141) {
          vec3 reflection = reflect(-normalize(vViewPosition), normal);
          float band = dot(reflection,vec3(-.57,.82,0.)) + .38 + 1.72*x + .34*(h-.4);
          float gleam = exp(-band*band*31.);
          float stripe = exp(-band*band*480.);
          vec3 silver = vec3(.78,.89,1.);
          vec3 metal = outgoingLight * vec3(.56,.61,.68);
          metal += silver * (.036 + .18*gleam + .39*stripe);
          float sunset = band - .54;
          metal += vec3(.24,.13,.074)*exp(-sunset*sunset*105.);

          // A cloudy hamon with finer ripples. Antialias the thin details
          // on the overview and reveal the polished grain at close range.
          float u = (x + .413)*138. + steelPosition.z*19.;
          float wave = .235 + .048*sin(u + .85*sin(1.63*u))
                     + .021*sin(2.81*u+.61) + .008*sin(6.7*u+sin(4.3*u));
          float line = h - wave;
          float frost = 1.-smoothstep(-.032-pixel,.032+pixel,line);
          float mist = exp(-abs(line)*19.);
          float crest = 1.-smoothstep(.002,.012+pixel,abs(line));
          float edge = 1.-smoothstep(.012,.026+1.6*pixel,h);
          float grain = sin(h*297.+.65*sin(1.3*u)) + .55*sin(528.*h+.4*u);
          metal *= 1. + .032*grain*(1.-smoothstep(.003,.019,pixel));
          metal += silver * ((.16+.23*gleam)*frost + .075*mist
                   + .38*crest/(1.+55.*pixel) + edge*(.65+.9*gleam)/(1.+22.*pixel));
          float d = x - .52*steelPosition.z - sweep;
          metal += silver * (exp(-d*d*1150.) + 2.7*exp(-d*d*20000.));
          outgoingLight = mix(metal,outgoingLight,smoothstep(.132,.14,x));
        }
        #include <opaque_fragment>
      `);
  };
  return sweep;
}

// This portion of the scene has no DOM dependencies. It runs in a worker
// on supporting browsers and uses the same camera and material on fallback.
async function createSwordRenderer({canvas,model,picture,points}) {
  const T=katanaEngine();
  function decode(text) {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text);
    const raw=atob(text), bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i);
    return bytes;
  }
  const bytes=typeof model==='string' ? decode(model).buffer : model;
  const background=typeof picture==='string' ? new Blob([decode(picture.slice(picture.indexOf(',')+1))],{type:'image/webp'}) : picture;
  const [data,bitmap]=await Promise.all([
    new T.GLTFLoader().parseAsync(bytes,''),
    createImageBitmap(background,{imageOrientation:'flipY',colorSpaceConversion:'none'})
  ]);
  const ink=new T.Texture(bitmap);
  ink.flipY=false;
  ink.needsUpdate=true;
  const parts=points.map(({lane,x,z})=>({lane,point:new T.Vector3(x,0,z)}));
  // Soft studio reflections follow the mesh normals as the sword turns.
  function studio(T) {
    const w = 512, h = 256;
    const pixels = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const v = (y / h - .5) * Math.PI;
      for (let x = 0; x < w; x++) {
        const u = (x / w - .5) * Math.PI * 2;
        const strip = (azimuth, elevation, width, height) =>
          Math.exp(-(((u - azimuth) / width) ** 2 + ((v - elevation) / height) ** 2));
        const white = .072 + 7 * strip(1.6,.38,1.2,.12)
          + 5.5 * strip(-1,-.6,1.25,.085);
        const rim = 4 * strip(2.4,-.7,.37,.31);
        const warm = 5 * strip(-1.9,.45,.32,.21);
        const i = (w*y+x)*4;
        pixels[i] = white + warm + .65*rim;
        pixels[i+1] = white + .38*warm + .81*rim;
        pixels[i+2] = white + .22*warm + rim;
        pixels[i+3] = 1;
      }
    }
    const texture = new T.DataTexture(pixels, w, h, T.RGBAFormat, T.FloatType);
    texture.mapping = T.EquirectangularReflectionMapping;
    texture.needsUpdate = true;
    return texture;
  }


  // The web GLB already contains three meshes in a shared coordinate frame.
  // Keep the pivot of the guard on its own centre when the parts separate.
  const assembly=new T.Group();
  assembly.rotation.x=-Math.PI/2;
  assembly.scale.setScalar(1/.8258016966);
  const mounts=['blade','guard','grip'].map(name=>{
    const mesh=data.scene.getObjectByName(name);
    if (!mesh?.isMesh) throw new Error('Missing katana mesh: '+name);
    const mount=new T.Group();
    if (name==='guard') {
      mount.position.x=.16561;
      mesh.position.x=-mount.position.x;
    }
    mount.add(mesh);
    assembly.add(mount);
    return mount;
  });
  for (const part of parts) part.mesh=mounts[part.lane+1].children[0];

  const renderer = new T.WebGLRenderer({canvas, alpha:true, antialias:true});
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .85;
  renderer.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1,1,1,-1,.1,10);
  camera.position.z = 3;
  scene.environment = studio(T);
  const key = new T.DirectionalLight(0xffefda,1.65);
  const edge = new T.DirectionalLight(0xb9d7ff,2.4);
  edge.position.set(-2,3,-2);
  const landscape = makeLandscape(T,ink);
  const sweep = lightBlade(mounts);
  const tilt = new T.Group(), pivot = new T.Group();
  scene.add(landscape.backdrop, tilt, key, edge, new T.HemisphereLight(0xffedd5,0xa7bada,.42));
  tilt.add(pivot);
  pivot.add(assembly);
  const projected = new T.Vector3();

  let prevWidth,prevHeight,prevRatio;
  return view=>{
    const {width,height,ratio,portrait,progress,zoom,gap,guardSpin,
           yaw,roll,tiltAngle,pointX,pointZ,pixels,focusScale,
           centreX,centreY,lightX,lightY,glint}=view;
    if (width!==prevWidth || height!==prevHeight || ratio!==prevRatio) {
      renderer.setDrawingBufferSize(width,height,ratio);
      landscape.resize(width,height,portrait);
      prevWidth=width;prevHeight=height;prevRatio=ratio;
    }
    mounts[0].position.x=-gap;
    mounts[1].rotation.z=guardSpin;
    mounts[2].position.x=gap;
    pivot.rotation.set(roll,yaw,0,'YXZ');
    tilt.rotation.z=tiltAngle;
    tilt.updateMatrixWorld(true);
    projected.set(pointX,0,pointZ).applyMatrix4(assembly.matrixWorld).multiplyScalar(focusScale);
    camera.position.x=(width/2-centreX)/pixels+projected.x;
    camera.position.y=(centreY-height/2)/pixels+projected.y;
    camera.right=width*.5/pixels;camera.left=-camera.right;
    camera.top=height*.5/pixels;camera.bottom=-camera.top;
    camera.updateProjectionMatrix();
    key.position.set(-3+lightX*3,4+lightY*2.4,3);
    sweep.value=glint;
    landscape.update(progress);
    renderer.render(scene,camera);
    if(progress<=.61) return null;
    return parts.map(({point,mesh})=>{
      projected.copy(point).applyMatrix4(mesh.matrixWorld);
      return [projected.x,projected.y];
    });
  };
}

function swordWorker() {
  let render;
  self.onmessage=async({data})=>{
    try {
      if(data.canvas) {
        render=await createSwordRenderer(data);
        self.postMessage({ready:true});
      } else {
        self.postMessage({pins:render(data)});
      }
    } catch (error) { self.postMessage({error:String(error)}); }
  };
}
