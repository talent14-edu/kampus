/**
 * Öğrenci İlerlemesi (Karne) Kalıcılığı
 * Faz 0'da bu cihazın tarayıcısında saklanır. Gizli pencerede veya site verisi
 * engellendiğinde okuma/yazma sessizce atlanır, oyun sıfırdan başlar.
 */

const VERSION = 1;

export class ProgressStore {
  constructor(studentNo) {
    // AI verisiyle açılan oyunlarda karne konuya özel (data.js __OYUN_ETIKET koyar)
    const etiket = window.__OYUN_ETIKET ? `:${window.__OYUN_ETIKET}` : '';
    this.key = `aila-kampus:ilerleme:${studentNo}${etiket}`;
  }

  load() {
    try {
      const raw = window.localStorage.getItem(this.key);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return data?.surum === VERSION ? data : null;
    } catch {
      return null;
    }
  }

  save(state) {
    try {
      window.localStorage.setItem(this.key, JSON.stringify({ surum: VERSION, ...state }));
      return true;
    } catch {
      return false;
    }
  }

  clear() {
    try {
      window.localStorage.removeItem(this.key);
    } catch {
      /* depolama erişilemiyor, silinecek bir şey de yok */
    }
  }
}
