"use client";
import dynamic from "next/dynamic";
import {useCallback,useEffect,useState,useRef,useMemo,type FormEvent} from "react";
import {io} from "socket.io-client";
import FleetInsights from "./fleet-insights";
import {BrainCircuit,Truck,Activity,MapPinned,Package,Warehouse,Play} from "lucide-react";
import { demoLogin } from "@/lib/auth/demo";
import ThemeToggle from "./theme-toggle";
const FleetMap=dynamic(()=>import("./fleet-map"),{ssr:false});
type Count={status:string;_count:number};
type Data={
  fleets:{id:string;name:string}[];
  agents:{id:string;name:string;status:string;currentLatitude:number|null;currentLongitude:number|null;timestamp?:string;route?:number[];trace?:[number,number][]}[];
  requests:{id:string;deliveryAddress:string|null;storeName:string|null;customerLatitude:number|null;customerLongitude:number|null;status:string;pickupLatitude:number|null;pickupLongitude:number|null}[];
  assignments:{id:string;status:string;requestId:string;agentId:string;distanceKm:number|null}[];
  counts:Count[];requestCounts:Count[];assignmentCounts:Count[];averageKm:number|null;performance:{meanWaitSeconds:number|null;requestsLastMinute:number};
};
async function api(path:string,method="GET",body?:unknown){
  const response=await fetch("/api/v1/"+path,{method,headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},body:JSON.stringify(body)});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error?.message??"Operation failed");
  return result.data;
}
export default function Home(){
  const [view,setView]=useState("Live map");
  const [data,setData]=useState<Data|null>(null),[fleet,setFleet]=useState(""),[message,setMessage]=useState(""),[online,setOnline]=useState(false);
  const [stage,setStage]=useState("");
  const [runs,setRuns]=useState<{id:string;fleetId:string;config:{name:string;agents:number;requestsPerMinute:number};state:string;tick:number}[]|null>(null);
  useEffect(()=>{
    if(view!=="Simulation")return;
    let current=true;
    const load=async()=>{try{const rows=await api("simulations");if(current)setRuns(rows);}catch(error){if(current)setMessage((error as Error).message);}};
    void load();
    const timer=setInterval(load,5000);
    return ()=>{current=false;clearInterval(timer);};
  },[view]);
  const stages:Record<string,string>={PACKING:"Packing",PENDING:"Ready for pickup",ASSIGNING:"Finding rider",ASSIGNED:"Rider assigned",IN_PROGRESS:"Out for delivery",COMPLETED:"Delivered",CANCELLED:"Cancelled"};
  const [account,setAccount]=useState<{role:string;fleets:{id:string;name:string;simulated:boolean}[]}|null>(null);
  const revision=useRef(0);
  const refresh=useCallback(async()=>{
    const request=++revision.current;
    try{
      const profile:{role:string;fleets:{id:string;name:string;simulated:boolean}[]}=await api("auth/me");
      if(request!==revision.current)return;
      setAccount(profile);
      if(!fleet && profile.role!=="admin"){
        if(profile.fleets.length)setFleet(profile.fleets[0].id);
        return;
      }
      const snapshot=await api("overview"+(fleet?"?fleetId="+encodeURIComponent(fleet):""));
      if(request===revision.current)setData(snapshot);}
    catch(error){setMessage((error as Error).message);}
  },[fleet]);
  useEffect(()=>{const first=setTimeout(refresh,0);const timer=setInterval(refresh,5000);return ()=>{clearTimeout(first);clearInterval(timer);};},[refresh]);
  useEffect(()=>{
    if(!fleet)return;
    const socket=io(process.env.NEXT_PUBLIC_GATEWAY_URL??"http://localhost:3001",{withCredentials:true});
    socket.on("connect",()=>{setOnline(true);socket.emit("subscribe",fleet);});
    socket.on("disconnect",()=>setOnline(false));let scheduled:ReturnType<typeof setTimeout>|undefined;
    socket.on("operation",()=>{
      scheduled??=setTimeout(()=>{scheduled=undefined;void refresh();},2500);
    });
    socket.on("locations",(points:{agentId:string;latitude:number;longitude:number;timestamp?:string;route?:number[];trace?:[number,number][]}[])=>{
      const latest=new Map(points.map(point=>[point.agentId,point]));
      setData(current=>current && {...current,agents:current.agents.map(agent=>{
        const point=latest.get(agent.id);
        return point && (!agent.timestamp || !point.timestamp || point.timestamp>agent.timestamp)?{...agent,timestamp:point.timestamp,trace:point.trace,route:point.route,currentLatitude:point.latitude,currentLongitude:point.longitude}:agent;
      })});
    });
    return ()=>{clearTimeout(scheduled);socket.disconnect();};
  },[fleet,refresh]);
  async function operate(path:string,method:string,body:unknown){
    try{const result=await api(path,method,body);if(path==="simulations" && method==="POST"){setFleet(result.fleetId);setView("Live map");}else await refresh();setMessage("Saved");if(path==="simulations")setRuns(await api("simulations"));}
    catch(error){setMessage((error as Error).message);}
  }
  function form(event:FormEvent<HTMLFormElement>){event.preventDefault();return Object.fromEntries(new FormData(event.currentTarget)) as Record<string,string>;}
  const pins=useMemo(()=>!data || view!=="Live map"?[]:[...data.agents.flatMap(a=>a.currentLatitude===null||a.currentLongitude===null?[]:[{id:a.id,name:a.name,status:a.status,route:a.route,trace:a.trace,lat:a.currentLatitude,lng:a.currentLongitude}]),...data.requests.flatMap(r=>{
    if(r.pickupLatitude===null || r.pickupLongitude===null || ["COMPLETED","CANCELLED"].includes(r.status))return [];
    const stops=[{id:r.id,name:(r.storeName??"Local")+" warehouse",status:r.status,lat:r.pickupLatitude,lng:r.pickupLongitude}];
    if(["ASSIGNED","IN_PROGRESS"].includes(r.status) && r.customerLatitude!==null && r.customerLongitude!==null)
      stops.push({id:r.id+"-home",name:r.deliveryAddress??"Customer location",status:"CUSTOMER",lat:r.customerLatitude,lng:r.customerLongitude});
    return stops;
  })],[data,view]);
  if(account && !account.fleets.length && account.role!=="admin")return <main className="console"><header><h1>OpsFleet</h1><ThemeToggle/></header><p>Your account has no assigned fleets.</p></main>;
  if(!data)return <main className="console login"><header><h1><Truck/> OpsFleet</h1><ThemeToggle/></header><h2>Operator sign-in</h2><form onSubmit={e=>void operate("auth/login","POST",form(e))}><input required type="email" name="email" defaultValue={demoLogin.email} placeholder="Email"/><input required type="password" name="password" defaultValue={demoLogin.password} placeholder="Password"/><button>Sign in</button></form><p role="status">{message||"Connecting…"}</p></main>;
  const total=(rows:Count[])=>rows.reduce((n,row)=>n+row._count,0);
  const count=(rows:Count[],status:string)=>rows.find(row=>row.status===status)?._count??0;
  const orders=total(data.requestCounts);
  const completed=count(data.requestCounts,"COMPLETED");
  const activeOrders=count(data.requestCounts,"ASSIGNED")+count(data.requestCounts,"IN_PROGRESS");
  const completionRate=orders ? (100*completed/orders).toFixed(1)+"%" : "—";
  const groups=[
    {title:"Couriers", rows:[
      ["Total couriers",total(data.counts)],
      ["Available",count(data.counts,"AVAILABLE")],
      ["Busy",count(data.counts,"BUSY")],
      ["Offline",count(data.counts,"OFFLINE")]
    ]},
    {title:"Orders", rows:[
      ["Total orders",orders],
      ...Object.entries(stages).map(([status,label])=>[label,count(data.requestCounts,status)])
    ]},
    {title:"Performance", rows:[
      ["Delivered · "+completed+" of "+orders+" orders",completionRate],
      ["Failed rider attempts",count(data.assignmentCounts,"FAILED")],
      ["Orders placed in the last minute",data.performance.requestsLastMinute],
      ["Average time to first assignment",data.performance.meanWaitSeconds===null?"—":data.performance.meanWaitSeconds.toFixed(1)+" s"],
      ["Average straight-line pickup distance per assignment",data.averageKm===null?"—":data.averageKm.toFixed(2)+" km"]
    ]}
  ];
  return <main className="console dispatch-shell"><aside className="workspace-rail"><h1><Truck/> OpsFleet</h1>
    <nav className="workspace-nav" aria-label="Workspace sections">{["Live map","Deliveries","AI insights",...(account?.role!=="observer"?["Fleet setup"]:[]),...(account?.role==="admin"?["Simulation"]:[])].map(section=><button key={section} aria-pressed={view===section} onClick={()=>{setMessage("");setView(section);}}>{section==="Live map"?<MapPinned/>:section==="Deliveries"?<Package/>:section==="AI insights"?<BrainCircuit/>:section==="Fleet setup"?<Warehouse/>:<Play/>}{section}</button>)}</nav><div className="rail-footer"><span><Activity size={15}/> {online?"Live stream":"Polling"}</span><ThemeToggle/></div></aside><div className="workspace-body">
    <div className="fleet-toolbar"><h2>{view==="Live map"?"Fleet operations":view}</h2><select aria-label="Fleet" value={fleet} onChange={e=>setFleet(e.target.value)}>{account?.role==="admin"&&<option value="">All fleets</option>}{[false,true].map(simulated=>{
      const choices=account?.fleets.filter(f=>f.simulated===simulated);
      return choices?.length?<optgroup key={String(simulated)} label={simulated?"Simulation fleets":"Manual fleets"}>{choices.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</optgroup>:null;
    })}</select>{account?.role==="admin" && <button className="danger" disabled={!fleet} title={fleet?"Delete the selected fleet":"Select one fleet to delete"} onClick={async()=>{
      const name=account.fleets.find(item=>item.id===fleet)?.name;
      if(!window.confirm(`Delete ${name}? This permanently removes its agents, requests, assignments and simulation.`))return;
      try {await api("fleets/"+fleet,"DELETE");setFleet("");setMessage("Fleet deleted");}
      catch(error){setMessage((error as Error).message);}
    }}>Delete fleet</button>}</div>

    {view==="Live map" && <>
    <section className="overview-strip" aria-label="Current operations">{[
      ["Available couriers",count(data.counts,"AVAILABLE")],["Pending pickups",count(data.requestCounts,"PENDING")],
      ["Active deliveries",activeOrders],["Completed deliveries",completed],
    ].map(([label,value])=><div key={label}><small>{label}</small><strong>{value}</strong></div>)}</section>
    <div className="map-heading" id="live-map"><h3>Live fleet map</h3><span>Faridabad · Street routes</span></div><FleetMap key={fleet} pins={pins} assignments={data.assignments}/>
    <details className="breakdown">
      <summary>Operational metrics</summary>
      <div className="metric-details">
        {groups.map(group=><section key={group.title}>
          <h3>{group.title}</h3>
          <dl>{group.rows.map(([label,value])=><div key={label}>
            <dt>{label}</dt><dd>{value}</dd>
          </div>)}</dl>
        </section>)}
      </div>
    </details></>}
    <p role="status">{message}</p>
    {view==="AI insights" && <FleetInsights key={fleet} fleetId={fleet}/>}
    {view==="Deliveries" && <section className="order-board">
      <div className="order-tools"><h3>Order queue</h3><select aria-label="Filter orders by stage" value={stage} onChange={e=>setStage(e.target.value)}><option value="">All stages</option>{Object.entries(stages).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
      <div className="order-scroll"><table><thead><tr>{["Order","Store","Stage","Rider","Next action"].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>
      {data.requests.filter(r=>!stage || r.status===stage).map(r=>{
        const assignment=data.assignments.find(a=>a.requestId===r.id && a.status==="ACTIVE");
        const rider=data.agents.find(a=>a.id===assignment?.agentId);
        const update=(status:string)=>operate("requests/"+r.id+"/status","PATCH",{status});
        const finish=(status:string)=>assignment && operate("assignments/"+assignment.id,"PATCH",{status});
        return <tr key={r.id}><td>#{r.id.slice(-8)}</td><td>{r.storeName??"Manual pickup"}</td><td><span className={"stage stage-"+r.status}>{stages[r.status]}</span></td><td>{rider?.name??(assignment?"Assigned":"—")}</td><td>{account?.role!=="observer" && <div className="order-actions">
          {r.status==="PACKING"&&<button onClick={()=>update("PENDING")}>Mark packed</button>}
          {r.status==="PENDING"&&<button onClick={()=>operate("dispatch","POST",{requestId:r.id})}>Assign rider</button>}
          {r.status==="ASSIGNED"&&r.storeName&&<button onClick={()=>update("IN_PROGRESS")}>Confirm pickup</button>}
          {assignment && (!r.storeName || r.status==="IN_PROGRESS")&&<button onClick={()=>finish("COMPLETED")}>Mark delivered</button>}
          {(assignment || r.status==="PACKING")&&<details><summary aria-label="More order actions">More</summary>{assignment&&<button onClick={()=>finish("FAILED")}>Report failure</button>}<button onClick={()=>{if(window.confirm("Cancel this order?")){if(assignment)void finish("CANCELLED");else void update("CANCELLED");}}}>Cancel order</button></details>}
        </div>}</td></tr>;
      })}</tbody></table></div>{!data.requests.some(r=>!stage || r.status===stage)&&<p>No orders in this view.</p>}</section>}{view==="Fleet setup" && account?.role!=="observer"&&<div className="panel-stack task-form"><article><h3>Manual fleet setup</h3><p>Create a fleet here to register couriers and enter pickups yourself.</p>{account?.role==="admin"&&<form onSubmit={e=>void operate("fleets","POST",form(e))}><input name="name" required placeholder="Fleet name"/><button>Create fleet</button></form>}
    {fleet&&<><form onSubmit={e=>{const v=form(e);void operate("agents","POST",{fleetId:fleet,name:v.name,email:v.email,currentLatitude:Number(v.lat),currentLongitude:Number(v.lon)});}}><input required name="name" placeholder="Agent name"/><input required type="email" name="email" placeholder="Agent email"/><Coordinates/><button>Register agent</button></form>
    <form onSubmit={e=>{const v=form(e);void operate("requests","POST",{fleetId:fleet,deliveryAddress:v.address,customerLatitude:Number(v.lat),customerLongitude:Number(v.lon)});}}><label className="scenario-name">Delivery address<input required name="address" maxLength={240} placeholder="House, street and sector"/></label><label>Customer latitude<input name="lat" required type="number" step="any" min="-90" max="90"/></label><label>Customer longitude<input name="lon" required type="number" step="any" min="-180" max="180"/></label><button>Place delivery order</button></form></>}</article></div>}
{view==="Simulation" && account?.role==="admin"&&<div className="simulation-layout panel-stack"><article id="simulation"><h3>Start a simulation</h3><p>Stores pack orders before nearby riders collect them for doorstep delivery.</p><form onSubmit={e=>{const v=form(e);void operate("simulations","POST",{name:v.name,agents:Number(v.agents),requestsPerMinute:Number(v.rate)});}}><label className="scenario-name">Simulation fleet name<input required name="name" placeholder="e.g. Faridabad Express"/></label><label>Riders <input name="agents" type="number" min="1" max="10000" defaultValue="20"/></label><label>Orders per minute <input name="rate" type="number" min="0" defaultValue="12"/></label><button>Start simulation</button></form>
    </article><article><h3>Simulation runs</h3>{runs===null?<p>Loading runs…</p>:!runs.length?<p>Your first run will appear here.</p>:runs.map(run=><div className="run-row" key={run.id}><div><b>{run.config.name}</b><p>{run.config.agents} riders · {run.config.requestsPerMinute} orders/min · {run.state}</p></div><div className="run-actions"><button onClick={()=>{setFleet(run.fleetId);setView("Live map");}}>Open map</button>{(run.state==="running"?["pause","stop"]:run.state==="paused"?["resume","stop"]:["reset"]).map(action=><button key={action} onClick={()=>{if(action!=="reset"||window.confirm("Delete this simulation fleet and its orders?"))void operate("simulations","PATCH",{id:run.id,action});}}>{action}</button>)}</div></div>)}</article></div>}</div></main>;
}
function Coordinates(){return <><input required name="lat" type="number" step="any" min="-90" max="90" placeholder="Latitude"/><input required name="lon" type="number" step="any" min="-180" max="180" placeholder="Longitude"/></>;}
