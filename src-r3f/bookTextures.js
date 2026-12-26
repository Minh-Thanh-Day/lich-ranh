import * as THREE from "three";

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawStar(ctx, cx, cy, r, fill) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.42;
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const px = cx + Math.cos(a) * rad;
    const py = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

function drawHeart(ctx, cx, cy, size, fill) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.34);
  ctx.bezierCurveTo(-size * 0.55, -size * 0.12, -size * 0.52, -size * 0.62, 0, -size * 0.24);
  ctx.bezierCurveTo(size * 0.52, -size * 0.62, size * 0.55, -size * 0.12, 0, size * 0.34);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

export function makeCanvasTexture(w, h, painter) {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  painter(ctx, w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return { tex, canvas: cv, ctx };
}

export function createPaperEdgeTexture() {
  const { tex } = makeCanvasTexture(128, 256, (ctx, w, h) => {
    ctx.fillStyle = "#f5f0e6";
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? "rgba(176, 162, 140, 0.34)" : "rgba(255, 255, 255, 0.72)";
      ctx.fillRect(0, y, w, 1.4);
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  return tex;
}

export function createContactShadowTexture() {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, w * 0.49);
    g.addColorStop(0, "rgba(38, 24, 92, 0.34)");
    g.addColorStop(0.55, "rgba(48, 32, 108, 0.15)");
    g.addColorStop(1, "rgba(48, 32, 108, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }).tex;
}

export function createCalendarCoverTexture() {
  return makeCanvasTexture(1000,1240,(c,w,h)=>{
    const ink="#493776", cream="#fff9e9", gold="#ffda85";
    function box(x,y,a,b,r,color,stroke,line=5){
      roundRectPath(c,x,y,a,b,r);
      c.fillStyle=color; c.fill();
      if(stroke){ c.lineWidth=line; c.strokeStyle=stroke; c.stroke(); }
    }
    function oval(x,y,a,b,color){
      c.beginPath(); c.ellipse(x,y,a,b,0,0,Math.PI*2); c.fillStyle=color; c.fill();
    }
    const sky=c.createLinearGradient(0,0,620,h);
    sky.addColorStop(0,"#c5a7ff"); sky.addColorStop(.55,"#9b7be8"); sky.addColorStop(1,"#7855c5");
    box(0,0,w,h,47,sky);
    c.clip();
    const seam=c.createLinearGradient(0,0,116,0);
    ["#6948b5","#9673d6","#b59af3","#805ac3","#b698f100"].forEach((v,i)=>seam.addColorStop(i/4,v));
    c.fillStyle=seam;c.fillRect(0,0,116,h);
    box(108,42,850,1156,48,"transparent","#ffedc9",5);
    c.setLineDash([10,12]);box(124,58,818,1124,38,"transparent","#fff9e6bb",3);c.setLineDash([]);
    for(let i=0;i<115;i++) oval(145+(i*227)%770,85+(i*73)%1060,2+i%3,2+i%3,"#ffffff66");
    c.textAlign="center"; c.lineJoin="round";
    c.font='900 112px "Baloo 2", "Arial Rounded MT Bold", sans-serif';
    c.lineWidth=14; c.strokeStyle="#6541a9";c.strokeText("Lịch rảnh",531,269);
    c.fillStyle=cream;c.fillText("Lịch rảnh",531,262);
    c.font='bold 38px sans-serif'; c.fillStyle=cream;c.fillText("✦   C Ả   N H Ó M   ✦",531,341);
    // A little ghost with a tilted pink calendar.
    oval(533,965,274,47,"#55309155");
    c.save(); c.translate(526,703); c.rotate(-.085);
    c.beginPath(); c.moveTo(-205,25);
    c.bezierCurveTo(-236,-395,237,-381,207,14);
    c.bezierCurveTo(205,135,331,164,241,216);
    c.bezierCurveTo(161,268,167,174,92,230);
    c.bezierCurveTo(-3,293,-42,210,-115,235);
    c.bezierCurveTo(-320,294,-194,119,-205,25);
    c.closePath();c.lineWidth=36;c.strokeStyle=cream;c.stroke();c.lineWidth=12;c.strokeStyle=ink;c.stroke();
    const milk=c.createLinearGradient(0,-200,0,260);milk.addColorStop(0,"#fffefd");milk.addColorStop(1,"#decfff");
    c.fillStyle=milk;c.fill();
    for(const sign of [-1,1]){
      oval(sign*125,-37,38,20,"#ffb6cb");
      oval(sign*84,-75,18,27,ink);oval(sign*84-5,-84,6,8,"white");
    }
    c.beginPath();c.moveTo(-27,-55);c.quadraticCurveTo(-18,-24,0,-48);c.quadraticCurveTo(20,-23,28,-56);c.strokeStyle=ink;c.lineWidth=9;c.lineCap="round";c.stroke();
    c.rotate(.19);box(-132,8,264,195,27,cream,ink,10);box(-126,13,252,57,19,"#ff96b9");
    for(const x of [-78,78])box(x-10,-12,20,52,10,gold,ink,6);
    drawHeart(c,0,137,127,"#fa79a1");
    for(const x of [-150,150]){oval(x,101,47,44,ink);oval(x,100,38,36,"#fff9fe");}
    c.restore();
    for(const [x,y,r] of [[251,453,48],[806,581,48],[225,797,35],[806,928,41],[675,412,21],[283,1034,21]])drawStar(c,x,y,r,gold);
    drawHeart(c,833,427,99,"#ffc2da");drawHeart(c,227,632,83,"#ffc2da");
    box(389,1050,292,82,41,cream);
    c.fillStyle=ink;c.font="bold 46px sans-serif";c.fillText("✦  "+new Date().getFullYear()+"  ✦",535,1107);
  }).tex;
}

export function createSimpleBackTexture(c1, c2) {
  return makeCanvasTexture(512, 640, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, c1);
    bg.addColorStop(1, c2);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(255, 248, 232, 0.42)";
    ctx.lineWidth = 2.5;
    roundRectPath(ctx, 36, 36, w - 72, h - 72, 24);
    ctx.stroke();
  }).tex;
}

export function createFlyleafPaperTexture(tint = "#fcfbff", accent = "#7a5cf0", title = "Sổ lịch nhóm") {
  return makeCanvasTexture(512, 640, (ctx, w, h) => {
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, w, h);

    const g = ctx.createLinearGradient(0, 0, 42, 0);
    g.addColorStop(0, "rgba(70, 52, 132, 0.12)");
    g.addColorStop(1, "rgba(70, 52, 132, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 42, h);

    ctx.strokeStyle = "rgba(155, 136, 232, 0.24)";
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, 28, 28, w - 56, h - 56, 18);
    ctx.stroke();

    ctx.fillStyle = "rgba(140, 122, 220, 0.14)";
    for (let y = 58; y < h - 48; y += 26) {
      for (let x = 52; x < w - 44; x += 26) {
        ctx.fillRect(x, y, 2, 2);
      }
    }

    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.22;
    ctx.font = "800 24px 'Baloo 2', 'Be Vietnam Pro', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(title, w * 0.52, h * 0.5);
    ctx.globalAlpha = 1;
  }).tex;
}

export function paintAlbumCoverCanvas(c,w,h,label,[ghost,left,right]=[]) {
  c.save();
  c.scale(w/384,h/468);
  const bg=c.createLinearGradient(70,0,290,468);
  bg.addColorStop(0,"#9480ff");
  bg.addColorStop(.5,"#7053ff");
  bg.addColorStop(1,"#5133d4");
  c.fillStyle=bg;
  c.fillRect(0,0,384,468);
  c.strokeStyle="#ffffff0e";
  c.lineWidth=1.6;
  c.beginPath();
  for(let x=-468;x<384;x+=11){c.moveTo(x,0);c.lineTo(x+468,468);}
  c.stroke();
  const spine=c.createLinearGradient(0,0,28,0);
  ["#412994","#b5a6ff","#5535ba","#5639ca00"].forEach((v,i)=>spine.addColorStop(i/3,v));
  c.fillStyle=spine;
  c.fillRect(0,0,28,468);
  function box(x,y,width,height,r,color,outline){
    roundRectPath(c,x,y,width,height,r);
    c.fillStyle=color;c.fill();
    if(outline){c.lineWidth=1;c.strokeStyle=outline;c.stroke();}
  }
  c.textAlign="center";
  function text(str,y,font,color,max=310){
    c.font=font;c.fillStyle=color;c.fillText(str,199,y,max);
  }
  box(32,16,335,435,14,"#ffffff05","#ffffff80");
  box(124,39,150,29,16,"#ffffff30","#ffffff80");
  text("ALBUM NHÓM",59,'800 15px "Be Vietnam Pro"',"white");
  drawStar(c,339,40,10,"#fff68a");
  drawStar(c,56,420,8,"#fff68a");
  for(const [dir,img] of [[-1,left],[1,right]]){
    c.save();
    c.translate(199+dir*50,129);c.rotate(dir*.2);
    box(-38,-38,76,76,7,"white");
    box(-33,-33,66,57,4,"#dcd1ff");
    c.clip();
    if(img){
      const scale=Math.max(66/img.width,57/img.height);
      c.drawImage(img,-img.width*scale/2,-4.5-img.height*scale/2,img.width*scale,img.height*scale);
    }else drawStar(c,dir*20,-16,9,"white");
    c.restore();
  }
  box(136,98,126,104,24,"#fffaff","white");
  if(ghost)c.drawImage(ghost,146,111,106,77);
  else drawHeart(c,199,150,65,"#f595ba");
  const title='800 35px "Baloo 2"';
  text("Lằng nhằng",251,title,"white");
  text("không lăng",288,title,"#fffcac");
  text("nhăng",325,title,"#fffcac");
  box(69,332,260,5,3,"#ffe26b");
  text("Nơi lưu giữ những",360,'700 16px "Be Vietnam Pro"',"white");
  text("chuyến đi & kỷ niệm",382,'700 16px "Be Vietnam Pro"',"white");
  c.font='800 14px "Be Vietnam Pro"';
  const width=Math.min(282,c.measureText(label).width+30);
  box(199-width/2,399,width,30,15,"#32159277");
  text(label,419,c.font,"white",width-20);
  c.restore();
}
