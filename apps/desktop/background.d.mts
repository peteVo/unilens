import type { createBackup } from "../../scripts/backup";
export function startDesktopBackups(options: {
  db: { prepare(query:string): { first():Promise<unknown> } };
  database:string; directory:string; secrets:Parameters<typeof createBackup>[2];
  createBackup:(...args:Parameters<typeof createBackup>)=>Promise<unknown>;
  managedFilesDir?:string; now?:()=>number;
}): {
  check(force?:boolean):Promise<boolean>;
  stop():Promise<void>;
  status():{
    desktop:true; heartbeat:string; last_check:null; check_failed:false; backup_failed:boolean;
    last_backup:string|null; last_daily_backup:string|null; last_manual_backup:string|null;
  };
};
