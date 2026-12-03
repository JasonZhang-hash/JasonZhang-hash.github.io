import * as THREE from "three";
import {OrbitControls} from "./three/OrbitControls.js";
import { DT, SingleFuruta } from "./physics.js";

const byId = id => document.getElementById(id);
const COLORS = ["#ff9769", "#67dfbc"];
const phases = {
  READY:"Ready", PASSIVE:"Free swing", BALANCE:"Upright balance", LOST:"Balance lost. Reset to try again.",
  SEED:"Starting swing", SWING:"Swing-up", BRAKE:"Braking arm", LIMIT:"Travel limit",
  WAIT:"Waiting for the rod to settle", HOME:"Returning arm to centre",
};
let running = false, simulation, state, remainder = 0, needsRender = true;
const embedded = window.frameElement?.hasAttribute("data-furuta-frame");
if (embedded) {
  document.documentElement.classList.add("embedded");
  new ResizeObserver(() => {
    window.frameElement.style.height = Math.ceil(document.body.getBoundingClientRect().height) + "px";
  }).observe(document.body);
}
const stage = byId("stage");
const scene = new THREE.Scene();
scene.background = new THREE.Color("#182123");
const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 10);
let renderer, orbit;
try {
  renderer = new THREE.WebGLRenderer({antialias:true, preserveDrawingBuffer:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  stage.append(renderer.domElement);
  orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true;
  orbit.enableZoom = !embedded;
  orbit.minDistance = .3;
  orbit.maxDistance = 2.5;
  orbit.maxPolarAngle = Math.PI * .91;
} catch {
  stage.textContent = "3D view unavailable. You can still use the two projections and live readings.";
}
function resetCamera() {
  if (!orbit) return;
  camera.position.set(.74,.81,1.07);
  orbit.target.set(0,.31,0);
  orbit.update();
  needsRender = true;
}
resetCamera();
byId("camera").onclick = resetCamera;
scene.add(new THREE.HemisphereLight("#e5f7ff", "#536365", 2.2));
const light = new THREE.DirectionalLight("#fff1e1", 2.4);
light.position.set(2,3,-1);
scene.add(light);
scene.add(new THREE.GridHelper(1.5, 20, "#4c6166", "#2c3c40"));
function mesh(geometry, color, metalness=.28) {
  const obj = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({color, metalness, roughness:.39}));
  scene.add(obj);
  return obj;
}
const base = mesh(new THREE.CylinderGeometry(.081,.092,.028,48), "#64777e");
base.position.y = .014;
const shaft = mesh(new THREE.CylinderGeometry(.019,.023,.36,24), "#81949c");
shaft.position.y = .20;
const rods = COLORS.map((color, i) => mesh(new THREE.CylinderGeometry(i ? .007 : .011,i ? .007 : .011,1,20),color));
const joints = COLORS.map(color => mesh(new THREE.SphereGeometry(.014,24,16),color));
const trail = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({color:"#afd3db",transparent:true,opacity:.55}));
scene.add(trail);
let history = [];
function points(s) {
  const [a,...angles] = s.q;
  const pivot = new THREE.Vector3(s.arm*Math.cos(a),.38,s.arm*Math.sin(a));
  const coords = [new THREE.Vector3(0,.38,0), pivot];
  angles.forEach((angle,i) => coords.push(coords.at(-1).clone().add(new THREE.Vector3(
    -Math.sin(a)*Math.sin(angle), -Math.cos(angle), Math.cos(a)*Math.sin(angle)
  ).multiplyScalar(s.lengths[i]))));
  return coords;
}
function drawScene(coords) {
  for (let i=0;i<rods.length;i++) {
    const end = coords[i+1];
    rods[i].visible = joints[i].visible = Boolean(end);
    if (!end) continue;
    const axis = end.clone().sub(coords[i]);
    rods[i].position.copy(coords[i]).lerp(end,.5);
    rods[i].scale.y = axis.length();
    rods[i].quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize());
    joints[i].position.copy(end);
  }
  trail.geometry.dispose();
  trail.geometry = new THREE.BufferGeometry().setFromPoints(history);
}
function diagram(id, coords, side) {
  const canvas = byId(id), w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(devicePixelRatio,2);
  if (canvas.width !== Math.round(w*dpr) || canvas.height !== Math.round(h*dpr)) {
    canvas.width = Math.round(w*dpr); canvas.height = Math.round(h*dpr);
  }
  const g = canvas.getContext("2d");
  g.setTransform(dpr,0,0,dpr,w/2,h/2);
  g.clearRect(-w/2,-h/2,w,h);
  const scale = Math.min(w,h)*.43 / (side ? .33 : Math.hypot(.16,.32));
  const line = (x,y,X,Y,color,width=1) => {
    g.strokeStyle=color;g.lineWidth=width;g.lineCap="round";
    g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.stroke();
  };
  g.setLineDash([3,5]);
  line(-w/2+9,0,w/2-9,0,"#53666b");
  line(0,-h/2+9,0,h/2-9,"#53666b");
  g.setLineDash([]);
  if (!side) {
    g.strokeStyle="#45575b";
    g.beginPath();g.arc(0,0,state.arm*scale,0,Math.PI*2);g.stroke();
  }
  const a = state.q[0];
  const project = p => side ? [scale*(-p.x*Math.sin(a)+p.z*Math.cos(a)),scale*(.38-p.y)] : [p.x*scale,-p.z*scale];
  const draw = coords.slice(side ? 1 : 0).map(project);
  draw.slice(1).forEach(([x,y],i) => line(...draw[i],x,y,COLORS[i+(side ? 1 : 0)],5));
  draw.forEach(([x,y],i) => {
    g.fillStyle=i ? "#e2edf0" : "#86999d";
    g.beginPath();g.arc(x,y,i ? 3.5 : 5,0,2*Math.PI);g.fill();
  });
  g.fillStyle="#a4b5b9";g.font="11px monospace";
  g.fillText(side ? "180°" : "+Y",6,-h/2+14);
  g.fillText(side ? "0°" : "+X",side ? 6 : w/2-24,side ? h/2-7 : -6);
}
const deg = angle => angle*180/Math.PI;
const wrapped = angle => ((deg(angle)%360)+360)%360;
function display(record) {
  state = simulation.snapshot();
  const coords = points(state);
  if (record) {
    history.push(coords.at(-1));
    if (history.length > 72) history.shift();
  }
  drawScene(coords);
  diagram("plan",coords,false);
  diagram("side",coords,true);
  needsRender = true;
  const status = phases[state.phase] ?? state.phase;
  if (byId("status").textContent !== status) byId("status").textContent = status;
  const values = [
    ["Simulated time", state.t.toFixed(2)+" s"],["Arm angle α",deg(state.q[0]).toFixed(1)+"°"],
    ...(state.attempt>1 ? [["Swing-up attempt",String(state.attempt)]] : []),
    ["Rod angle θ",wrapped(state.q[1]).toFixed(1)+"°"],
    ["Rod angular speed",state.v[1].toFixed(2)+" rad/s"],
    ["Motor torque",state.torque.toFixed(3)+" N·m"],
    [state.limit > state.nominal_limit + .00001 ? "Demo torque limit" : "Motor torque limit",state.limit.toFixed(3)+" N·m"],
    ["Rod energy / upright", (state.energy*1000).toFixed(1)+" / "+(state.goal*1000).toFixed(1)+" mJ"],
  ];
  byId("telemetry").innerHTML = values.map(([label,value])=>`<div class="metric"><span>${label}</span><strong>${value}</strong></div>`).join("");
}
function advance(steps) {
  for (let i = 0; i < steps; i++) simulation.step();
  display(true);
}
function setRunning(value) {
  running=value;
  remainder=0;
  byId("run").textContent=value ? "Pause" : "Start";
  byId("step").disabled=value;
}
function reset() {
  setRunning(false);
  history = [];
  simulation = new SingleFuruta(byId("mode").value);
  display(false);
}
byId("mode").onchange=reset;
byId("run").onclick=()=>setRunning(!running);
byId("step").onclick=()=>advance(10);
byId("kick").onclick=()=>{
  simulation.kick();
  display(false);
};
byId("reset").onclick=reset;
const layout = new ResizeObserver(()=>{
  if (renderer && stage.clientHeight && stage.clientWidth) {
    renderer.setSize(stage.clientWidth,stage.clientHeight,false);
    camera.aspect=stage.clientWidth/stage.clientHeight;
    camera.updateProjectionMatrix();
  }
  display(false);
});
layout.observe(stage);
layout.observe(byId("plan"));
layout.observe(byId("side"));
let last = performance.now();
function animate(now) {
  if (running) {
    remainder = Math.min(.16,remainder+Math.min(.04,(now-last)/1000)*Number(byId("speed").value));
    if (remainder >= .016) {
      const steps = Math.floor(remainder / DT);
      remainder -= steps * DT;
      advance(steps);
    }
  }
  last=now;
  const cameraMoved = orbit?.update();
  if (needsRender || cameraMoved) {
    renderer?.render(scene,camera);
    needsRender = false;
  }
  requestAnimationFrame(animate);
}
reset();
requestAnimationFrame(animate);
