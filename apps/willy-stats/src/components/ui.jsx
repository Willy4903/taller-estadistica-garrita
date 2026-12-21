import React,{useState,useEffect,useRef,createContext,useContext} from 'react';
import {createPortal} from 'react-dom';
import {ShieldCheck,Trophy} from 'lucide-react';

export const CrestContext=createContext({clubs:{},leagueId:'per'});

export function Brand({className='h-8 w-8'}){
  return <svg className={className} viewBox="0 0 32 32" fill="none" stroke="#10B981" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M16 2v28M2 16h28M6.1 6.1l19.8 19.8M25.9 6.1 6.1 25.9"/></svg>;
}

export function LeagueMark({league,size=28}){
  if(league.trophyAsset)return <img src={league.trophyAsset} alt="" width={size} height={size} className="object-contain" style={{height:size,width:size}}/>;
  if(league.flagAsset)return <img src={league.flagAsset} alt="" width={size} height={size} className="rounded-full object-cover ring-1 ring-white/10" style={{height:size,width:size}}/>;
  return <span className="grid place-items-center rounded-full bg-white/10 text-slate-300" style={{height:size,width:size}}><Trophy size={size*.55}/></span>;
}

function safeLogo(value){
  try{const u=new URL(value);return u.protocol==='https:'&&/^(a\d?\.espncdn\.com|media\.api-sports\.io)$/.test(u.hostname)?u.href:null;}catch{return null;}
}

export function Crest({name,leagueId,logo,size=28}){
  const ctx=useContext(CrestContext),[failed,setFailed]=useState(false);
  const file=ctx.clubs[`${leagueId||ctx.leagueId}:${name}`]?.file||safeLogo(logo);
  useEffect(()=>setFailed(false),[file]);
  return file&&!failed
    ?<img src={file} alt={`Escudo de ${name}`} width={size} height={size} loading="lazy" onError={()=>setFailed(true)} className="object-contain" style={{height:size,width:size}}/>
    :<span role="img" aria-label={`Escudo de ${name} pendiente de verificar`} title="Escudo pendiente de verificar" className="grid place-items-center text-slate-600" style={{height:size,width:size}}><ShieldCheck size={size*.7}/></span>;
}

const FORM={V:['bg-[#10B981] text-[#04210F]','Victoria'],E:['bg-[#94A3B8] text-[#080D17]','Empate'],D:['bg-[#EF4444] text-white','Derrota']};
const fullDate=iso=>Number.isFinite(Date.parse(iso))?new Date(iso).toLocaleDateString('es-PE',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'America/Lima'}):null;

/** Racha. Con `matches` (de formMatches) cada círculo muestra rival, marcador, condición y fecha
 *  al pasar el mouse, enfocar o tocar. El aviso va en un portal (al <dialog> abierto o al body)
 *  para que no lo recorten las tablas con desplazamiento ni los contenedores con transform. */
export function Form({values=[],small=false,matches=null,team=''}){
  const [tip,setTip]=useState(null),wrap=useRef(null);
  useEffect(()=>{
    if(!tip)return;
    const close=()=>setTip(null),out=e=>{if(!wrap.current?.contains(e.target))close();};
    // Solo cierra si se desplaza algo que contiene la racha (la página o la tabla), no el carrusel de partidos.
    const scroll=e=>{const t=e.target;if(t===document||t===document.documentElement||(t instanceof Node&&t.contains(wrap.current)))close();};
    window.addEventListener('scroll',scroll,true);window.addEventListener('resize',close);document.addEventListener('pointerdown',out);
    return()=>{window.removeEventListener('scroll',scroll,true);window.removeEventListener('resize',close);document.removeEventListener('pointerdown',out);};
  },[tip]);
  if(!values.length)return <span className="text-slate-600">—</span>;
  const size=`grid place-items-center rounded-full font-mono font-bold ${small?'h-5 w-5 text-[10px]':'h-7 w-7 text-xs'}`;
  if(!matches?.some(Boolean))return <span className="inline-flex gap-1" role="img" aria-label={`Últimos resultados: ${values.join(', ')}`}>
    {values.map((v,i)=>{const [cls,title]=FORM[v]||FORM.E;return <span key={i} title={title} className={`${size} ${cls}`}>{v}</span>;})}
  </span>;
  const show=(i,el)=>{const r=el.getBoundingClientRect();setTip({i,x:r.left+r.width/2,top:r.top,bottom:r.bottom});};
  const label=(v,g)=>{const [,title]=FORM[v]||FORM.E;if(!g)return `${title}. Detalle del partido no publicado`;
    return `${title} ${g.gf}-${g.ga} ${g.home?'de local':'de visita'} ante ${g.opponent}${fullDate(g.date)?`, ${fullDate(g.date)}`:''}`;};
  const g=tip&&matches[tip.i],v=tip&&values[tip.i];
  const host=wrap.current?.closest('dialog')||document.body;
  const W=232,x=tip?Math.min(Math.max(tip.x-W/2,8),window.innerWidth-W-8):0,below=tip&&tip.top<120;
  return <span ref={wrap} className="inline-flex gap-1" role="list" aria-label="Últimos resultados">
    {values.map((val,i)=>{const [cls]=FORM[val]||FORM.E;return <button key={i} type="button" role="listitem" aria-label={label(val,matches[i])}
      onPointerEnter={e=>{if(e.pointerType==='mouse')show(i,e.currentTarget);}} onPointerLeave={e=>{if(e.pointerType==='mouse')setTip(t=>t?.i===i?null:t);}} onFocus={e=>show(i,e.currentTarget)} onBlur={()=>setTip(null)}
      onClick={e=>{e.stopPropagation();show(i,e.currentTarget);}}
      className={`${size} ${cls} cursor-pointer outline-none transition hover:scale-110 focus-visible:ring-2 focus-visible:ring-white/70 ${tip?.i===i?'ring-2 ring-white/70':''}`}>{val}</button>;})}
    {tip&&createPortal(<span role="tooltip" style={{position:'fixed',left:x,width:W,...(below?{top:tip.bottom+8}:{top:tip.top-8,transform:'translateY(-100%)'})}}
      className="pointer-events-none z-[70] block rounded-lg border border-white/10 bg-[#0B1220] px-3 py-2 text-left font-sans text-xs text-slate-300 shadow-xl shadow-black/50">
      <span className="flex items-center justify-between gap-2"><span className={`font-semibold ${v==='V'?'text-[#10B981]':v==='D'?'text-[#F87171]':'text-slate-200'}`}>{(FORM[v]||FORM.E)[1]}</span>{g&&fullDate(g.date)&&<span className="font-mono tabular-nums text-slate-500">{fullDate(g.date)}</span>}</span>
      {g?<><span className="mt-1.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-slate-100">
          <span className={`truncate text-right ${g.home?'font-semibold text-white':''}`}>{g.home?(team||'Local'):g.opponent}</span>
          <span className="rounded bg-white/[.08] px-1.5 py-0.5 font-mono font-bold tabular-nums text-white">{g.home?g.gf:g.ga}-{g.home?g.ga:g.gf}</span>
          <span className={`truncate ${!g.home?'font-semibold text-white':''}`}>{g.home?g.opponent:(team||'Visita')}</span></span>
        <span className="mt-1 block text-slate-500">{g.home?'De local':'De visita'} ante {g.opponent}</span></>
        :<span className="mt-1 block text-slate-500">La fuente no publica el detalle de este partido.</span>}
    </span>,host)}
  </span>;
}

export function Num({children,className=''}){return <span className={`font-mono tabular-nums ${className}`}>{children}</span>;}

export function Photo({src,alt,className=''}){
  const [failed,setFailed]=useState(false);
  return failed
    ?<div role="img" aria-label={alt} className={`bg-gradient-to-br from-[#10301f] via-[#0f1a16] to-[#080D17] ${className}`}/>
    :<img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(true)} className={`object-cover ${className}`}/>;
}
