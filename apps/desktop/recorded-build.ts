import { lstatSync, readFileSync } from "node:fs";
import path from "node:path";
import { packageMetadata, recordedBuild } from "../../packages/core/build-identity";

// Called only by the existing own-frame diagnostics bridge. No renderer-supplied paths,
// env fallback, installed filename heuristics or sidecar files. Electron's fs supports ASAR.
export function readPackagedBuild(packaged:boolean, resources:string, appVersion:string) {
  if (!packaged || !path.isAbsolute(resources)) return null;
  try {
    const file = path.join(resources,"app.asar","package.json");
    const st = lstatSync(file);
    if (!st.isFile() || st.size <= 0 || st.size > 64*1024) return null;
    const raw = readFileSync(file);
    if (raw.length !== st.size) return null;
    const pkg = packageMetadata(raw);
    return pkg?.version === appVersion ? recordedBuild(pkg.unilensBuild,appVersion) : null;
  } catch { return null; }
}
