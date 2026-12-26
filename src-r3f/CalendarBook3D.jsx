import React, {useEffect, useMemo, useRef, useState} from "react";
import {useFrame, useThree} from "@react-three/fiber";
import {Html, RoundedBox} from "@react-three/drei";
import {MathUtils} from "three";
import {createCalendarCoverTexture, createContactShadowTexture, createPaperEdgeTexture} from "./bookTextures.js";

function nextMonday(key, step) {
  const [y,m,d] = key.split("-").map(Number);
  const date = new Date(y,m-1,d+step*7,12);
  return [date.getFullYear(),date.getMonth()+1,date.getDate()].map(n=>String(n).padStart(2,"0")).join("-");
}

function snapshot() {
  const bridge = window.__calendarBookBridge;
  const weeks = bridge?.getMonthWeeks() || [];
  const monday = bridge?.getSelectedMonday() || weeks[0];
  return {weeks,monday,month:bridge?.getActiveMonth()};
}

function Week({day,weeks,side,mobile,layout,face}) {
  const index = weeks.indexOf(day);
  const html = day ? window.__calendarBookBridge.renderWeekPageHTML(day,Math.max(index,0),weeks.length)
    : "Đang đồng bộ…";
  const {width,height,cx,cy,gap}=layout;
  // Let the browser rasterize glyphs at their final size, outside CSS 3D.
  const zoom=Math.min(1,width/(mobile?340:640));
  const x=cx+(mobile?0:side*(width/2+gap))-width/2;
  return <div style={{position:"absolute",left:Math.round(x),top:Math.round(cy-height/2)}}>
    <div ref={face} className={"r3f-page-surface r3f-page-surface--"+(side<0?"left":"right")+(mobile?" is-mobile-page":"")}
      style={{width:width/zoom,height:height/zoom,zoom,opacity:0,pointerEvents:"none"}}
      onClick={event=>{
        const step=event.target.closest("[data-r3f-week-step]")?.dataset.r3fWeekStep;
        if(!step)return;
        if(step==="today")window.__calendarBookBridge.goTodayAndGetState();
        else window.__calendarBookBridge.syncActiveWeek(nextMonday(day,Number(step)));
      }}
      dangerouslySetInnerHTML={{__html:html}} />
  </div>;
}

function bookLayout(size,isMobile,single,w,h){
  const z=isMobile?8.2:7.6;
  const viewH=2*z*Math.tan((isMobile?38:32)*Math.PI/360);
  const viewW=viewH*size.width/size.height;
  const dock=size.width>=1024;
  const closed=Math.min(viewW*.75/(w+.25),viewH*MathUtils.clamp(1-180/size.height,.42,.76)/(h+.25));
  const heightLimit=dock ? .85 : Math.min(.74,Math.max(.4,1-200/size.height));
  const availableW=viewW*(dock ? 1-135/size.width : .94);
  const reading=Math.min(availableW/((single?1:2)*w+.22),viewH*heightLimit/(h+.19));
  // Use spare horizontal space on wide screens only when the book is open.
  const spread=single ? 1 : Math.min(1.13,availableW/((2*w+.22)*reading));
  const pixels=size.height/viewH*z/(z-.095*reading);
  return {viewH,viewW,dock,closed,reading,spread,
    width:Math.round(w*reading*spread*pixels),height:Math.round(h*reading*pixels),
    cx:size.width/2+pixels*(dock ? .14 : 0),cy:size.height/2-pixels*(dock ? .04 : .22),
    gap:.022*reading*spread*pixels};
}

// Claim only horizontal gestures. A short tap still belongs to the calendar.
// A temporary, inert copy keeps the actual calendar text on the moving leaf.
// The live page keeps pointer capture and is the only editable surface.
function clearLeaves(state) {
  state.leaves.forEach(leaf=>leaf.remove());
  state.leaves.clear();
}

function prepareLeaf(page, state, previewDay) {
  const leaf=page.cloneNode(!previewDay);
  if(previewDay) leaf.innerHTML=window.__calendarBookBridge.renderWeekPageHTML(previewDay);
  leaf.inert=true;
  leaf.setAttribute("aria-hidden","true");
  leaf.querySelectorAll("[id]").forEach(node=>node.removeAttribute("id"));
  Object.assign(leaf.style,{position:"absolute",inset:"0",pointerEvents:"none",willChange:"transform"});
  page.after(leaf);
  leaf.scrollTop=page.scrollTop;
  state.leaves.set(page,leaf);
}

function positionLeaf(el,leaf,state,isRight,single,reversing){
  const outgoing=isRight===(state.dir>0);
  const currentIsTop=outgoing===reversing;
  const top=currentIsTop ? el : leaf;
  const base=currentIsTop ? leaf : el;
  const phase=Math.min(1,(outgoing ? state.t : 1-state.t)*(single ? 1 : 2));
  const lift=Math.sin(Math.PI*phase);
  const sign=isRight ? -1 : 1;
  base.style.zIndex="0";
  base.style.transform=base.style.boxShadow="";
  top.style.zIndex="1";
  top.style.transformOrigin=isRight?"left center":"right center";
  top.style.transform="perspective(6000px) rotateY("+(sign*89.99*phase)+"deg) skewY("+(sign*1.3*lift)+"deg)";
  top.style.boxShadow="inset "+(sign*22)+"px 0 35px rgba(66,41,96,"+(.15*lift)+"), "+(-sign*14)+"px 4px 23px rgba(45,25,72,"+(.23*lift)+")";
}

function prepareSpread(state,left,right,previewDay) {
  clearLeaves(state);
  if(left) prepareLeaf(left,state,previewDay);
  if(right) prepareLeaf(right,state,left && previewDay ? nextMonday(previewDay,1) : previewDay);
  // Set both layers before the next paint, including the pointerup handoff.
  state.leaves.forEach((leaf,page)=>{
    positionLeaf(page,leaf,state,page===right,!left,!!previewDay);
  });
}

function usePageDrag(turn, last, invalidate,left,right) {
  useEffect(()=>{
    let pointer=null, suppressClick=false;
    const state=turn.current;
    function down(e){
      suppressClick=false;
      const page=e.target.closest?.(".r3f-page-surface");
      if(!page || !e.isPrimary || e.button!==0 || !last.current || state.t<1 ||
         e.target.closest(".is-painting, input, textarea, select, a"))return;
      pointer={id:e.pointerId, x:e.clientX, y:e.clientY, page,
        width:page.getBoundingClientRect().width, time:e.timeStamp};
    }
    function move(e){
      if(!pointer || pointer.id!==e.pointerId)return;
      const dx=pointer.x-e.clientX, dy=pointer.y-e.clientY;
      if(!state.dragging){
        if(Math.max(Math.abs(dx),Math.abs(dy))<9)return;
        if(Math.abs(dx)<Math.abs(dy)*1.25){pointer=null;return;}
        pointer.page.setPointerCapture(e.pointerId);
        state.dragging=true;
        state.t=0;
        state.dir=Math.sign(dx);
        prepareSpread(state,left.current,right.current,nextMonday(last.current,state.dir));
        suppressClick=true;
      }
      state.goal=MathUtils.clamp(dx*state.dir/(pointer.width*.86),0,.96);
      invalidate();
    }
    function end(e){
      if(e.type==="blur" && e.target!==window)return;
      if(!pointer || (e.type!=="blur" && pointer.id!==e.pointerId))return;
      const start=pointer;
      pointer=null;
      if(!state.dragging)return;
      state.dragging=false;
      const fast=e.timeStamp-start.time<250 && state.goal>.14;
      const commit=e.type==="pointerup" && (state.goal>.32 || fast);
      state.cancel=!commit;
      state.speed=0;
      if(commit){
        state.continueFromDrag=true;
        window.__calendarBookBridge.syncActiveWeek(nextMonday(last.current,state.dir));
        state.continueFromDrag=false;
      }
      invalidate();
    }
    function click(e){
      if(suppressClick && e.detail){
        suppressClick=false;
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }
    const listeners={pointerdown:down,pointermove:move,pointerup:end,pointercancel:end,blur:end,click};
    for(const [name,fn] of Object.entries(listeners))window.addEventListener(name,fn,true);
    return ()=>{
      clearLeaves(state);
      for(const [name,fn] of Object.entries(listeners))window.removeEventListener(name,fn,true);
    };
  },[turn,last,invalidate,left,right]);
}

export function CalendarBook3D({scrollStore,isMobile}) {
  const {size,camera,invalidate,gl,scene}=useThree();
  const single=isMobile || size.width/size.height<1.12;
  const w=single?2.18:2.65, h=single?3.38:3.28;
  const layout=bookLayout(size,isMobile,single,w,h);
  const outer=useRef(),book=useRef(),hinge=useRef(),left=useRef(),right=useRef(),stack=useRef();
  const controls=useRef();
  const progress=useRef(0);
  const turn=useRef({t:1,dir:1,dragging:false,cancel:false,leaves:new Map()});
  const entrance=useRef(-1);
  const warmFrames=useRef(2);
  const [data,setData]=useState(snapshot);
  const last=useRef(data.monday);
  usePageDrag(turn,last,invalidate,left,right);
  const tex=useMemo(()=>({cover:createCalendarCoverTexture(),shadow:createContactShadowTexture(),
    edge:createPaperEdgeTexture()}),[]);
  useEffect(()=>()=>Object.values(tex).forEach(t=>t.dispose()),[tex]);
  useEffect(()=>{
    let disposed=false;
    Object.values(tex).forEach(texture=>gl.initTexture(texture));
    const ready=gl.compileAsync(outer.current,camera,scene).catch(()=>{});
    function enter(){
      ready.then(()=>{
        if(disposed || entrance.current>=0)return;
        entrance.current=scrollStore.current.cal>.75 ? 1 : 0;
        invalidate();
      });
    }
    if(document.body.classList.contains("entered"))enter();
    document.addEventListener("app:entered",enter);
    return ()=>{
      disposed=true;
      gl.domElement.style.opacity="";
      window.bookInMotion=false;
      document.removeEventListener("app:entered",enter);
    };
  },[invalidate,scrollStore,gl,camera,scene,tex]);
  useEffect(()=>{
    function update(){
      const next=snapshot();
      if(last.current && next.monday!==last.current){
        const state=turn.current;
        state.dir=next.monday>last.current?1:-1;
        if(!state.continueFromDrag){
          state.t=0;
          state.speed=0;
        }
        prepareSpread(state,left.current,right.current);
        state.cancel=false;
        invalidate();
      }
      last.current=next.monday;
      setData(next);
    }
    update();
    document.addEventListener("app:calendarbook",update);
    return ()=>document.removeEventListener("app:calendarbook",update);
  },[invalidate]);
  useFrame((_,dt)=>{
    // Prepare both page blocks and the typeset layers before the first scroll.
    // compileAsync alone doesn't upload geometry or rasterize the DOM.
    if(warmFrames.current>0){
      gl.domElement.style.opacity="0";
      outer.current.visible=true;
      hinge.current.rotation.y=-Math.PI;
      stack.current.visible=true;
      for(const el of [left.current,right.current]){
        if(el){el.style.opacity="0.001";el.inert=true;}
      }
      warmFrames.current--;
      invalidate();
      return;
    }
    if(gl.domElement.style.opacity)gl.domElement.style.opacity="";
    // Ignore idle time in the on-demand render loop. Bound the largest
    // single step so a delayed frame cannot fling the cover wide open.
    dt=dt>.1 ? 1/60 : Math.min(dt,1/30);
    if(entrance.current<0){outer.current.visible=false;return;}
    const scroll=scrollStore.current.cal;
    const t=entrance.current=Math.min(1,entrance.current+dt*(scroll>0 ? 1.75 : 1)/1.18);
    const retreat=MathUtils.smoothstep(t,0,.32);
    const approach=MathUtils.smootherstep(t,.32,1);
    const distance=1-approach;
    const target=t<1 ? 0 : scroll;
    const state=turn.current;
    // Finish before the menu's .52 target. Use the same range in reverse.
    const fullyOpen=.48;
    const resting=target>=fullyOpen && target<=.77 && progress.current>=fullyOpen && progress.current<=.77;
    const previous=progress.current;
    const coverMoving=previous<fullyOpen || (target<fullyOpen && previous<=.77);
    const limit=dt*(coverMoving ? .88 : 1.3);
    const step=MathUtils.damp(previous,target,coverMoving ? 10 : 14,dt)-previous;
    const p=progress.current=resting || Math.abs(previous-target)<.0001
      ? target : previous+MathUtils.clamp(step,-limit,limit);
    const open=MathUtils.smoothstep(p,0,fullyOpen);
    const exit=MathUtils.smoothstep(p,.77,1);
    const visible=exit<.999 && scrollStore.current.album<.12;
    if(!visible && !outer.current.visible) {
      state.t=1;
      clearLeaves(state);
      state.dragging=state.cancel=false;
      progress.current=target;
      window.bookInMotion=false;
      return;
    }
    outer.current.visible=visible;
    const {viewH,viewW,dock,closed,reading}=layout;
    // Pull back into the right-hand side, then follow a shallow arc towards
    // the reader. End at the original closed pose before moving the spine.
    const scale=MathUtils.lerp(.78,.43,retreat)+.57*approach;
    const offset=MathUtils.lerp(.18,.29,retreat)*distance;
    outer.current.scale.setScalar(MathUtils.lerp(closed*scale,reading,open));
    outer.current.scale.x*=MathUtils.lerp(1,layout.spread,open);
    outer.current.position.set((dock ? .14 : 0)+viewW*offset,
      (dock ? .04 : .22)*open-viewH*(dock ? .055 : .025)*(1-open)+exit*viewH*1.1+
        viewH*((.09-.24*retreat)*distance+.075*Math.sin(approach*Math.PI)),
      -1.45*retreat*distance);
    outer.current.rotation.set(.08*(1-open)+.26*retreat*distance,
      -.31*(1-open)-.42*retreat*distance,
      -.075*(1-open)+.09*exit+(.16-.44*retreat)*distance);
    book.current.position.x=-w*.5*(single?1:1-open);
    const angle=Math.PI*open;
    hinge.current.rotation.y=-angle*(single?2:1);
    hinge.current.position.z=single ? -.35*MathUtils.smoothstep(open,.35,.65) : 0;
    // Grow the left paper block inside the moving cover's silhouette.
    stack.current.visible=open>.5;
    stack.current.scale.x=Math.max(.001,-Math.cos(angle));
    stack.current.scale.z=Math.max(.001,MathUtils.smoothstep(open,.5,1));
    if(state.dragging){
      // Pointer events can be much less frequent than display refreshes.
      state.t=MathUtils.damp(state.t,state.goal,32,dt);
    }else if(state.t<1){
      // Critically damped release, independent of the display refresh rate.
      const goal=state.cancel?0:1;
      const omega=state.cancel?23:16;
      const delta=state.t-goal;
      const rate=state.speed+omega*delta;
      const decay=Math.exp(-omega*dt);
      state.t=goal+(delta+rate*dt)*decay;
      state.speed=(state.speed-omega*rate*dt)*decay;
      if(Math.abs(state.t-goal)<.0015){state.t=1;state.speed=0;state.cancel=false;}
    }
    const turning=state.dragging ? Math.abs(state.goal-state.t)>.001 : state.t<1;
    const moving=entrance.current<1 || p!==target || turning;
    window.bookInMotion=moving || state.dragging;
    if(moving) invalidate();
    const reversing=state.dragging || state.cancel;
    const opacity=MathUtils.smoothstep(open,.97,1)*(1-MathUtils.smoothstep(exit,0,.02));
    if(state.leaves.size && (state.t===1 || state.leaves.size!==(single ? 1 : 2))) clearLeaves(state);
    if(controls.current){
      const hide=!visible || open<.98 || exit>.01;
      const visibility=hide?"hidden":"visible";
      if(controls.current.style.visibility!==visibility)controls.current.style.visibility=visibility;
    }
    for(const ref of [left,right]){
      const el=ref.current;
      if(!el)continue;
      // Only the moving face turns edge-on. The two underlying weeks stay opaque.
      const alpha=visible?opacity:0;
      const leaf=state.leaves.get(el);
      if(leaf){
        positionLeaf(el,leaf,state,ref===right,single,reversing);
        leaf.style.opacity=String(alpha);
      }else if(el.style.transformOrigin || el.style.zIndex){
        el.style.transform=el.style.transformOrigin=el.style.boxShadow=el.style.zIndex="";
      }
      if(el.style.opacity!==String(alpha))el.style.opacity=String(alpha);
      const enabled=state.dragging || (alpha>.9 && state.t===1);
      if(el.inert===enabled){el.inert=!enabled;el.style.pointerEvents=enabled?"auto":"none";}
    }
  });
  const {weeks,monday}=data;
  const following=single || !monday ? monday : nextMonday(monday,1);
  const followingWeeks=following && !weeks.includes(following)
    ? window.__calendarBookBridge.getMonthWeeks(following.slice(0,7)) : weeks;
  function pages(side){
    return <group position={[side*(w/2+.022),0,0]}>
      <mesh>
        <boxGeometry args={[w,h,.16]}/>
        {[0,1,2,3,4,5].map(i=><meshStandardMaterial key={i} attach={"material-"+i}
          map={i<4?tex.edge:null} color={i<4?"#fff3e2":"#fffaf5"}/>)}
      </mesh>
      <RoundedBox args={[w+.11,h+.14,.082]} radius={.04} position={[0,0,-.125]}>
        <meshStandardMaterial color="#9263df"/>
      </RoundedBox>
    </group>;
  }
  return <>
    <Html fullscreen zIndexRange={[28,26]} style={{pointerEvents:"none"}}>
      {!single&&<Week day={monday} weeks={weeks} side={-1} layout={layout} face={left}/>}
      <Week day={following} weeks={followingWeeks} side={1} mobile={single} layout={layout} face={right}/>
      <div ref={controls} style={{visibility:"hidden"}} className="r3f-cal-hud">
        <nav className="r3f-cal-weekstrip" aria-label="Chọn tuần">
          {weeks.map((key,i)=><button type="button" key={key} aria-pressed={key===monday}
            className={"r3f-week-tab"+(key===monday?" is-active":"")}
            onClick={()=>window.__calendarBookBridge.syncActiveWeek(key)}>
            Tuần {i+1}
          </button>)}
        </nav>
      </div>
    </Html>
    <group ref={outer}>
    <group ref={book}>
      <mesh position={[w*.46,-h*.55,-.25]}>
        <planeGeometry args={[w*1.85,.43]}/><meshBasicMaterial map={tex.shadow} transparent depthWrite={false}/>
      </mesh>
      {pages(1)}
      <group ref={stack}>{!single&&pages(-1)}</group>
      <mesh>
        <cylinderGeometry args={[.14,.14,h+.13,32]}/><meshStandardMaterial color="#8153c7"/>
      </mesh>
      {["#ff9ab5","#ffd785","#92decf"].map((color,i)=>
        <RoundedBox key={color} args={[.25,.33,.043]} radius={.02} position={[w+.025,h*.29-i*.42,0]}>
          <meshStandardMaterial color={color}/>
        </RoundedBox>)}
      <mesh position={[.25,-h*.5,-.05]} rotation={[0,0,-.12]}>
        <boxGeometry args={[.135,.51,.018]}/><meshStandardMaterial color="#ff8fab"/>
      </mesh>
      <group ref={hinge}>
        <RoundedBox args={[w+.11,h+.14,.08]} radius={.039} position={[w*.5+.022,0,.135]}>
          <meshStandardMaterial color="#9465df"/>
        </RoundedBox>
        <mesh position={[w*.5+.022,0,.177]}>
          <planeGeometry args={[w+.105,h+.135]}/>
          <meshBasicMaterial map={tex.cover} transparent toneMapped={false}/>
        </mesh>
      </group>
    </group>
  </group></>;
}
