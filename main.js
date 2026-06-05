const { app, BrowserWindow, session } = require("electron")

// 🔥 FIX GPU (WAJIB)
app.disableHardwareAcceleration()

// 🔥 FIX MEDIA (WAJIB)
app.commandLine.appendSwitch('use-fake-ui-for-media-stream')
app.commandLine.appendSwitch(
  'unsafely-treat-insecure-origin-as-secure',
  'http://localhost:3000'
)

// ❗ JANGAN tambahin flag aneh lain
// ❌ disable-gpu
// ❌ disable-software-rasterizer
// ❌ disable-gpu-compositing

function createWindow(){
   const win = new BrowserWindow({
  width: 800,
  height: 600,
  webPreferences: {
    nodeIntegration: true,
    contextIsolation: false,
    webSecurity: false,
    media: true // 🔥 WAJIB
  }
})
    win.webContents.openDevTools()
    win.loadURL("http://localhost:3000")
}

app.whenReady().then(() => {

    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
        callback(true) // allow semua biar kamera gak ditolak
    })

    createWindow()
})

app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit()
})