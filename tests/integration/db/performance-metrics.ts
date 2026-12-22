export function p95(samples:readonly number[]):number {
 if(!samples.length||samples.some(n=>!Number.isFinite(n)||n<0))throw Error("Invalid samples");
 return [...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1];
}
export function passes(results:readonly {ms:number;ok:boolean}[],limit:number):boolean {
 return results.length>0 && results.filter(r=>r.ok).length/results.length>=.95 && p95(results.map(r=>r.ms))<=limit;
}
export async function lanes<T>(count:number,concurrency:number,action:(i:number)=>Promise<T>):Promise<T[]> {
 if(!Number.isInteger(count)||!Number.isInteger(concurrency)||count<1||concurrency<1)throw Error("Invalid load");
 const results:T[]=Array(count);let cursor=0;
 await Promise.all(Array.from({length:Math.min(count,concurrency)},async()=>{while(cursor<count){const i=cursor++;results[i]=await action(i);}}));
 return results;
}
