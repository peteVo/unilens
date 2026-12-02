import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { folderInput } from "./material-folders";

const configInput = z.object({
  user_id: z.string().uuid(),
  material_folders: z.array(folderInput).max(50).default([]),
});

export function protectLocalDirectory(directory: string) {
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const entry = fs.lstatSync(directory);
  if (!entry.isDirectory()) throw new Error("Choose a local runtime directory");
  if (process.platform !== "win32" && (entry.mode & 0o777) !== 0o700)
    fs.chmodSync(directory, 0o700);
}

export function loadLocalConfig(file: string) {
  return configInput.parse(JSON.parse(fs.readFileSync(file, "utf8")));
}

export function writeLocalFolderConfig(
  file: string,
  config: z.infer<typeof configInput>,
) {
  const directory = fs.mkdtempSync(path.join(path.dirname(file), ".config-"));
  const temporary = path.join(directory, "config.json");
  try {
    fs.writeFileSync(temporary, JSON.stringify(configInput.parse(config)), {
      mode: 0o600,
    });
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

export function configureLocalAccount(
  file: string,
  databasePath: string,
  input: string | undefined,
) {
  const email = z.email().max(200).safeParse(input?.trim().toLowerCase());
  if (!email.success) throw new Error("Supply the existing UniLens account email");
  const database = new DatabaseSync(databasePath, {
    readOnly: true,
    timeout: 5000,
  });
  let userId: string;
  try {
    const user = database
      .prepare("SELECT id FROM users WHERE email = ?")
      .get(email.data);
    if (!user) throw new Error("No matching account in this local checkout");
    userId = z.string().uuid().parse(user.id);
  } finally {
    database.close();
  }

  const parent = path.dirname(file);
  protectLocalDirectory(parent);
  const directory = fs.mkdtempSync(path.join(parent, ".configure-"));
  try {
    const temporary = path.join(directory, "config.json");
    fs.writeFileSync(temporary, JSON.stringify({ user_id: userId }), {
      mode: 0o600,
    });
    try {
      // Publish a complete file while refusing to replace an existing config.
      fs.linkSync(temporary, file);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (loadLocalConfig(file).user_id !== userId)
        throw new Error("The local runner already has a different account configured");
      return false;
    }
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}
