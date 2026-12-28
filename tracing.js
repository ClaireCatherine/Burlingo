// Burmese handwriting sheet shared by the learner page and the editor.
// Letters sit between the two blue lines; tails and marks reach toward the red lines.
(function(root){
  const SIZE=300,LINES=[45,115,185,255];
  const encodeStroke=points=>points.map(p=>p.join(',')).join(' ');
  const parseStroke=s=>String(s).split(' ').map(p=>p.split(',').map(Number)).filter(p=>p.length===2&&p.every(Number.isFinite));
  const font=px=>`${px}px "Noto Sans Myanmar",sans-serif`;

  function guides(g){
    g.save();
    g.lineCap='round';
    LINES.forEach((y,i)=>{
      const outer=i===0||i===LINES.length-1;
      g.strokeStyle=outer?'#e5484d':'#3b82f6';
      g.lineWidth=outer?2:3.5;
      g.setLineDash(outer?[]:[.1,9]);
      g.beginPath();g.moveTo(14,y);g.lineTo(SIZE-14,y);g.stroke();
    });
    g.restore();
  }
  function glyph(g,char){
    g.save();
    g.font=font(100);g.textAlign='center';g.textBaseline='alphabetic';
    const base=g.measureText('က'),body=base.actualBoundingBoxAscent+base.actualBoundingBoxDescent;
    const m=g.measureText(char),baseline=LINES[2];
    const size=Math.min(
      100*(LINES[2]-LINES[1])/(body||60),
      100*(SIZE-36)/(m.width||1),
      100*(baseline-10)/(m.actualBoundingBoxAscent||1),
      100*(SIZE-10-baseline)/Math.max(m.actualBoundingBoxDescent||0,1));
    g.font=font(size);g.fillStyle='#8a94a655';g.fillText(char,SIZE/2,baseline);
    g.restore();
  }
  function line(g,points,width,color){
    if(!points.length)return;
    g.save();
    g.lineWidth=width;g.lineCap=g.lineJoin='round';g.strokeStyle=g.fillStyle=color;
    g.beginPath();
    if(points.length===1){g.arc(...points[0],width/2,0,Math.PI*2);g.fill()}
    else{g.moveTo(...points[0]);points.slice(1).forEach(p=>g.lineTo(...p));g.stroke()}
    g.restore();
  }
  function starts(g,strokes){
    g.save();
    g.font='bold 11px sans-serif';g.textAlign='center';g.textBaseline='middle';
    strokes.forEach((points,i)=>{
      if(!points.length)return;
      g.fillStyle='#f59e0b';g.beginPath();g.arc(...points[0],8,0,Math.PI*2);g.fill();
      g.fillStyle='#fff';g.fillText(i+1,points[0][0],points[0][1]+.5);
    });
    g.restore();
  }
  // Draws the ruled sheet with its model: the author's strokes, else the font letter.
  function sheet(g,char,strokes=[]){
    g.clearRect(0,0,SIZE,SIZE);
    guides(g);
    const parsed=strokes.map(parseStroke).filter(s=>s.length);
    if(!parsed.length)return glyph(g,char||'');
    parsed.forEach(s=>line(g,s,16,'#8a94a655'));
    starts(g,parsed);
  }
  // Replays strokes in order. Returns a function that stops the replay.
  function play(g,char,strokes,color,done){
    const parsed=strokes.map(parseStroke).filter(s=>s.length);
    const total=parsed.reduce((n,s)=>n+s.length,0);
    let frame,shown=0;
    const tick=()=>{
      shown=Math.min(total,shown+1);
      sheet(g,char,strokes);
      let left=shown;
      for(const s of parsed){
        if(left<=0)break;
        line(g,s.slice(0,left),10,color);left-=s.length;
      }
      if(shown<total)frame=requestAnimationFrame(tick);else done?.();
    };
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  }
  // Freehand drawing with mouse, touch or stylus. onStroke gets the finished points.
  function draw(canvas,color,{onStart,onStroke}={}){
    const g=canvas.getContext('2d');
    let points,pointer;
    const at=e=>[e.offsetX,e.offsetY].map(v=>Math.max(0,Math.min(SIZE,Math.round(v*SIZE/canvas.clientWidth))));
    canvas.onpointerdown=e=>{
      if(points||e.button>0)return;
      onStart?.();
      pointer=e.pointerId;canvas.setPointerCapture(pointer);
      points=[at(e)];line(g,points,10,color());
    };
    canvas.onpointermove=e=>{
      if(!points||e.pointerId!==pointer)return;
      const p=at(e),last=points.at(-1);
      if(Math.hypot(p[0]-last[0],p[1]-last[1])<3)return;
      points.push(p);line(g,[last,p],10,color());
    };
    const end=e=>{
      if(!points||e.pointerId!==pointer)return;
      const finished=points;points=null;
      onStroke?.(finished,e.type==='pointercancel');
    };
    canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=end;
  }
  root.Tracing={SIZE,LINES,encodeStroke,parseStroke,sheet,line,play,draw};
})(typeof window==='undefined'?globalThis:window);
