import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Campus, Snapshot, Graph, Filters } from '@ieum/contracts';
import { buildingModel, homeView, type Viewpoint } from './campus-model';
import { egoNetwork, glow, networkModel, type LinkLayer } from './network';
import { kindLabels } from './Detail';
const layerInfo: { id: LinkLayer; label: string; hint: string }[] = [
 { id: 'official', label: '공식 연결', hint: '지도교수·장비 설치 장소처럼 공식 페이지에 적힌 연결' },
 { id: 'evidence', label: '논문으로 연결', hint: '공식 논문 목록에 함께 나온 자원' },
 { id: 'department', label: '같은 학과', hint: '같은 학과·기관 자원이 있는 건물. 협업 관계가 아님' },
];
const TwoD=lazy(()=>import('./Campus2D'));
const ThreeD=lazy(()=>import('./Campus3D'));
const Galaxy=lazy(()=>import('./NetworkView'));
class MapBoundary extends Component<{children:ReactNode;onFailure():void},{failed:boolean}>{
 state={failed:false};static getDerivedStateFromError(){return{failed:true};}componentDidCatch(){this.props.onFailure();}render(){return this.state.failed?<p>지도를 열 수 없습니다. 자원·건물 목록에서 탐색해주세요.</p>:this.props.children;}
}
export default function Map(p:{campus?:Campus;snapshot:Snapshot;graph:Graph;filters:Filters;view:'2d'|'3d'|'net';selected?:string;building?:string;college?:string;onCollege(id?:string):void;viewpoint?:Viewpoint;highlighted:Set<string>;searching:boolean;onBuilding(id:string):void;onViewpoint(v:Viewpoint):void;onFallback():void;onResource?(id:string):void}){
 const container=useRef<HTMLDivElement>(null),handle=useRef<{home():void;zoom(factor:number):void;focus(id:string):void}|null>(null);
 const [relation,setRelation]=useState<string|undefined>();
 const [layers,setLayers]=useState<Set<LinkLayer>>(()=>new Set<LinkLayer>(['official','evidence','department']));
 const network=useMemo(()=>p.campus?networkModel(p.campus,p.snapshot,p.filters):undefined,[p.campus,p.snapshot,p.filters]);
 const ego=useMemo(()=>p.selected?egoNetwork(p.snapshot,p.campus,p.selected):undefined,[p.selected,p.snapshot,p.campus]);
 const layerCounts=useMemo(()=>{const counts:Record<LinkLayer,number>={official:0,evidence:0,department:0};for(const l of network?.links??[])counts[l.layer]++;return counts;},[network]);
 const [size,setSize]=useState({width:800,height:600}),[mobile,setMobile]=useState(()=>matchMedia('(max-width:900px)').matches),[reduced,setReduced]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
 useEffect(()=>{const observer=new ResizeObserver(([entry])=>setSize({width:Math.max(1,entry.contentRect.width),height:Math.max(1,entry.contentRect.height)}));if(container.current)observer.observe(container.current);return()=>observer.disconnect();},[]);
 useEffect(()=>{const media=matchMedia('(max-width:900px)'),motion=matchMedia('(prefers-reduced-motion: reduce)');const update=()=>{setMobile(media.matches);setReduced(motion.matches);};media.addEventListener('change',update);motion.addEventListener('change',update);return()=>{media.removeEventListener('change',update);motion.removeEventListener('change',update);};},[]);
 const model=useMemo(()=>p.campus?buildingModel(p.campus,p.snapshot,p.filters,p.highlighted,p.graph,p.selected):null,[p.campus,p.snapshot,p.filters,p.highlighted,p.graph,p.selected]);
 const resultBuildings=model?.markers.filter(m=>m.matched>0)??[];
 const locatedResults=new Set(resultBuildings.flatMap(m=>m.resourceIds.filter(id=>p.highlighted.has(id)))).size;
 const focusResults=()=>{
  if(!resultBuildings.length)return;
  const xs=resultBuildings.map(m=>m.center[0]),ys=resultBuildings.map(m=>m.center[1]);
  const span=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys),400);
  p.onViewpoint({...p.viewpoint??homeView,x:(Math.min(...xs)+Math.max(...xs))/2,y:(Math.min(...ys)+Math.max(...ys))/2,zoom:Math.max(.4,Math.min(4,1600/span))});
 };
 const focusKey = `${p.filters.q}|${p.filters.kinds.join(',')}|${p.filters.departmentIds.join(',')}`;
 const lastSearch = useRef('');
 useEffect(() => { if (p.searching && model && resultBuildings.length && lastSearch.current !== focusKey) { lastSearch.current = focusKey; focusResults(); } if (!p.searching) lastSearch.current = ''; }, [focusKey, p.searching, model]);
 const current=useRef(p);current.current=p;
 const onReady=useCallback((value:typeof handle.current)=>{handle.current=value;const q=current.current;if(!q.viewpoint&&(q.selected||q.building))value?.focus(q.selected??q.building!);},[]);
 const previousBuilding=useRef(p.building);
 useEffect(()=>{if(p.building&&p.building!==previousBuilding.current)handle.current?.focus(p.building);previousBuilding.current=p.building;},[p.building]);
 const previous=useRef<string|undefined>(p.selected);
 useEffect(()=>{if(p.selected&&p.selected!==previous.current)handle.current?.focus(p.selected);previous.current=p.selected;},[p.selected,model]);
 useEffect(()=>setRelation(undefined),[p.selected]);
 const selectedRelation=model?.links.find(l=>l.id===relation);
 const View=p.view==='3d'?ThreeD:TwoD,galaxy=p.view==='net',height=mobile&&p.selected?Math.max(200,Math.floor(size.height*.42)):size.height;
 return <div className="map-stage" ref={container} data-testid="map-stage" aria-label={`${p.view.toUpperCase()} 실제 관악 캠퍼스 지도. 관계 탐색 자원·근거 ${p.graph.nodes.length}개, 연결 ${p.graph.edges.length}개. 자원 목록과 건물 목록에서도 탐색할 수 있습니다.`}>
  {galaxy?<MapBoundary key="net" onFailure={p.onFallback}><Suspense fallback={<div className="map-loading" role="status">연결망을 준비하고 있습니다…</div>}><Galaxy snapshot={p.snapshot} filters={p.filters} highlighted={p.highlighted} searching={p.searching} selected={p.selected} width={size.width} height={height} reducedMotion={reduced} onResource={id=>p.onResource?.(id)} onReady={onReady} onFailure={p.onFallback}/></Suspense></MapBoundary>:p.campus&&model?<MapBoundary key={p.view} onFailure={p.onFallback}><Suspense fallback={<div className="map-loading" role="status">실제 캠퍼스를 준비하고 있습니다…</div>}><View campus={p.campus} model={model} network={network} ego={ego} layers={layers} onResource={p.onResource} width={size.width} height={height} selectedBuilding={p.building} college={p.college} onCollege={p.onCollege} searching={p.searching} viewpoint={p.viewpoint??homeView} reducedMotion={reduced} onBuilding={p.onBuilding} onRelation={setRelation} onViewpoint={p.onViewpoint} onReady={onReady} onFailure={p.onFallback}/></Suspense></MapBoundary>:<div className="map-loading" role="status">공간 자료 확인 중 · 자원 목록에서 계속 탐색할 수 있습니다.</div>}
  {p.searching&&model&&!galaxy&&p.highlighted.size>0&&<aside className="search-map-summary" aria-label="검색 위치 분포"><div><span className="eyebrow">검색 결과 위치</span><strong>{p.highlighted.size}개 검색 결과 · {resultBuildings.length}개 건물</strong></div><div className="location-distribution" role="img" aria-label={`위치 확인 ${locatedResults}개, 위치 미확인 ${p.highlighted.size-locatedResults}개`}><span style={{width:`${p.highlighted.size?locatedResults/p.highlighted.size*100:0}%`}}/></div><p><i/>위치 확인 {locatedResults}개 <span>· 위치 미확인 {p.highlighted.size-locatedResults}개</span></p><button disabled={!resultBuildings.length} onClick={focusResults}>검색 위치 모아 보기 ↗</button><small>금색 건물은 검색 결과 · 파란 건물은 선택한 장소</small></aside>}
  {network&&!p.searching&&!ego&&!galaxy&&<aside className="network-hud" aria-label="연결망 레이어">
   <div className="hud-title"><span className="eyebrow">지도 위 연결선</span><strong>보고 싶은 연결 고르기</strong></div>
   {layerInfo.map(l=><button key={l.id} className={`layer-chip layer-${l.id}`} aria-pressed={layers.has(l.id)} title={l.hint} onClick={()=>setLayers(prev=>{const next=new Set(prev);if(next.has(l.id))next.delete(l.id);else next.add(l.id);return next;})}><i aria-hidden="true"/>{l.label}<span>{layerCounts[l.id]}</span></button>)}
   <div className="hud-kinds" aria-label="건물 위 기둥 색">{(['researcher','lab','equipment','space'] as const).map(k=><span key={k}><i style={{background:glow[k]}}/>{kindLabels[k]}</span>)}</div>
   <p>막대 = 건물에 있는 자원 수 · 빛나는 선 = 공식 연결</p>
  </aside>}
  {ego&&<aside className="ego-hud" aria-label="선택 자원 연결 요약" style={{['--k' as string]:glow[ego.center.kind]}}><span className="eyebrow">연결 지도</span><strong>{ego.center.name}</strong><p><b>{ego.nodes.filter(n=>n.ring===1).length}</b> 바로 연결 · <b>{ego.nodes.filter(n=>n.ring===2).length}</b> 한 단계 더 · <b>{ego.nodes.filter(n=>n.ring===3).length}</b> 같은 건물</p><small>{ego.buildingId?'떠 있는 점은 실제 건물과 점선으로 이어집니다.':'위치를 아직 확인하지 못해 같은 학과 건물 위에 임시로 띄웠습니다. 실제 위치가 아닙니다.'}</small></aside>}
  {galaxy&&<aside className="network-hud galaxy-hud" aria-label="연결망 보기 안내"><div className="hud-title"><span className="eyebrow">연결망 보기</span><strong>공대 연구 연결망</strong></div><p>점 하나 = 교수·연구실·장비·공간 하나. 빛나는 선 = 공식 연결(지도교수, 장비 설치 장소).</p><div className="hud-kinds">{(['researcher','lab','equipment','space'] as const).map(k=><span key={k}><i style={{background:glow[k]}}/>{kindLabels[k]}</span>)}</div><p>가까이 모인 점은 같은 학과·기관입니다.</p></aside>}
  {!galaxy&&<div className="campus-search"><label className="sr-only" htmlFor="college-select">단과대 건물 배경</label><select id="college-select" value={p.college??''} onChange={e=>{p.onCollege(e.target.value||undefined);if(e.target.value)handle.current?.focus(`college:${e.target.value}`);}}><option value="">관악 전체</option>{model?.colleges.map(c=><option key={c.id} value={c.id}>{c.name} · {c.buildingIds.length}동</option>)}</select><label htmlFor="building-select">건물 선택</label><select id="building-select" value={p.building??''} onChange={e=>{if(e.target.value){p.onBuilding(e.target.value);handle.current?.focus(e.target.value);}}}><option value="">건물번호 · 이름으로 찾기</option>{p.campus?.buildings.filter(b=>b.number&&b.identitySourceIds.length).sort((a,b)=>(a.number??'').localeCompare(b.number??'','ko',{numeric:true})).map(b=><option key={b.id} value={b.id}>{b.number?`${b.number}동 `:''}{b.name}{!b.number&&b.name!=='건물명 확인 필요'?' · 건물번호 확인 필요':''}</option>)}</select></div>}
  {model&&!p.searching&&!galaxy&&<p className="campus-unlocated">위치 확인 필요 {model.unlocated}개 · 목록에서 탐색{p.campus?.resourceVersion!==p.snapshot.manifest.version?' · 공간·연구 배치 버전 대조 필요':''}</p>}
  {model?.links.length&&!galaxy ? <div className="campus-relations" aria-label="지도에 표시한 공식 관계"><span className="campus-relations-title">공식 연결 {model.links.length}</span>{model.links.map(l=>{const edge=p.snapshot.relations.find(e=>e.id===l.id),other=edge&&p.snapshot.resources.find(r=>r.id===(edge.from===p.selected?edge.to:edge.from));return <button key={l.id} onClick={()=>setRelation(l.id)} aria-pressed={l.id===relation}>{other?<b>{other.name.length>22?`${other.name.slice(0,21)}…`:other.name}</b>:null}{l.label}{l.from===l.to?' · 같은 건물':''} ↗</button>;})}</div>:null}
  {selectedRelation&&<aside className="campus-relation-detail" aria-label="선택 관계 근거"><button className="icon-button" aria-label="관계 설명 닫기" onClick={()=>setRelation(undefined)}>×</button><strong>{selectedRelation.label}</strong><p>{selectedRelation.from===selectedRelation.to?'같은 건물에 있는 자원의 확인된 관계입니다.':'공식 출처로 확인한 자원 관계입니다. 건물 사이 길찾기나 이동 경로를 뜻하지 않습니다.'}</p>{p.snapshot.sources.filter(s=>selectedRelation.sourceIds.includes(s.id)).map(s=><a key={s.id} href={s.url} target="_blank" rel="noreferrer">{s.title} ↗</a>)}</aside>}
  <div className="map-controls" aria-label="지도 조작"><button onClick={()=>handle.current?.home()} aria-label="처음 보기">⌂</button><button onClick={()=>handle.current?.zoom(1.3)} aria-label="확대">＋</button><button onClick={()=>handle.current?.zoom(.77)} aria-label="축소">−</button><button disabled={!p.selected&&!p.building} onClick={()=>{const id=p.selected??p.building;if(id)handle.current?.focus(id);}}>선택한 곳 보기</button></div>
 </div>;
}
