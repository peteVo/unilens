import { test } from "node:test";
import assert from "node:assert/strict";
import { localActionsRecord } from "../../scripts/record-local-actions-smoke.mjs";
const outcome={observation:"unilens-local-file-actions-v1",locale:"de",
  calendarPreviewNoImport:true,explicitCalendarImport:true,selectedManagedPdfVerified:true};
const pin={repository:"peteVo/unilens",runId:"42",commit:"a".repeat(40),attempt:"1",
  installerSha256:"b".repeat(64),target:"windows-nsis-x64"};
test("publishes only one exact installed local-actions record and package identity",()=>{
  const line=JSON.stringify(outcome);
  assert.deepEqual(localActionsRecord("debug log (discarded)\r\n"+line+"\r\n",pin),{...outcome,...pin});
  for(const log of ["",line+"\n"+line,JSON.stringify({...outcome,selectedManagedPdfVerified:false}),
    JSON.stringify({...outcome,path:"/not-a-public-path"}),"x".repeat(65537)+line])
    assert.throws(()=>localActionsRecord(log,pin));
  for(const change of [{repository:"other/repo"},{runId:"0042"},{attempt:"2"},
    {target:"windows-portable-x64"},{installerSha256:"invalid"}])
    assert.throws(()=>localActionsRecord(line,{...pin,...change}));
});
