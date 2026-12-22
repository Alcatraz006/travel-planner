import assert from "node:assert/strict";
import {PostgresMockQuotaLedger,localSocket} from "../../../src/server/jobs/postgres";
import {simulateMatrix} from "../../../src/server/quota/mock-ledger";
const cfg=localSocket(process.env.PGHOST??"",Number(process.env.PGPORT));
const ledger=new PostgresMockQuotaLedger(cfg,process.env.TRAVEL_PLANNER_TEST_BOUND_QUOTA==="1"?"ab".repeat(32):undefined);
const result=simulateMatrix(ledger,{jobId:"b1000000-0000-4000-8000-000000000007",fence:"1",batch:0,origins:1,destinations:1},["ok"]);
assert.deepEqual(result,{kind:"ok",attempts:1});
console.log("Actual mock quota socket adapter reserve/dispatch/settle passed");
