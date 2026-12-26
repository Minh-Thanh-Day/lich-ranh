import React, { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";

/**
 * Tờ giấy 3D có lưới đỉnh uốn cong vật lý theo tiến độ lật turnGetter() trong [0, 1].
 * Tuân thủ react-three-fiber: biến đổi trực tiếp BufferAttribute trong useFrame,
 * tuyệt đối không gọi setState trong vòng lặp render.
 */
export function CurvedSheetMesh({
  pageW,
  pageH,
  blockThick = 0.16,
  sheetIndex = 0,
  totalSheets = 2,
  frontTex,
  backTex,
  turnGetter,
  visibleGetter
}) {
  const segX = 32;
  const segY = 6;
  const groupRef = useRef(null);
  const lastTurnRef = useRef(-1);

  const { geoFront, geoBack } = useMemo(() => {
    const gf = new THREE.PlaneGeometry(pageW, pageH, segX, segY);
    const gb = new THREE.PlaneGeometry(pageW, pageH, segX, segY);
    const uvB = gb.attributes.uv;
    for (let i = 0; i < uvB.count; i++) {
      uvB.setX(i, 1 - uvB.getX(i));
    }
    uvB.needsUpdate = true;
    return { geoFront: gf, geoBack: gb };
  }, [pageW, pageH]);

  useFrame(() => {
    const grp = groupRef.current;
    if (!grp) return;
    const isVis = visibleGetter ? visibleGetter() : true;
    grp.visible = isVis;
    if (!isVis) return;

    const rawT = turnGetter ? turnGetter() : 0;
    const t = Math.max(0, Math.min(1, rawT));
    if (Math.abs(t - lastTurnRef.current) < 0.0008) return;
    lastTurnRef.current = t;

    const lift = Math.sin(t * Math.PI);
    const zRestRight = blockThick * 0.5 + 0.005 + (totalSheets - 1 - sheetIndex) * 0.003;
    const zRestLeft = blockThick * 0.5 + 0.005 + sheetIndex * 0.0035;
    const zBase = zRestRight * (1 - t) + zRestLeft * t;

    const posF = geoFront.attributes.position;
    const posB = geoBack.attributes.position;

    // Integrate successive tangents from the spine. Let the lower corner
    // lead slightly, and limit depth so the page stays clear of the HUD.
    const step=pageW/segX;
    for(let row=0;row<=segY;row++){
      let wx=.022*Math.cos(t*Math.PI), wz=zBase;
      for(let col=0;col<=segX;col++){
        const u=(col-.5)/segX;
        if(col){
          const bend=lift*(.52*Math.cos(Math.PI*u)+.2*(row/segY-.5)*u);
          const theta=t*Math.PI+bend;
          wx+=step*Math.cos(theta);
          wz+=step*Math.sin(theta)*.19;
        }
        const i=row*(segX+1)+col;
        posF.setX(i, wx);
        posF.setZ(i, wz + 0.0012);
        posB.setX(i, wx);
        posB.setZ(i, wz - 0.0012);
      }
    }

    posF.needsUpdate = true;
    posB.needsUpdate = true;
    geoFront.computeVertexNormals();
    geoBack.attributes.normal.copyArray(geoFront.attributes.normal.array);
    geoBack.attributes.normal.needsUpdate = true;
  });

  return (
    <group ref={groupRef}>
      <mesh geometry={geoFront} castShadow receiveShadow>
        <meshStandardMaterial
          map={frontTex}
          roughness={0.8}
          metalness={0}
          side={THREE.FrontSide}
        />
      </mesh>
      <mesh geometry={geoBack} receiveShadow>
        <meshStandardMaterial
          map={backTex}
          roughness={0.8}
          metalness={0}
          side={THREE.BackSide}
        />
      </mesh>
    </group>
  );
}
