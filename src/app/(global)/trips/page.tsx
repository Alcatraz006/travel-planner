import { DraftList } from "@/features/drafts/draft-ui";
import {MyTrips} from "@/features/trips/my-trips";
import {fixture} from "@/server/jobs/fixture";
export default function Page(){return <div className="stack"><DraftList/>{process.env.NODE_ENV==="development"&&process.env.AUTH_MODE==="local-mock"&&<MyTrips baseline={fixture().input}/>}</div>;}
