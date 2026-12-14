import { portrait } from "./settings";
import React, { useEffect, useRef } from "react";
import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
export default function Scene({ bot = false, avatar = 0 }) {
  const canvas = useRef();
  useEffect(() => {
    const el = canvas.current;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    if (!bot && motion.matches) return;
    if (!el.getContext("webgl2")) {
      if (bot) {
        el.classList.add("fallback");
        Object.assign(el.style, portrait(avatar));
      }
      return;
    }
    const renderer = new T.WebGLRenderer({
      canvas: el,
      alpha: true,
      antialias: bot,
    });
    renderer.setPixelRatio(Math.min(devicePixelRatio, bot ? 2 : 1));
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(40, 1, 0.1, 100);
    camera.position.z = 6;
    const group = new T.Group();
    scene.add(group);
    const eyes = [],
      reels = [];
    if (bot) {
      const add = (geometry, color, x, y, z, parent = group) => {
        const mesh = new T.Mesh(
          geometry,
          new T.MeshStandardMaterial({
            color,
            metalness: 0.28,
            roughness: 0.36,
          }),
        );
        mesh.position.set(x, y, z);
        parent.add(mesh);
        return mesh;
      };
      const box = (w, h, d, r, ...args) =>
        add(new RoundedBoxGeometry(w, h, d, 4, r), ...args);
      const ivory = 0xffe3bf,
        black = 0x14111b;
      if (avatar) {
        const violet = avatar === 1,
          cat = avatar === 2 || avatar === 5;
        const fur = [
          0, 0x9a46ce, 0xf38226, 0x8a4429, 0x86e577, 0xdd481c, 0xfff6ff,
          0x19ad7a, 0x804226,
        ][avatar];
        const ball = (color, x, y, z, w, h, d) => {
          const m = add(new T.SphereGeometry(1, 32, 24), color, x, y, z);
          m.scale.set(w, h, d);
          return m;
        };
        const pink = 0xff3180;
        if (avatar === 3) box(2.9, 2.58, 1.7, 0.8, pink, 0, 0.07, -0.45);
        ball(fur, 0, 0.07, 0, 1.27, 1.29, 1.03);
        ball(
          [fur, fur, fur, fur, ivory, 0xe11e13, fur, fur, 0x08a799][avatar],
          0,
          -1.56,
          0,
          1.03,
          0.65,
          0.67,
        );
        box(1.62, 0.26, 1.28, 0.12, cat ? 0xffbf32 : 0x31264c, 0, -1.16, 0);
        for (const s of [-1, 1]) {
          if (avatar === 4) {
            ball(fur, s * 1.24, 0.3, 0, 0.4, 0.23, 0.2).rotation.z = s * 0.4;
            box(0.08, 0.75, 0.08, 0.035, fur, s * 0.58, 1.24, 0).rotation.z =
              -s * 0.4;
            ball(0xf4df36, s * 0.72, 1.6, 0, 0.17, 0.17, 0.17);
          } else if (avatar === 6) {
            ball(fur, s * 1.3, -0.7, 0, 0.29, 0.65, 0.36).rotation.z =
              -s * 0.85;
          } else if (avatar === 8) {
            for (let i = 0; i < 5; i++)
              ball(
                black,
                s * (0.12 + 0.23 * i),
                1.24 - i * i * 0.028,
                0.38,
                0.36,
                0.43,
                0.44,
              );
          } else if (avatar === 7) {
            add(
              new T.ConeGeometry(0.31, 0.93, 24),
              0xff9531,
              s * 0.82,
              1.12,
              0,
            ).rotation.z = -s * 0.38;
            ball(0xff8b24, s * 1.19, 0.1, 0, 0.45, 0.45, 0.18);
            ball(0x87cf79, s * 0.23, -0.35, 1, 0.42, 0.29, 0.25);
            ball(black, s * 0.23, -0.3, 1.24, 0.055, 0.065, 0.035);
          } else if (cat || violet) {
            const ear = add(
              new T.ConeGeometry(
                cat ? 0.45 : 0.28,
                cat ? 0.94 : 0.67,
                cat ? 4 : 24,
              ),
              cat ? fur : ivory,
              s * 0.96,
              1.07,
              0,
            );
            ear.rotation.z = -s * 0.43;
          } else
            ball(pink, s * 0.51, 1.01, 0.52, 0.79, 0.56, 0.49).rotation.z =
              -s * 0.22;
          const tint =
            avatar === 8
              ? black
              : avatar === 3
                ? s < 0
                  ? 0xff3246
                  : 0x10ceff
                : ivory;
          ball(tint, s * 0.51, 0.17, 0.89, 0.43, 0.44, 0.16);
          const eye = ball(black, s * 0.48, 0.17, 1.04, 0.2, 0.26, 0.07);
          eyes.push(eye);
          ball(0xffffff, s * 0.48 - 0.05, 0.26, 1.11, 0.056, 0.062, 0.03);
          if (![4, 6, 7].includes(avatar))
            add(
              new T.TorusGeometry(0.45, avatar === 5 ? 0.14 : 0.075, 12, 40),
              avatar === 8 ? 0xfab653 : avatar === 2 ? 0xb06521 : black,
              s * 0.51,
              0.17,
              0.98,
            );
          if (cat) ball(ivory, s * 0.23, -0.4, 0.95, 0.36, 0.27, 0.21);
        }
        if (avatar === 6) {
          ball(0x6a25ca, 0, 1, 0, 1.38, 0.16, 1.21);
          add(
            new T.ConeGeometry(0.92, 1.1, 32),
            0x6621b3,
            0,
            1.45,
            0,
          ).rotation.z = -0.25;
          ball(0xffbd27, 0, 1.28, 0.76, 0.17, 0.17, 0.085);
        }
        if (avatar === 4)
          add(new T.TorusGeometry(1.55, 0.042, 12, 64), 0x94eaff, 0, 0, 0);
        if (![4, 6, 7].includes(avatar))
          box(0.26, 0.09, 0.1, 0.04, black, 0, 0.19, 1.04);
        if (violet) {
          ball(black, 0, 1.22, 0, 1.03, 0.43, 0.87).rotation.z = 0.2;
          ball(black, -0.12, 1.64, 0, 0.13, 0.14, 0.13);
        }
        if (cat) ball(black, 0, -0.28, 1.15, 0.16, 0.11, 0.1);
        else
          add(
            new T.TorusGeometry(0.28, 0.055, 10, 30, Math.PI),
            black,
            0,
            -0.36,
            1,
          ).rotation.z = Math.PI;
      } else {
        box(2.35, 1.65, 1.35, 0.38, ivory, 0, -0.23, 0);
        box(2.08, 1.18, 0.43, 0.26, black, 0, -0.2, 0.54);
        box(1.5, 0.7, 0.95, 0.24, ivory, 0, -1.5, 0);
        box(1.64, 0.32, 1.05, 0.15, 0xf63709, 0, -1.15, 0);
        for (const s of [-1, 1]) {
          const eye = box(
            0.22,
            0.51,
            0.12,
            0.1,
            0xff9900,
            s * 0.43,
            -0.16,
            0.78,
          );
          eye.material.emissive.set(0xff8300);
          eyes.push(eye);
          const reel = add(
            new T.CylinderGeometry(0.59, 0.59, 0.41, 48),
            ivory,
            s * 0.61,
            1.07,
            0,
          );
          reel.rotation.x = Math.PI / 2;
          reels.push(reel);
          for (let i = 0; i < 5; i++)
            add(
              new T.CylinderGeometry(0.138, 0.138, 0.44, 24),
              black,
              Math.cos(i * 1.257) * 0.35,
              0,
              Math.sin(i * 1.257) * 0.35,
              reel,
            );
          add(
            new T.CylinderGeometry(0.11, 0.11, 0.48, 24),
            0xff6600,
            0,
            0,
            0,
            reel,
          );
          add(
            new T.CylinderGeometry(0.38, 0.38, 0.37, 24),
            black,
            s * 1.24,
            -0.21,
            0,
          ).rotation.z = Math.PI / 2;
        }
      }
      scene.add(new T.HemisphereLight(0xfffaff, 0xff9966, 2));
      const light = new T.DirectionalLight(0xffeedb, 3);
      light.position.set(-4, 5, 4);
      scene.add(light);
      const rim = new T.DirectionalLight(0xff6600, 6);
      rim.position.set(3, 1, -3);
      scene.add(rim);
    } else {
      const geometry = new T.BufferGeometry();
      const pos = Array.from({ length: 470 }, () => [
        Math.random() * 17 - 8.5,
        Math.random() * 7 - 3.5,
        Math.random() * 5 - 3,
      ]).flat();
      geometry.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      group.add(
        new T.Points(
          geometry,
          new T.PointsMaterial({
            color: 0xffcf97,
            transparent: true,
            opacity: 0.66,
            size: 0.019,
            blending: T.AdditiveBlending,
          }),
        ),
      );
    }
    const resize = new ResizeObserver(() => {
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight, false);
      renderer.render(scene, camera);
    });
    resize.observe(el);
    let x = 0,
      y = 0,
      last = 0,
      visible = true;
    const observe = new IntersectionObserver(
      ([e]) => (visible = e.isIntersecting),
    );
    observe.observe(el);
    function pointer(e) {
      x = e.clientX / innerWidth - 0.5;
      y = e.clientY / innerHeight - 0.5;
    }
    window.addEventListener("pointermove", pointer);
    renderer.setAnimationLoop((t) => {
      if (!visible || motion.matches || t - last < 32) return;
      last = t;
      if (bot) {
        group.rotation.y +=
          (x * 1.45 + Math.sin(t * 0.001) * 0.22 - group.rotation.y) * 0.09;
        group.rotation.x += (y * 0.9 - group.rotation.x) * 0.1;
        group.position.y = Math.sin(t * 0.002) * 0.1;
        eyes.forEach(
          (e) =>
            (e.scale.y = (avatar ? 0.26 : 1) * (t % 3500 < 105 ? 0.09 : 1)),
        );
        reels.forEach((e) => (e.rotation.y = t * 0.00048));
      } else {
        group.rotation.z = t * 0.000018;
        group.position.x += (x * 0.29 - group.position.x) * 0.045;
        group.position.y += (y * 0.22 - group.position.y) * 0.045;
      }
      renderer.render(scene, camera);
    });
    return () => {
      window.removeEventListener("pointermove", pointer);
      resize.disconnect();
      observe.disconnect();
      renderer.setAnimationLoop(null);
      scene.traverse((m) => {
        m.geometry?.dispose();
        m.material?.dispose();
      });
      renderer.dispose();
    };
  }, [bot, avatar]);
  return <canvas aria-hidden className={bot ? "bot" : "dust"} ref={canvas} />;
}
