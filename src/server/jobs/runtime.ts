import {MockPointProvider,MockRouteProvider} from "../providers/routes";
import {localSocket,PostgresApiStore,PostgresWorkerStore,PostgresMockQuotaLedger} from "./postgres";
export function fixtureConfiguration(){
  if(process.env.NODE_ENV!=="development"||process.env.GENERATION_MODE!=="local-fixture"||process.env.ROUTE_PROVIDER!=="mock"||process.env.AUTH_MODE!=="local-mock")return null;
  try{
    const origin=process.env.APP_BASE_URL??"",url=new URL(origin);
    if(!["http:","https:"].includes(url.protocol)||!["localhost","127.0.0.1","[::1]"].includes(url.hostname)||url.origin!==origin)return null;
    return localSocket(process.env.GENERATION_DB_SOCKET??"",Number(process.env.GENERATION_DB_PORT));
  }catch{return null;}
}
export function configuredGenerationStore(){const c=fixtureConfiguration();return c?new PostgresApiStore(c):null;}
export function configuredWorker(){const c=fixtureConfiguration();return c?new PostgresWorkerStore(c):null;}
export function configuredMockProviders(){const c=fixtureConfiguration();return c?{points:new MockPointProvider(),routes:new MockRouteProvider(digest=>new PostgresMockQuotaLedger(c,digest))}:null;}
