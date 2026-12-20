import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const GRADE = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
  void main(){
    vec3 c=texture2D(tDiffuse,vUv).rgb;
    float l=dot(c,vec3(.2126,.7152,.0722));
    c=mix(vec3(l),c,1.1);
    c+=vec3(-.008,.006,.016)*(1.-smoothstep(0.,.5,l));
    c+=vec3(.03,.016,-.012)*smoothstep(.3,1.2,l);
    c=(c-.18)*1.08+.18;
    c*=1.-.5*smoothstep(.3,.82,distance(vUv,vec2(.5)));
    gl_FragColor=vec4(max(c,0.),1.);
  }`
};

let shaftTexture = null;
function shaftTex() {
  if (shaftTexture) return shaftTexture;
  const c = document.createElement("canvas"); c.width = 64; c.height = 256;
  const g = c.getContext("2d");
  const h = g.createLinearGradient(0, 0, 64, 0);
  h.addColorStop(0, "rgba(255,255,255,0)"); h.addColorStop(0.5, "rgba(255,255,255,1)"); h.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = h; g.fillRect(0, 0, 64, 256);
  g.globalCompositeOperation = "destination-in";
  const v = g.createLinearGradient(0, 0, 0, 256);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(0.3, "rgba(0,0,0,1)"); v.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = v; g.fillRect(0, 0, 64, 256);
  return shaftTexture = new THREE.CanvasTexture(c);
}

export function createLook(renderer, scene, camera) {
  let composer = null, shafts = [], dust = null;
  try {
    const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new ShaderPass(GRADE));
    composer.addPass(new OutputPass());
  } catch (e) { console.warn("Post-processing unavailable, using plain rendering:", e); composer = null; }

  const fill = new THREE.DirectionalLight(0xbcd4ff, 0.45); fill.position.set(4, 3, 10); scene.add(fill);

  return {
    lighting({ sun, hemi, stage, night, dry, indoor }) {
      const dir = (night ? new THREE.Vector3(-4, 9, 3) : new THREE.Vector3(-8, 7.5, -9)).normalize();
      sun.position.copy(dir).multiplyScalar(32); sun.target.position.set(0, 0, 0);
      Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 2, far: 70 });
      sun.shadow.camera.updateProjectionMatrix();
      sun.color.set(night ? 0x9ab0ff : dry ? 0xffd2a0 : 0xffdfa8);
      sun.intensity = night ? 0.8 : 3.4;
      hemi.color.set(night ? 0x2a3a6a : 0xcfe2ff); hemi.groundColor.set(night ? 0x101a10 : 0x4a5a2c);
      hemi.intensity = night ? 0.3 : 0.75;
      fill.intensity = night ? 0.12 : 0.45;
      renderer.toneMappingExposure = night ? 1.25 : 1.0;
      scene.fog = new THREE.Fog(night ? 0x0a1228 : dry ? 0xe3d3a6 : 0xcfdcc0, 12, 80);

      shafts = []; dust = null;
      if (night || indoor) return;
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      for (let i = 0; i < 6; i++) {
        const grp = new THREE.Group();
        grp.position.set(-9 + i * 3.4, 0, -7 - (i % 3) * 3.5).addScaledVector(dir, 8);
        grp.quaternion.copy(q);
        for (const r of [0, Math.PI / 2]) {
          const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 18), new THREE.MeshBasicMaterial({ map: shaftTex(), color: 0xffe2a8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
          mesh.rotation.y = r; mesh.userData.base = 0.1 + 0.04 * (i % 3); grp.add(mesh);
        }
        stage.add(grp); shafts.push(grp);
      }
      let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
      const N = 260, pos = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) { pos[3 * i] = (rnd() - 0.5) * 16; pos[3 * i + 1] = 0.2 + rnd() * 3.5; pos[3 * i + 2] = -6 + rnd() * 10; }
      const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      dust = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xfff0c8, size: 0.03, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      stage.add(dust);
    },
    tick(t) {
      shafts.forEach((grp, i) => grp.children.forEach(m => { m.material.opacity = m.userData.base * (0.75 + 0.25 * Math.sin(t * 0.5 + i)); }));
      if (dust) dust.position.set(Math.sin(t * 0.1) * 0.5, Math.sin(t * 0.2) * 0.15, 0);
    },
    setSize(w, h) { if (composer) composer.setSize(w, h); },
    render() { if (composer) composer.render(); else renderer.render(scene, camera); }
  };
}
