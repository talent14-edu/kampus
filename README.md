# AI-LA Kampüs · 3D okul oyun motoru

Canlı: https://talent14-edu.github.io/kampus/

## AI-LA kurum aracıyla kullanım
Kurum aracı yalnızca küçük bir JSON üretir. Konu 4 alt başlığa bölünür, her biri bir sınıf olur
(101-104). Tahta, kapı tabelası, masa yazısı, ders programı ve öğretmen konuşmaları bu veriden gelir.

```html
<!doctype html><html lang="tr"><meta charset="utf-8">
<script type="application/json" id="oyun">
{"baslik":"Osmanlı Kuruluş Dönemi","odalar":[
 {"ad":"Beylikten Devlete","ikon":"🏰","konu":"Osman Bey ve Söğüt",
  "sorular":[{"s":"Osmanlı'nın ilk merkezi?","c":["Bursa","Söğüt","Edirne","İznik"],"d":1,"a":"Açıklama","i":"İpucu"}]}]}
</script>
<script src="https://talent14-edu.github.io/kampus/boot.js"></script></html>
```
Kurallar: `odalar` 1-4; `ad` ≤ 24, `ikon` tek emoji; soru `s` ≤ 110, `c` 4 şık ≤ 40, `d` 0-3, `a` ≤ 140, `i` ≤ 100.
Veri yoksa oyun `data/*.json` örnek içeriğiyle açılır. Karne konuya özel saklanır.

---

# AI-LA Kampüs

AI-LA eğitim altyapısının öğrenciye dönük 3B okul simülasyonu. Öğretmen onaylı sorular sınıf tahtalarına düşer, haftalık görevler koridordaki panoda durur, karne tarayıcıda saklanır.

Canlı: https://erhan3861.github.io/ai-kampus/

Three.js ile yazılmış, derleme adımı olmayan statik bir uygulamadır. Temel alınan oyun: [denizyasirozdemir-web/Three.js_pro](https://github.com/denizyasirozdemir-web/Three.js_pro).

## Neler var

- **Sınıf tahtaları:** Bugünün dersi, aktif soru, kaynak ve onaylayan öğretmen etiketi
- **Quiz:** Havuzdan rastgele sorular, karışık şıklar; yanlışta AI-LA Rehber ipucu verir, ikinci denemede yarım puan
- **Haftalık görev panosu:** TYMM görevleri, kriter kriter değerlendirme ve öğretmen notu
- **AI-LA Rehber:** Girişte kampüsü tanıtan maskot
- **Basketbol:** Güç göstergesiyle zamanlamalı atış, panya/çember fiziği, 2 ve 3 sayı, seri ve rekor
- **Karne:** Notlar, ipucu sayısı ve kıyafet seçimi `localStorage`'da kalıcı

## Çalıştırma

ES modülleri ve `fetch` kullanıldığı için dosyaya çift tıklayarak değil, bir web sunucusu üzerinden açılmalıdır:

```bash
python -m http.server 8000
# http://localhost:8000
```

## İçeriği değiştirme

Kod değiştirmeden `data/` altındaki dosyalar düzenlenir:

| Dosya | İçerik |
|---|---|
| `data/kurum.json` | Okul adı, logo, kurum rengi, öğrenci, ders programı |
| `data/sorular.json` | Ders başına soru havuzu, ipuçları, onay durumu |
| `data/gorevler.json` | Haftalık görevler ve kriterleri |

Onay durumu `onaylandi` olmayan soru tahtaya çıkmaz.

> Bu sürüm Faz 0 demosudur: sorular ve görevler örnek veridir. Sonraki fazda içerik AI-LA hesabından gelecek.

## Kontroller

`WASD` yürü · `Shift` koş · `Boşluk` zıpla · `E` etkileşim (baskette basılı tut) · `Q` topu bırak · `C` otur/kalk · fare kamera. Mobilde sanal joystick ve dokunmatik butonlar açılır.
