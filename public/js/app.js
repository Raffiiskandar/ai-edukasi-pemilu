/* ================= GLOBAL ================= */
let isScanning = false
let currentStream = null
let sudahLogin = false

/* ================= CARA DAPAT API KEY GEMINI =================
   1. Buka: https://aistudio.google.com/app/apikey
   2. Login pakai akun Google
   3. Klik "Create API Key"
   4. Copy dan paste di bawah ini
   ============================================================ */
const GEMINI_API_KEY = "AIzaSyCQ6WF3eWxXrRUeP0OlQPnafq4fs1Fg2Tg"

/* ================= LOGIN ================= */
async function login() {

    const nik = document.getElementById("nik").value
    const nama = document.getElementById("nama").value

    try {

        const response = await fetch("user.json")
        const users = await response.json()

        const user = users.find(
            u =>
                u.nik === nik &&
                u.nama.toLowerCase().trim() ===
                nama.toLowerCase().trim()
        )

        if (user) {

            localStorage.setItem("nik", nik)
            alert("Login berhasil ✅")
            window.location = "dashboard.html"

        } else {
            alert("Data tidak cocok ❌")
        }

    } catch (err) {
        console.error(err)
        alert("Gagal membaca user.json")
    }
}

/* ================= AUTO LOGIN ================= */
function autoLogin() {

    if (sudahLogin) return

    const nik = document.getElementById("nik")?.value
    const nama = document.getElementById("nama")?.value

    if (nik?.length === 16 && nama) {
        sudahLogin = true
        console.log("AUTO LOGIN 🔥")
        login()
    }
}

/* ================= BUKA KAMERA BELAKANG ================= */
async function bukaKameraHP(video) {

    const devices = await navigator.mediaDevices.enumerateDevices()
    const cameras = devices.filter(d => d.kind === "videoinput")
    const backCamera = cameras[cameras.length - 1]

    currentStream = await navigator.mediaDevices.getUserMedia({
        video: {
            deviceId: backCamera?.deviceId
                ? { ideal: backCamera.deviceId }
                : undefined,
            facingMode: { ideal: "environment" },
            width: { ideal: 1920 },
            height: { ideal: 1080 }
        },
        audio: false
    })

    video.srcObject = currentStream

    await new Promise(resolve => {
        video.onloadedmetadata = resolve
    })

    await video.play()
}

/* ================= CAPTURE FRAME ================= */
function captureFrame(video) {

    const canvas = document.createElement("canvas")
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight

    const ctx = canvas.getContext("2d")
    ctx.filter = "contrast(150%) brightness(110%)"
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)

    return canvas
}

/* ================= SCAN KTP DENGAN GEMINI (GRATIS) ================= */
async function scanDenganGemini(imageBase64) {

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${GEMINI_API_KEY}`

    const response = await fetch(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            contents: [
                {
                    parts: [
                        {
                            inline_data: {
                                mime_type: "image/jpeg",
                                data: imageBase64
                            }
                        },
                        {
                            text: `Ini adalah foto KTP Indonesia.
Ekstrak NIK dan Nama dari KTP ini.
NIK terdiri dari tepat 16 digit angka.
Nama adalah nama lengkap yang tertulis di KTP.

Balas HANYA dalam format JSON ini, tanpa teks lain, tanpa markdown:
{"nik":"1234567890123456","nama":"NAMA LENGKAP"}`
                        }
                    ]
                }
            ],
            generationConfig: {
                temperature: 0,
                maxOutputTokens: 100
            }
        })
    })

    if (!response.ok) {
        const err = await response.json()
        throw new Error(
            "Gemini API error: " +
            (err.error?.message || response.status)
        )
    }

    const data = await response.json()

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim()

    if (!text) throw new Error("Gemini tidak mengembalikan hasil")

    console.log("Gemini response:", text)

    const cleaned = text.replace(/```json|```/g, "").trim()
    const parsed = JSON.parse(cleaned)

    return {
        nik: parsed.nik?.replace(/\D/g, "").substring(0, 16) || "",
        nama: parsed.nama?.trim() || ""
    }
}

/* ================= SCAN KTP DENGAN TESSERACT (FALLBACK) ================= */
async function scanDenganTesseract(canvas) {

    // Crop area NIK — posisi ~28% dari atas KTP Indonesia
    const scale = 2
    const nikCrop = document.createElement("canvas")
    nikCrop.width = canvas.width * 0.65 * scale
    nikCrop.height = canvas.height * 0.10 * scale

    const nikCtx = nikCrop.getContext("2d")
    nikCtx.scale(scale, scale)
    nikCtx.filter = "contrast(220%) brightness(120%) grayscale(100%)"

    nikCtx.drawImage(
        canvas,
        canvas.width * 0.30,
        canvas.height * 0.28,
        canvas.width * 0.65,
        canvas.height * 0.10,
        0, 0,
        canvas.width * 0.65,
        canvas.height * 0.10
    )

    const nikResult = await Tesseract.recognize(nikCrop, "ind", {
        logger: m => console.log("Tesseract:", m.status),
        workerParams: {
            tessedit_char_whitelist: "0123456789",
            tessedit_pageseg_mode: "7"
        }
    })

    const nik = nikResult.data.text.replace(/\D/g, "").substring(0, 16)
    console.log("NIK Tesseract:", nik)

    return { nik, nama: "" }
}

/* ================= UPDATE STATUS UI ================= */
function setStatus(reader, msg) {
    let p = reader.querySelector(".status-msg")
    if (!p) {
        p = document.createElement("p")
        p.className = "status-msg"
        p.style.textAlign = "center"
        p.style.marginTop = "8px"
        reader.appendChild(p)
    }
    p.textContent = msg
}

/* ================= MAIN SCAN OCR KTP ================= */
async function scanOCR() {

    if (isScanning) {
        alert("Kamera sedang digunakan!")
        return
    }

    const reader = document.getElementById("reader")

    try {

        isScanning = true
        sudahLogin = false

        reader.innerHTML = "<p class='status-msg' style='text-align:center'>📷 Membuka kamera...</p>"

        /* BUAT VIDEO */
        const video = document.createElement("video")
        video.setAttribute("playsinline", true)
        video.style.width = "100%"
        video.style.borderRadius = "10px"
        video.style.display = "block"

        reader.innerHTML = ""
        reader.appendChild(video)

        /* BUKA KAMERA */
        await bukaKameraHP(video)

        /* COUNTDOWN */
        for (let i = 3; i >= 1; i--) {
            setStatus(reader, `📸 Foto dalam ${i} detik... Arahkan kamera ke KTP`)
            await new Promise(r => setTimeout(r, 1000))
        }

        setStatus(reader, "📸 Mengambil foto...")

        /* CAPTURE */
        const canvas = captureFrame(video)

        /* MATIKAN KAMERA */
        currentStream.getTracks().forEach(t => t.stop())
        video.remove()

        const imageBase64 = canvas
            .toDataURL("image/jpeg", 0.95)
            .split(",")[1]

        let nik = ""
        let namaOCR = ""

    /* ===== OCR VIA SERVER ===== */
try {

    setStatus(reader, "🤖 Membaca KTP...");

    const response = await fetch("/api/scan-ktp", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            image: imageBase64
        })
    });

    const data = await response.json();

    if (!data.success) {
        throw new Error(data.message || "OCR gagal");
    }

    const hasil = JSON.parse(
        data.data.content[0].text
    );

    nik = hasil.nik || "";
    namaOCR = hasil.nama || "";

    console.log("NIK:", nik);
    console.log("Nama:", namaOCR);

} catch (err) {

    console.error(err);

    alert(
        "OCR gagal:\n" +
        err.message
    );

    isScanning = false;
    return;
}


        /* ===== VALIDASI NIK ===== */
        if (nik.length !== 16) {
            reader.innerHTML = ""
            alert(
                "NIK gagal terbaca ❌\n\n" +
                "Tips biar berhasil:\n" +
                "• Pencahayaan harus terang\n" +
                "• KTP lurus, tidak miring\n" +
                "• Kamera sejajar & dekat dengan KTP\n" +
                "• Coba lagi!"
            )
            isScanning = false
            return
        }

        /* ===== ISI FIELD NIK ===== */
        document.getElementById("nik").value = nik

       /* ===== AUTO LOGIN ===== */
reader.innerHTML = ""

document.getElementById("nik").value = nik

if (namaOCR) {
    document.getElementById("nama").value = namaOCR
} else {
    document.getElementById("nama").value = "Pengguna Baru"
}

localStorage.setItem("nik", nik)

alert(
    "Login Berhasil ✅\n\n" +
    "NIK : " + nik
)

    window.location = "dashboard.html"
    } catch (err) {

        console.error("SCAN ERROR:", err)
        alert("Gagal scan KTP: " + err.message)
        reader.innerHTML = ""

    } finally {

        isScanning = false

        if (currentStream) {
            currentStream.getTracks().forEach(t => t.stop())
            currentStream = null
        }
    }
}