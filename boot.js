/*!
 * AI-LA oyun motoru yükleyicisi (boot.js)
 *
 * AI'nin ürettiği ince HTML yalnızca şunu içerir:
 *   <script type="application/json" id="oyun">{ ...veri... }</script>
 *   <script src="https://<pages>/<motor>/boot.js"></script>
 *
 * Bu dosya, kendisiyle aynı klasördeki index.html'i (asıl oyun) çeker,
 * başına <base> ve window.OYUN_VERISI ekleyip sayfanın yerine yazar.
 * Böylece oyunun bütün JS/CSS/görsel dosyaları motorun adresinden gelir;
 * sayfa iframe srcdoc, blob: veya başka bir alan adında da çalışır.
 * Motorlar ayrıca veri olmadan da (kendi varsayılan içerikleriyle) açılır.
 */
(function () {
  var script = document.currentScript;
  var BASE = script.src.replace(/[?#].*$/, "").replace(/[^/]*$/, "");

  function hata(mesaj) {
    document.body.innerHTML =
      '<div style="font:600 18px system-ui,sans-serif;color:#7a1020;background:#fff3f3;' +
      'border:2px solid #f2b8bf;border-radius:14px;padding:20px 24px;margin:40px auto;max-width:640px">' +
      "Oyun açılamadı: " + mesaj + "</div>";
  }

  var veri = {};
  var el = document.getElementById("oyun");
  if (el) {
    try {
      veri = JSON.parse(el.textContent);
    } catch (e) {
      // Bozuk JSON'da oyunu varsayılan içerikle açmak yerine hatayı göster:
      // öğretmen yanlış içeriğin oynandığını fark etmeyebilir.
      hata("oyun verisi geçerli bir JSON değil (" + e.message + ").");
      return;
    }
  }

  // "</script>" gibi dizilerin üretilen <script> bloğunu kırmaması için
  var guvenli = JSON.stringify(veri)
    .replace(/</g, "\\u003c")
    .replace(new RegExp(String.fromCharCode(0x2028), "g"), "\\u2028")
    .replace(new RegExp(String.fromCharCode(0x2029), "g"), "\\u2029");

  fetch(BASE + "index.html", { cache: "no-cache" })
    .then(function (r) {
      if (!r.ok) throw new Error("motor sayfası alınamadı (HTTP " + r.status + ")");
      return r.text();
    })
    .then(function (html) {
      var ek =
        '<base href="' + BASE + '">' +
        "<script>window.OYUN_VERISI=" + guvenli + ";<\/script>";
      html = /<head[^>]*>/i.test(html)
        ? html.replace(/<head[^>]*>/i, function (m) { return m + ek; })
        : ek + html;
      document.open();
      document.write(html);
      document.close();
    })
    .catch(function (e) { hata(e.message); });
})();
