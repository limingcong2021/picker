import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { app, BrowserWindow, shell, Menu } from "electron";
import { createAppServer, listen } from "./server.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveSiteRoot() {
  const candidates = [
    // 打包后：extraResources 复制到 resources/site
    path.join(process.resourcesPath || "", "site"),
    // 开发时：desktop/../rollcall-upload（含 index.html 选择页 + case/ + genshin/）
    path.join(__dirname, "..", "rollcall-upload"),
    // 退路：仅原神子应用
    path.join(__dirname, "..", "public"),
    path.join(__dirname, "public"),
  ];
  for (const dir of candidates) {
    if (dir && existsSync(path.join(dir, "index.html"))) return dir;
  }
  return candidates[1];
}

let mainWindow = null;
let httpServer = null;

async function createWindow() {
  const root = resolveSiteRoot();
  httpServer = createAppServer({ root });
  const url = await listen(httpServer, 0, "127.0.0.1");

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: "#0b0f17",
    autoHideMenuBar: true,
    title: "祈愿点名",
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  Menu.setApplicationMenu(null);
  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    if (target.startsWith("http://127.0.0.1")) return { action: "allow" };
    shell.openExternal(target).catch(() => {});
    return { action: "deny" };
  });

  await mainWindow.loadURL(url);
}

app.whenReady().then(createWindow).catch((err) => {
  console.error("[rollcall] failed to start", err);
  app.quit();
});

app.on("window-all-closed", () => {
  if (httpServer) {
    try {
      httpServer.close();
    } catch {
      // 忽略
    }
    httpServer = null;
  }
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (!mainWindow) createWindow().catch(() => {});
});

