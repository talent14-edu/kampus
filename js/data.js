/**
 * Kampüs Verisi Yükleyici
 * Kurum ayarları, soru havuzu ve haftalık görevler data/ klasöründen okunur.
 * Faz 1'de bu modülün yerini AI-LA'ya bağlanan adaptör alacak; oyunun geri kalanı
 * yalnızca buradan dönen nesneyi tanır.
 */

async function fetchJSON(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path} okunamadı (HTTP ${res.status})`);
  try {
    return await res.json();
  } catch (err) {
    throw new Error(`${path} geçerli bir JSON değil: ${err.message}`);
  }
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    // Oyun boot.js ile başka bir alan adından açıldığında logo canvas'ı
    // "tainted" yapmasın (GitHub Pages CORS başlığı verir)
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    // Logo yüklenemezse oyun durmasın; çizimler logosuz devam eder
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// Onaylanmamış soru tahtaya çıkmaz ("kurallı kullanım")
function filterApproved(questionBank) {
  const skipped = [];
  for (const [key, lesson] of Object.entries(questionBank.dersler)) {
    lesson.key = key;
    lesson.sorular = lesson.sorular.filter(q => {
      const ok = q.onay?.durum === 'onaylandi'
        && Array.isArray(q.opts) && q.opts.length >= 2
        && Number.isInteger(q.ans) && q.ans >= 0 && q.ans < q.opts.length;
      if (!ok) skipped.push(q.id || '(id yok)');
      return ok;
    });
  }
  if (skipped.length) {
    console.warn(`[AI-LA Kampüs] Onaysız veya hatalı ${skipped.length} soru atlandı:`, skipped);
  }
  return questionBank;
}

// Canvas çizimleri web fontları hazır olmadan başlarsa sistem fontuna düşer
async function waitForFonts(timeoutMs = 2500) {
  if (!document.fonts?.load) return;
  const loads = Promise.all([
    document.fonts.load('600 40px Poppins'),
    document.fonts.load('700 40px Poppins'),
    document.fonts.load('500 20px Inter')
  ]);
  await Promise.race([loads, new Promise(r => setTimeout(r, timeoutMs))]).catch(() => {});
}

/*
 * AI verisi (boot.js -> window.OYUN_VERISI) — "okul quiz" şeması:
 * {
 *   "baslik": "Osmanlı Kuruluş Dönemi",
 *   "odalar": [                                   // 1-4 oda, sırayla 101-104'e yerleşir
 *     { "ad": "Beylikten Devlete", "ikon": "🏰", "konu": "Osman Bey ve Söğüt",
 *       "sorular": [ { "s": "...", "c": ["A","B","C","D"], "d": 1, "a": "açıklama", "i": "ipucu" } ] }
 *   ]
 * }
 * Okul binası, sınıflar ve dekor aynı kalır; yalnızca tahtalar, masa yazıları,
 * ders programı ve öğretmen konuşmaları bu veriden gelir.
 */
const ODA_ANAHTARLARI = ['math', 'science', 'coding', 'history'];
const ODA_SAATLERI = ['09:00', '10:15', '12:45', '14:00'];

function kisaHash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function aiVerisiniUygula(V, kurum, sorular) {
  const odalar = (Array.isArray(V.odalar) ? V.odalar : []).slice(0, ODA_ANAHTARLARI.length);
  if (!odalar.length) return;

  if (V.baslik) kurum.kampusAdi = V.baslik;
  // Karne bu konuya özel saklansın: başka konudaki notlar karışmasın
  window.__OYUN_ETIKET = kisaHash(JSON.stringify(V));

  const program = [];
  odalar.forEach((oda, i) => {
    const key = ODA_ANAHTARLARI[i];
    const no = String(101 + i);
    const ders = sorular.dersler[key];
    const ad = (oda.ad || `Oda ${no}`).trim();
    const yeni = (oda.sorular || []).map((q, j) => ({
      id: `${key}-ai-${j + 1}`,
      q: q.s ?? q.q,
      opts: q.c ?? q.opts,
      ans: Number(q.d ?? q.ans),
      exp: q.a ?? q.exp ?? '',
      ipucu: q.i ?? q.ipucu ?? '',
      konu: oda.konu || ad,
      kaynak: 'AI-LA öğretmen içeriği',
      // AI-LA'da öğretmen üretimi onaylayıp yayınladığı için onaylı sayılır
      onay: { durum: 'onaylandi', ogretmen: 'Öğretmen' }
    }));
    Object.assign(ders, {
      ad,
      raporAdi: ad,
      oda: no,
      baslik: `${ad} (${no})`,
      altBaslik: V.baslik || 'Soru Çözümü',
      ikon: oda.ikon || '📘',
      konu: oda.konu || V.baslik || ad,
      soruSayisi: Math.min(Math.max(yeni.length, 1), 5),
      sorular: yeni
    });
    program.push({ saat: ODA_SAATLERI[i], ad: `${i + 1}. Ders: ${ad} (Oda ${no})`, gorev: `${ad} sınıfına (${no}) git ve derse katıl`, tur: key });
    if (i === 1) program.push({ saat: '11:30', ad: 'Teneffüs: Kantin & Bahçe', gorev: 'Bahçede basket at veya koridorda dolaş', tur: 'recess' });
  });

  // Veride olmayan odalar boş kalır (tahta "henüz soru yok" der)
  ODA_ANAHTARLARI.slice(odalar.length).forEach(key => { sorular.dersler[key].sorular = []; });
  program.push({ saat: '15:15', ad: 'Günün Sonu: Serbest Zaman', gorev: 'Karne butonuna basarak notlarını incele!', tur: 'free' });
  kurum.dersProgrami = program;
}

export async function loadCampusData() {
  const [kurum, sorular, gorevler] = await Promise.all([
    fetchJSON('./data/kurum.json'),
    fetchJSON('./data/sorular.json'),
    fetchJSON('./data/gorevler.json')
  ]);

  if (window.OYUN_VERISI) aiVerisiniUygula(window.OYUN_VERISI, kurum, sorular);

  const [mark, logo] = await Promise.all([
    loadImage(kurum.okul.logo || 'assets/aila/aila_mark.png'),
    loadImage('assets/aila/aila_logo.png'),
    waitForFonts()
  ]);

  return {
    kurum,
    lessons: filterApproved(sorular).dersler,
    tasks: gorevler,
    images: { mark, logo }
  };
}
