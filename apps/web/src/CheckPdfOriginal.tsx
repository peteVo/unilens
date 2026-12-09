import { useEffect, useRef, useState } from "react";
import { readBoundedText } from "../../../packages/core/ndjson";
import type { ManagedIntegrity } from "../../../packages/core/library";
import { useText } from "./text";

const outcomes = {
  verified: "The original matched this revision’s saved size and fingerprint at the time of the check.",
  changed: "The original does not match this revision’s saved size or fingerprint.",
  missing: "No managed original was found for this revision.",
  unreadable: "The managed original could not be read safely.",
  uncertain: "The check was inconclusive. You can check again.",
  unsupported: "An integrity check is not available for this revision or storage type.",
  cancelled: "Check cancelled. No result was recorded.",
} as const;
type Outcome = ManagedIntegrity | "unsupported";

// Mounted only for the selected PDF. No result is saved or shared across revisions.
export function CheckPdfOriginal({revisionId}:{revisionId:string}) {
  const tx=useText(), [state,setState]=useState<Outcome | "cancelled" | "checking" | null>(null);
  const active=useRef<AbortController|null>(null), start=useRef<HTMLButtonElement>(null), cancel=useRef<HTMLButtonElement>(null);
  useEffect(()=>()=>{active.current?.abort();active.current=null;},[]);
  if(!window.uniLensDesktop || location.hostname!=="127.0.0.1" || location.protocol!=="http:" ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(revisionId))return null;

  function finish(op:AbortController,result:Outcome | "cancelled") {
    if(active.current!==op)return;
    active.current=null;
    if(cancel.current && document.activeElement===cancel.current)start.current?.focus();
    setState(result);
  }
  async function check() {
    if(active.current)return;
    const op=new AbortController();active.current=op;setState("checking");
    const signal=AbortSignal.any([op.signal,AbortSignal.timeout(18_000)]);
    try{
      const response=await fetch("/api/library/revisions/"+encodeURIComponent(revisionId)+"/integrity",{
        method:"POST",mode:"same-origin",credentials:"same-origin",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal,
      });
      if(response.status!==200 && response.status!==404)throw Error();
      let body="";await readBoundedText(response,256,signal,chunk=>{body+=chunk;});
      const value=JSON.parse(body);
      if(!value || Object.keys(value).length!==1 || !Object.hasOwn(value,"state") || typeof value.state!=="string" ||
          value.state==="cancelled" || !Object.hasOwn(outcomes,value.state) || (response.status===404 && value.state!=="unsupported"))throw Error();
      finish(op,value.state as Outcome);
    }catch{finish(op,"uncertain");}
  }
  return <div className="library-page-toolbar">
    <button ref={start} type="button" className="secondary" aria-disabled={state==="checking"} onClick={()=>void check()}>{tx("Check original")}</button>
    {state==="checking" && <button ref={cancel} type="button" className="text-button" onClick={()=>{
      const op=active.current;if(op){op.abort();finish(op,"cancelled");}
    }}>{tx("Cancel check")}</button>}
    <span role="status">{state==="checking"?tx("Checking this PDF revision…"):state?tx(outcomes[state]):null}</span>
  </div>;
}
