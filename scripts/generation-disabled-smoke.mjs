const base=process.env.APP_BASE_URL;
if(!base||!base.startsWith("http://127.0.0.1:"))throw Error("Loopback required");
const id="50000000-0000-4000-8000-000000000001";
for(const [method,path] of [["POST","/generations"],["GET","/generations/"+id],["POST","/generations/"+id+"/cancel"]]){
  const r=await fetch(base+"/api/v1"+path,{method});
  const body=await r.json();
  if(r.status!==503||body.error?.code!=="SERVICE_UNAVAILABLE"||r.headers.get("cache-control")!=="no-store")throw Error("Generation disabled guard failed");
}
console.log("Generation endpoints disabled by default (3/3 HTTP 503)");
