const { setDefaultResultOrder } = require('dns');
setDefaultResultOrder('ipv6first');

const express = require('express');
const path = require('path');
const fs = require('fs');
const axios = require('axios');
const app = express();
const PORT = process.env.PORT || 3000;
require('dotenv').config();
const GROQ_KEY = process.env.GROQ_KEY;

app.use(express.json({ limit: '10mb' }));
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  next();
});
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/database', express.static(path.join(__dirname, 'database')));

function loadUsers() {
  const dbPath = path.join(__dirname, 'database', 'user.json');
  if (!fs.existsSync(dbPath)) throw new Error('database/user.json tidak ditemukan');
  const raw = fs.readFileSync(dbPath, 'utf-8');
  const data = JSON.parse(raw);
  return Array.isArray(data) ? data : (data.users || []);
}

app.get('/api/users', (req, res) => {
  try {
    const users = loadUsers();
    const safe = users.map(u => ({
      nik: u.nik ? String(u.nik).substring(0, 6) + '**********' : null,
      name: u.name || u.nama || '-',
      city: u.city || '-',
      province: u.province || '-',
      role: u.role || '-'
    }));
    res.json({ success: true, count: safe.length, users: safe });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Gagal membaca database: ' + err.message });
  }
});

app.post('/api/login', (req, res) => {
  const { nik } = req.body;
  if (!nik || !/^\d{16}$/.test(String(nik))) {
    return res.status(400).json({ success: false, message: 'NIK tidak valid (harus 16 digit angka)' });
  }
  try {
    const users = loadUsers();
    const user = users.find(u => String(u.nik).trim() === String(nik).trim());
    if (!user) return res.status(404).json({ success: false, message: 'NIK tidak ditemukan dalam database' });
    res.json({
      success: true, method: 'manual',
      user: {
        name: user.name || user.nama, nik: user.nik,
        dob: user.dob || null, gender: user.gender || null,
        city: user.city || null, province: user.province || null,
        role: user.role || 'pemilih', registered: user.registered || null
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error: ' + err.message });
  }
});

app.post('/api/login/ocr', (req, res) => {
  const { text } = req.body;
  if (!text) return res.status(400).json({ success: false, message: 'Hasil OCR kosong' });
  try {
    const nikMatch = String(text).replace(/\s/g, '').match(/\d{16}/);
    const nik = nikMatch ? nikMatch[0] : null;
    if (!nik) return res.status(400).json({ success: false, message: 'NIK tidak terdeteksi dari foto KTP' });
    const users = loadUsers();
    const user = users.find(u => String(u.nik).trim() === nik.trim());
    if (!user) return res.status(404).json({ success: false, message: 'NIK tidak ditemukan di database', nik });
    res.json({
      success: true, method: 'ocr', nik,
      user: {
        name: user.name || user.nama, nik: user.nik,
        dob: user.dob || null, gender: user.gender || null,
        city: user.city || null, province: user.province || null,
        role: user.role || 'pemilih', registered: user.registered || null
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error: ' + err.message });
  }
});

app.post('/api/scan-ktp', async (req, res) => {
  const { image } = req.body;
  if (!image) return res.status(400).json({ success: false, message: 'Gambar kosong' });
  try {
    const FormData = require('form-data');
    const form = new FormData();
    const buffer = Buffer.from(image, 'base64');
    form.append('file', buffer, { filename: 'ktp.jpg', contentType: 'image/jpeg' });
    const response = await axios.post(
      'http://localhost:5000/scan-ktp',
      form,
      { headers: { ...form.getHeaders() } }
    );
    const nik = response.data?.nik || '';
    const nama = response.data?.nama || '';
    res.json({ success: true, data: { content: [{ text: JSON.stringify({ nik, nama }) }] } });
  } catch (err) {
    console.error(err.response?.data || err.message);
    res.status(500).json({ success: false, message: 'Gagal scan KTP' });
  }
});

app.post('/api/ai-chat', async (req, res) => {
  const { history } = req.body;
  if (!history || !history.length) return res.status(400).json({ success: false, message: 'History kosong' });
  try {
    const messages = [
      {
        role: 'system',
        content: 'Kamu adalah Sayaka AI, asisten edukasi pemilu dari KPU Indonesia. Jawab pertanyaan seputar KPU, pemilu, pilkada, demokrasi, dan hak pilih dengan bahasa yang mudah dipahami. Gunakan format yang rapi dengan poin-poin jika perlu. Jika ditanya di luar topik pemilu/KPU, tolak dengan sopan dan arahkan kembali ke topik pemilu. Jawab dalam Bahasa Indonesia.'
      },
      ...history.map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }))
    ];
    const response = await axios.post(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        model: 'llama-3.3-70b-versatile',
        messages,
        max_tokens: 1024,
        temperature: 0.7
      },
      {
        headers: {
          'Authorization': `Bearer ${GROQ_KEY}`,
          'Content-Type': 'application/json'
        }
      }
    );
    const reply = response.data.choices[0].message.content;
    res.json({ success: true, reply });
  } catch (err) {
    console.error(err.response?.data || err.message);
    res.status(500).json({ success: false, message: 'AI gagal merespons' });
  }
});

app.get('/', (req, res) => {
  const indexPath = path.join(__dirname, 'public', 'index.html');
  const loginPath = path.join(__dirname, 'public', 'login.html');
  if (fs.existsSync(indexPath)) return res.sendFile(indexPath);
  if (fs.existsSync(loginPath)) return res.sendFile(loginPath);
  res.send('<h2>Server berjalan ✅</h2><ul><li><a href="/login.html">Login</a></li></ul>');
});

app.listen(PORT, () => {
  console.log(`✅ Server jalan: http://localhost:${PORT}`);
});