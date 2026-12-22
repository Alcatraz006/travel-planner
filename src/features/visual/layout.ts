import type {Poster,Template} from "./projection";

export const POSTER_WIDTH=1080;
export const MAX_POSTER_HEIGHT=12000;
export const TEMPLATE_VERSION=1;
type TextCommand={kind:"text";text:string;x:number;y:number;font:string;color:string;width:number;lineHeight:number};
type RectCommand={kind:"rect";x:number;y:number;width:number;height:number;color:string};
type CircleCommand={kind:"circle";x:number;y:number;radius:number;color:string};
export type Command=TextCommand|RectCommand|CircleCommand;
export type PosterLayout={width:number;height:number;background:string;commands:Command[]};
export type Measure=(text:string,font:string)=>number;
const segmenter=new Intl.Segmenter("id",{granularity:"grapheme"});
/** Break even unspaced text by grapheme. Never discard a cluster or truncate the title. */
export function wrapText(text:string,maxWidth:number,measure:(text:string)=>number):string[]{
  if(!Number.isFinite(maxWidth)||maxWidth<=0)throw Error("Invalid width");
  const lines:string[]=[];let line="";
  for(const word of text.trim().split(/\s+/u)){
    if(!word)continue;
    const candidate=line?line+" "+word:word;
    if(measure(candidate)<=maxWidth){line=candidate;continue;}
    if(line){lines.push(line);line="";}
    for(const {segment} of segmenter.segment(word)){
      if(measure(segment)>maxWidth)throw Error("Unsupported glyph");
      if(line&&measure(line+segment)>maxWidth){lines.push(line);line="";}
      line+=segment;
    }
  }
  if(line)lines.push(line);
  if(!lines.length)throw Error("Empty text");
  return lines;
}
const styles={
  journal:{background:"#F9F1E3",ink:"#202F2D",muted:"#536B65",accent:"#165D54",panel:"#FFFDF7",rule:"#D6C7AC",title:"bold 68px Georgia, serif",heading:"bold 44px Georgia, serif",body:"bold 39px system-ui, sans-serif",small:"29px system-ui, sans-serif",meta:"bold 28px system-ui, sans-serif"},
  minimal:{background:"#FFFFFF",ink:"#202F2D",muted:"#536B65",accent:"#165D54",panel:"#F5F8F6",rule:"#D7E2DE",title:"bold 66px system-ui, sans-serif",heading:"bold 42px system-ui, sans-serif",body:"bold 38px system-ui, sans-serif",small:"29px system-ui, sans-serif",meta:"bold 28px system-ui, sans-serif"}
} as const;
/** Layout and draw share a single command list; all text is measured with the actual font before sizing the canvas. */
export function layoutPoster(p:Poster,template:Template,measure:Measure):PosterLayout{
  const s=styles[template];if(!s)throw Error("Unknown template");
  const commands:Command[]=[];const left=72,right=POSTER_WIDTH-left,w=right-left;
  const rect=(x:number,y:number,width:number,height:number,color:string)=>commands.push({kind:"rect",x,y,width,height,color});
  const text=(value:string,x:number,y:number,width:number,font:string,lineHeight:number,color:string)=>{
    const lines=wrapText(value,width-12,v=>measure(v,font));
    for(const line of lines){commands.push({kind:"text",text:line,x,y,font,color,width:measure(line,font),lineHeight});y+=lineHeight;}
    return y;
  };
  let y=72;
  if(template==="journal"){
    // Original abstract sunrise and horizon, not a map or depiction of a specific site.
    rect(0,0,POSTER_WIDTH,24,s.accent);
    commands.push({kind:"circle",x:right-42,y:104,radius:39,color:"#F4A261"});
    rect(right-108,146,108,4,s.accent);rect(right-75,159,75,4,s.accent);
    y=text("JURNAL PERJALANAN",left,y,w-145,s.meta,40,s.accent)+30;
  }else{
    rect(left,y,68,8,s.accent);y+=34;
    y=text("RENCANA PERJALANAN",left,y,w,s.meta,40,s.accent)+24;
  }
  y=text(p.title,left,y,w,s.title,88,s.ink)+16;
  y=text(p.region+"  ·  "+p.days.length+" hari  ·  Revisi "+p.version,left,y,w,s.small,43,s.muted)+12;
  y=text("Waktu rencana "+p.zone+" — data fixture, bukan jadwal nyata",left,y,w,s.small,43,s.muted)+26;
  if(p.partial)y=text("Itinerary sebagian · destinasi belum terjadwal dicantumkan di bawah.",left,y,w,s.meta,42,"#9A5400")+24;
  rect(left,y,w,3,s.rule);y+=38;
  for(const day of p.days){
    const start=y;
    if(template==="journal"){rect(left,y+6,8,45,s.accent);y=text("Hari "+day.dayIndex,left+28,y,w-28,s.heading,57,s.accent)+20;}
    else{y=text("Hari "+day.dayIndex,left,y,w,s.heading,57,s.accent)+14;}
    if(!day.items.length){y=text("Hari fleksibel",left+(template==="journal"?28:0),y,w-28,s.small,43,s.muted)+25;}
    for(const item of day.items){
      const row=y;
      if(template==="journal"){
        // Panel rectangle drawn behind the measured row commands.
        const at=commands.length;
        y=text(item.start+"  ·  "+item.duration,left+30,y+22,w-60,s.meta,41,s.accent)+8;
        y=text(item.name,left+30,y,w-60,s.body,53,s.ink)+22;
        commands.splice(at,0,{kind:"rect",x:left,y:row,width:w,height:y-row,color:s.panel});
        y+=14;
      }else{
        y=text(item.start,left,row,155,s.meta,41,s.accent);
        let content=text(item.name,left+180,row,w-180,s.body,53,s.ink);
        content=text(item.duration,left+180,content+4,w-180,s.small,43,s.muted);
        y=Math.max(y,content)+18;rect(left,y,w,2,s.rule);y+=20;
      }
    }
    if(y<=start)throw Error("Invalid day");
    y+=22;
  }
  if(p.unplaced.length){
    rect(left,y,w,3,s.rule);y+=28;
    y=text("Belum terjadwal",left,y,w,s.heading,57,s.accent)+14;
    for(const name of p.unplaced)y=text(name,left+20,y,w-20,s.body,53,s.ink)+10;
    y+=18;
  }
  rect(left,y,w,3,s.rule);y+=26;
  y=text("Ilustrasi itinerary · bukan peta navigasi",left,y,w,s.small,43,s.muted)+4;
  y=text("Fixture Travel Planner · "+(template==="journal"?"Journal":"Minimal"),left,y,w,s.small,43,s.muted)+56;
  const height=Math.ceil(y);
  if(height>MAX_POSTER_HEIGHT||height<1)throw Error("Poster terlalu besar");
  return {width:POSTER_WIDTH,height,background:s.background,commands};
}
/** The preview canvas IS the PNG source. No screenshot/map/assets/network. */
export function renderPoster(canvas:HTMLCanvasElement,p:Poster,template:Template):PosterLayout{
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("Canvas tidak tersedia");
  const layout=layoutPoster(p,template,(text,font)=>{ctx.font=font;return ctx.measureText(text).width;});
  canvas.width=layout.width;canvas.height=layout.height;
  ctx.fillStyle=layout.background;ctx.fillRect(0,0,layout.width,layout.height);
  for(const c of layout.commands){
    ctx.fillStyle=c.color;
    if(c.kind==="rect")ctx.fillRect(c.x,c.y,c.width,c.height);
    else if(c.kind==="circle"){ctx.beginPath();ctx.arc(c.x,c.y,c.radius,0,Math.PI*2);ctx.fill();}
    else{ctx.font=c.font;ctx.textBaseline="top";ctx.fillText(c.text,c.x,c.y);}
  }
  return layout;
}
