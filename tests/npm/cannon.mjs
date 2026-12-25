import * as C from 'cannon-es';
const p = x => console.log(JSON.stringify(x));
const w = new C.World({ gravity: new C.Vec3(0, -9.82, 0) }), s = new C.Body({ mass: 5, shape: new C.Sphere(1), position: new C.Vec3(.1, 5, 0) }); w.addBody(s); w.addBody(new C.Body({ mass: 0, shape: new C.Plane(), quaternion: new C.Quaternion().setFromEuler(-Math.PI / 2, 0, 0) })); w.addBody(new C.Body({ mass: 1, shape: new C.Box(new C.Vec3(.5, .5, .5)), position: new C.Vec3(0, 8, 0) })); for (let i = 0; i < 150; i++) { w.step(1 / 60); if (i % 30 == 0) p(w.bodies.map(b => b.position)) }
