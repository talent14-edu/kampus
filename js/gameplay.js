import { soundEngine } from './audio.js';
import { ProgressStore } from './storage.js';
import { BasketballGame } from './basketball.js';

/**
 * Oyun Mekanikleri, Dersler, Karne ve Etkileşim Yöneticisi
 */

const LETTERS = ['A', 'B', 'C', 'D'];

// Rehberin kampüsü tanıttığı sayfalar
const GUIDE_PAGES = [
  {
    title: 'Merhaba, ben AI-LA!',
    text: 'Bu kampüste dersler, sorular ve görevler öğretmenlerinin AI-LA\'da hazırlayıp onayladığı içerikten gelir. Onaylanmamış hiçbir soru tahtaya çıkmaz.'
  },
  {
    title: 'Tahtalara bak',
    text: 'Her sınıfın tahtasında bugünün dersi yazar. Sıraya yaklaş ve [E] ile derse başla. Yanlış cevap verirsen sana ipucu veririm; ikinci denemede doğru bulursan yarım puan alırsın.'
  },
  {
    title: 'Koridordaki görev panosu',
    text: 'Haftalık TYMM görevlerin koridorda, 104\'ün kapısının yanındaki panoda. Hangi görevin yapılacağını, hangisinin öğretmende olduğunu ve yapay zekânın kriterleri nasıl okuduğunu orada görürsün.'
  },
  {
    title: 'Karnen kaybolmaz',
    text: 'Notların ve kıyafet seçimlerin bu cihazda saklanır. Zil çalınca görev çubuğu seni sıradaki derse yönlendirir. Bu bir Faz 0 demosu: sorular ve görevler örnek veridir.'
  }
];

function shuffle(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function hexToNumber(hex) {
  return parseInt(String(hex).replace('#', ''), 16);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function letterGradeFor(scorePct) {
  if (scorePct >= 90) return 'A+';
  if (scorePct >= 70) return 'A';
  if (scorePct >= 50) return 'B';
  return 'C';
}

export class GameplayManager {
  constructor(school, player, data) {
    this.school = school;
    this.player = player;
    this.data = data;
    this.lessons = data.lessons;

    const { kurum } = data;

    // Öğrenci Durumu & Karne Verileri
    this.studentData = {
      name: kurum.ogrenci.ad,
      number: kurum.ogrenci.no,
      class: kurum.ogrenci.sinif,
      energy: 100,
      grades: Object.fromEntries(Object.keys(this.lessons).map(key => [key, null]))
    };

    // Okul Zamanı ve Ders Takvimi
    this.periods = kurum.dersProgrami.map(p => ({
      time: p.saat,
      name: p.ad,
      quest: p.gorev,
      type: p.tur
    }));
    this.currentPeriodIndex = 0;

    // Dolap renkleri (ilk seçenekler varsayılan)
    this.blazerColors = [
      { hex: hexToNumber(kurum.okul.kurumRengi), bg: kurum.okul.kurumRengi, name: 'Kurum Rengi' },
      { hex: 0x1e3a8a, bg: '#1e3a8a', name: 'Klasik Lacivert' },
      { hex: 0x5f69b0, bg: '#5f69b0', name: 'AI-LA İndigo' },
      { hex: 0x065f46, bg: '#065f46', name: 'Zümrüt Yeşil' },
      { hex: 0x0f172a, bg: '#0f172a', name: 'Gece Siyahı' }
    ];
    this.backpackColors = [
      { hex: 0x4283c3, bg: '#4283c3', name: 'AI-LA Mavisi' },
      { hex: 0x9cd3f2, bg: '#9cd3f2', name: 'Gök Mavisi' },
      { hex: 0xa855f7, bg: '#a855f7', name: 'Mor Neon' },
      { hex: 0xef4444, bg: '#ef4444', name: 'Alev Kırmızı' },
      { hex: 0x1e293b, bg: '#1e293b', name: 'Koyu Gri' }
    ];
    this.customization = {
      blazerColor: this.blazerColors[0].hex,
      backpackColor: this.backpackColors[0].hex
    };

    // Kalıcı ilerleme
    this.store = new ProgressStore(this.studentData.number);
    this.restoreProgress();

    // Aktif Quiz Durumu
    this.activeQuiz = null;
    this.currentQuestionIdx = 0;
    this.attempt = null;
    this.guidePage = 0;

    this.initDOM();
    this.applyBranding();
    this.updateHUD();
    this.initMinimap();

    // Basketbol mini oyunu (rekor seri kalıcı)
    this.basketball = new BasketballGame({
      court: school.basketballCourt,
      player,
      gameplay: this,
      saved: this.savedBasket
    });
  }

  /**
   * KALICILIK
   */
  restoreProgress() {
    const saved = this.store.load();
    this.savedBasket = saved?.basket ?? null;
    if (saved) {
      for (const key of Object.keys(this.studentData.grades)) {
        const g = saved.grades?.[key];
        if (g && Number.isFinite(g.score)) this.studentData.grades[key] = g;
      }
      if (Number.isInteger(saved.currentPeriodIndex)
        && saved.currentPeriodIndex >= 0
        && saved.currentPeriodIndex < this.periods.length) {
        this.currentPeriodIndex = saved.currentPeriodIndex;
      }
      if (this.blazerColors.some(c => c.hex === saved.blazerColor)) {
        this.customization.blazerColor = saved.blazerColor;
      }
      if (this.backpackColors.some(c => c.hex === saved.backpackColor)) {
        this.customization.backpackColor = saved.backpackColor;
      }
    }
    this.player.setBlazerColor(this.customization.blazerColor);
    this.player.setBackpackColor(this.customization.backpackColor);
  }

  persistProgress() {
    this.store.save({
      grades: this.studentData.grades,
      currentPeriodIndex: this.currentPeriodIndex,
      blazerColor: this.customization.blazerColor,
      backpackColor: this.customization.backpackColor,
      basket: this.basketball ? this.basketball.getSaveData() : this.savedBasket
    });
  }

  changeEnergy(amount) {
    this.studentData.energy = Math.max(0, Math.min(100, this.studentData.energy + amount));
    if (this.energyFillEl) this.energyFillEl.style.width = `${this.studentData.energy}%`;
  }

  resetProgress() {
    this.store.clear();
    for (const key of Object.keys(this.studentData.grades)) this.studentData.grades[key] = null;
    this.currentPeriodIndex = 0;
    for (const [key, board] of Object.entries(this.school.lessonBoards)) {
      board.showIdle(this.lessons[key]);
    }
    this.updateHUD();
    this.openReportCard();
    this.showToast('Karne sıfırlandı. Gün 09:00 matematik dersiyle yeniden başlıyor.');
  }

  initDOM() {
    this.promptEl = document.getElementById('interaction-prompt');
    this.promptTitle = document.getElementById('prompt-title');
    this.promptDesc = document.getElementById('prompt-desc');

    this.schoolPeriodEl = document.getElementById('school-period');
    this.questTextEl = document.getElementById('quest-text');
    this.statGradeEl = document.getElementById('stat-grade');
    this.energyFillEl = document.getElementById('energy-fill');

    // Buton Dinleyicileri
    document.getElementById('btn-report')?.addEventListener('click', () => this.openReportCard());
    document.getElementById('btn-tasks')?.addEventListener('click', () => this.openTaskBoard());
    document.getElementById('btn-bell')?.addEventListener('click', () => this.ringBellManually());
    document.getElementById('btn-sound')?.addEventListener('click', (e) => {
      const muted = soundEngine.toggleMute();
      e.currentTarget.classList.toggle('active', !muted);
      e.currentTarget.innerHTML = muted ? '🔇 Ses: Kapalı' : '🔊 Ses: Açık';
    });

    document.getElementById('btn-mobile-toggle')?.addEventListener('click', () => {
      const isMob = window.controlsManager?.toggleMobileControls();
      document.getElementById('btn-mobile-toggle').classList.toggle('active', isMob);
    });

    // Modal Kapatma Butonları (yalnızca kendi penceresini kapatır)
    document.querySelectorAll('.modal-close-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const overlay = btn.closest('.modal-overlay');
        overlay?.classList.remove('active');
        if (overlay?.id === 'lesson-modal') this.abandonLessonIfUnfinished();
      });
    });

    // Quiz
    document.getElementById('quiz-next')?.addEventListener('click', () => this.goToNextQuestion());
    document.getElementById('quiz-open-report')?.addEventListener('click', () => {
      document.getElementById('lesson-modal').classList.remove('active');
      this.openReportCard();
    });

    // Karne sıfırlama: yanlışlıkla silinmesin diye iki adımlı
    const resetBtn = document.getElementById('btn-reset-progress');
    resetBtn?.addEventListener('click', () => {
      if (resetBtn.dataset.confirm === '1') {
        resetBtn.dataset.confirm = '';
        resetBtn.textContent = 'Karneyi Sıfırla';
        this.resetProgress();
        return;
      }
      resetBtn.dataset.confirm = '1';
      resetBtn.textContent = 'Silmek için tekrar bas';
      clearTimeout(this.resetTimer);
      this.resetTimer = setTimeout(() => {
        resetBtn.dataset.confirm = '';
        resetBtn.textContent = 'Karneyi Sıfırla';
      }, 3000);
    });

    // Rehber
    document.getElementById('guide-prev')?.addEventListener('click', () => this.renderGuidePage(this.guidePage - 1));
    document.getElementById('guide-next')?.addEventListener('click', () => {
      if (this.guidePage >= GUIDE_PAGES.length - 1) {
        document.getElementById('guide-modal').classList.remove('active');
      } else {
        this.renderGuidePage(this.guidePage + 1);
      }
    });

    // İpucu tıklandığında etkileşimi çalıştır
    this.promptEl?.addEventListener('click', () => {
      if (this.currentActiveZone) {
        this.currentActiveZone.action();
      }
    });

    this.initLockerSwatches();
  }

  applyBranding() {
    const { kurum, images } = this.data;
    document.title = `${kurum.kampusAdi} · ${kurum.okul.ad}`;
    document.documentElement.style.setProperty('--kurum', kurum.okul.kurumRengi);

    const logo = document.getElementById('school-logo');
    if (logo && images.mark) logo.src = images.mark.src;
    document.getElementById('school-name').textContent = kurum.okul.ad;
    document.getElementById('report-student-name').textContent = this.studentData.name;
    document.getElementById('report-student-meta').textContent =
      `Öğrenci No: ${this.studentData.number} • Sınıf: ${this.studentData.class}`;
    document.getElementById('report-year').textContent = `${kurum.okul.egitimYili} Eğitim Öğretim Yılı`;
    document.querySelectorAll('[data-aila-imza]').forEach(node => { node.textContent = kurum.altyapiImzasi; });
    document.querySelectorAll('img[data-aila-mark]').forEach(img => { if (images.mark) img.src = images.mark.src; });
  }

  initLockerSwatches() {
    const build = (containerId, colors, key, apply, label) => {
      const container = document.getElementById(containerId);
      if (!container) return;
      container.innerHTML = '';
      colors.forEach(col => {
        const swatch = document.createElement('button');
        swatch.type = 'button';
        swatch.className = `color-swatch ${col.hex === this.customization[key] ? 'selected' : ''}`;
        swatch.style.backgroundColor = col.bg;
        swatch.title = col.name;
        swatch.setAttribute('aria-label', col.name);
        swatch.onclick = () => {
          container.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('selected'));
          swatch.classList.add('selected');
          this.customization[key] = col.hex;
          apply(col.hex);
          this.persistProgress();
          soundEngine.playInteract();
          this.showToast(`${label} değiştirildi: ${col.name}`);
        };
        container.appendChild(swatch);
      });
    };

    build('blazer-swatches', this.blazerColors, 'blazerColor', hex => this.player.setBlazerColor(hex), 'Ceket rengi');
    build('backpack-swatches', this.backpackColors, 'backpackColor', hex => this.player.setBackpackColor(hex), 'Çanta rengi');
  }

  update(delta) {
    // 1. Basketbol (top eldeyken [E] atış içindir, etkileşim noktalarını tetiklemez)
    this.basketball.update(delta);

    // 2. Etkileşim Alanlarını Kontrol Et
    this.checkInteractiveZones();

    // 2. Enerji Tüketimi (Koşarken hafif azalır)
    if (this.player.currentState === 'run' && this.studentData.energy > 5) {
      this.studentData.energy = Math.max(0, this.studentData.energy - delta * 2.5);
      if (this.energyFillEl) {
        this.energyFillEl.style.width = `${this.studentData.energy}%`;
      }
    }

    // 3. Mini Haritayı Güncelle
    this.renderMinimap();
  }

  checkInteractiveZones() {
    if (this.basketball.active) {
      this.currentActiveZone = null;
      this.promptEl?.classList.remove('visible');
      if (window.controlsManager) window.controlsManager.interactRequested = false;
      return;
    }

    const playerPos = this.player.position;
    let closestZone = null;
    let minDist = Infinity;

    for (const zone of this.school.interactiveZones) {
      const dist = playerPos.distanceTo(zone.position);
      if (dist <= zone.radius) {
        if (dist < minDist) {
          minDist = dist;
          closestZone = zone;
        }
      }
    }

    if (closestZone) {
      this.currentActiveZone = closestZone;
      if (this.promptEl) {
        this.promptTitle.textContent = closestZone.title;
        this.promptDesc.textContent = closestZone.desc;
        this.promptEl.classList.add('visible');
      }

      // [E] tuşuna veya mobil etkileşim butonuna basıldıysa
      if (window.controlsManager?.interactRequested) {
        window.controlsManager.interactRequested = false;
        closestZone.action();
      }
    } else {
      this.currentActiveZone = null;
      if (this.promptEl) {
        this.promptEl.classList.remove('visible');
      }
    }
  }

  /**
   * DERS & QUIZ
   */
  startLesson(subjectType) {
    const lesson = this.lessons[subjectType];
    if (!lesson) return;
    if (lesson.sorular.length === 0) {
      this.showToast(`${lesson.ad} için henüz öğretmen onaylı soru yok.`);
      return;
    }

    soundEngine.playInteract();

    // Havuzdan rastgele sorular, her soruda şıklar karışık
    const count = Math.min(lesson.soruSayisi || 3, lesson.sorular.length);
    const questions = shuffle(lesson.sorular).slice(0, count).map(q => {
      const order = shuffle(q.opts.map((_, i) => i));
      return {
        data: q,
        options: order.map(i => q.opts[i]),
        correctIdx: order.indexOf(q.ans)
      };
    });

    this.activeQuiz = {
      subject: subjectType,
      lesson,
      questions,
      points: 0,
      firstTry: 0,
      secondTry: 0,
      hintsUsed: 0,
      finished: false
    };
    this.currentQuestionIdx = 0;

    document.getElementById('lesson-modal-title').textContent = lesson.baslik;
    document.getElementById('lesson-modal-subtitle').textContent = lesson.altBaslik;
    document.getElementById('lesson-modal-icon').textContent = lesson.ikon;

    document.getElementById('quiz-result-banner').style.display = 'none';
    document.getElementById('quiz-content').style.display = 'block';

    document.getElementById('lesson-modal').classList.add('active');
    this.renderCurrentQuestion();
  }

  renderCurrentQuestion() {
    const quiz = this.activeQuiz;
    const item = quiz.questions[this.currentQuestionIdx];
    const totalQ = quiz.questions.length;
    this.attempt = { wrong: [], resolved: false, revealed: false };

    document.getElementById('quiz-q-num').textContent = `SORU ${this.currentQuestionIdx + 1} / ${totalQ}`;
    document.getElementById('quiz-q-text').textContent = item.data.q;
    document.getElementById('quiz-source').textContent =
      `Kaynak: ${item.data.kaynak} · Onaylayan: ${item.data.onay.ogretmen}`;
    document.getElementById('quiz-progress-fill').style.width = `${((this.currentQuestionIdx + 1) / totalQ) * 100}%`;

    document.getElementById('quiz-hint').hidden = true;
    document.getElementById('quiz-feedback').hidden = true;
    document.getElementById('quiz-next').hidden = true;

    const optionsList = document.getElementById('quiz-options-list');
    optionsList.innerHTML = '';

    item.options.forEach((optText, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quiz-option-btn';
      btn.append(el('span', 'quiz-option-letter', LETTERS[idx]), el('span', null, optText));
      btn.onclick = () => this.handleAnswer(idx);
      optionsList.appendChild(btn);
    });

    this.updateLessonBoard();
  }

  handleAnswer(idx) {
    const quiz = this.activeQuiz;
    const attempt = this.attempt;
    if (!quiz || attempt.resolved || attempt.wrong.includes(idx)) return;

    const item = quiz.questions[this.currentQuestionIdx];
    const buttons = document.getElementById('quiz-options-list').children;

    if (idx === item.correctIdx) {
      const firstTry = attempt.wrong.length === 0;
      quiz.points += firstTry ? 1 : 0.5;
      if (firstTry) quiz.firstTry++; else quiz.secondTry++;

      buttons[idx].classList.add('correct');
      soundEngine.playCorrect();
      this.resolveQuestion(true, firstTry
        ? 'Doğru! İlk denemede buldun.'
        : 'Doğru! İpucuyla buldun, yarım puan kazandın.');
      return;
    }

    attempt.wrong.push(idx);
    buttons[idx].classList.add('wrong');
    buttons[idx].disabled = true;
    soundEngine.playWrong();

    if (attempt.wrong.length === 1) {
      // İlk yanlış: cevabı söyleme, ipucu ver
      quiz.hintsUsed++;
      document.getElementById('quiz-hint-text').textContent =
        item.data.ipucu || 'Soruyu bir kez daha, yavaşça oku. Seçenekleri tek tek eleyerek dene.';
      document.getElementById('quiz-hint').hidden = false;
      this.updateLessonBoard();
    } else {
      // İkinci yanlış: doğru cevabı ve açıklamayı göster
      attempt.revealed = true;
      buttons[item.correctIdx].classList.add('correct');
      this.resolveQuestion(false, `Doğru cevap ${LETTERS[item.correctIdx]} şıkkıydı.`);
    }
  }

  resolveQuestion(isCorrect, headline) {
    const quiz = this.activeQuiz;
    const item = quiz.questions[this.currentQuestionIdx];
    this.attempt.resolved = true;

    document.querySelectorAll('#quiz-options-list .quiz-option-btn').forEach(b => { b.disabled = true; });

    const feedback = document.getElementById('quiz-feedback');
    feedback.classList.toggle('ok', isCorrect);
    feedback.classList.toggle('bad', !isCorrect);
    document.getElementById('quiz-feedback-title').textContent = headline;
    document.getElementById('quiz-feedback-text').textContent = item.data.exp || '';
    feedback.hidden = false;

    const next = document.getElementById('quiz-next');
    const isLast = this.currentQuestionIdx === quiz.questions.length - 1;
    next.textContent = isLast ? 'Sonucu Gör' : 'Sonraki Soru';
    next.hidden = false;
    next.focus({ preventScroll: true });

    this.updateLessonBoard();
  }

  goToNextQuestion() {
    if (!this.activeQuiz || !this.attempt?.resolved) return;
    this.currentQuestionIdx++;
    if (this.currentQuestionIdx < this.activeQuiz.questions.length) {
      this.renderCurrentQuestion();
    } else {
      this.finishQuiz();
    }
  }

  updateLessonBoard() {
    const quiz = this.activeQuiz;
    const board = this.school.lessonBoards[quiz?.subject];
    if (!board) return;
    const item = quiz.questions[this.currentQuestionIdx];
    const attempt = this.attempt;
    const showCorrect = attempt.resolved && (attempt.revealed || !attempt.wrong.includes(item.correctIdx));
    board.showQuestion(quiz.lesson, item.data, item.options, this.currentQuestionIdx, quiz.questions.length, {
      wrong: attempt.wrong,
      correct: showCorrect ? item.correctIdx : null
    });
  }

  abandonLessonIfUnfinished() {
    const quiz = this.activeQuiz;
    if (!quiz || quiz.finished) return;
    this.school.lessonBoards[quiz.subject]?.showIdle(quiz.lesson);
    this.activeQuiz = null;
    this.showToast('Dersten çıktın. Sıraya dönüp [E] ile yeniden başlayabilirsin.');
  }

  finishQuiz() {
    const quiz = this.activeQuiz;
    quiz.finished = true;

    document.getElementById('quiz-content').style.display = 'none';
    document.getElementById('quiz-result-banner').style.display = 'flex';

    const totalQ = quiz.questions.length;
    const scorePct = Math.round((quiz.points / totalQ) * 100);
    const letterGrade = letterGradeFor(scorePct);
    const wrong = totalQ - quiz.firstTry - quiz.secondTry;

    this.studentData.grades[quiz.subject] = {
      score: scorePct,
      grade: letterGrade,
      ipucu: quiz.hintsUsed,
      tarih: new Date().toISOString()
    };

    const summary = `${quiz.firstTry} ilk denemede · ${quiz.secondTry} ipucuyla · ${wrong} yanlış`;
    document.getElementById('quiz-score-badge').textContent = `${scorePct} PUAN (${letterGrade})`;
    document.getElementById('quiz-summary-text').textContent = `${summary}. Notun karnene işlendi.`;

    this.school.lessonBoards[quiz.subject]?.showResult(quiz.lesson, scorePct, summary);

    this.player.triggerCheer();
    this.updateHUD();

    // Bir sonraki derse geç (kalıcı kayıt advancePeriod içinde)
    this.advancePeriod();
  }

  advancePeriod() {
    this.currentPeriodIndex = (this.currentPeriodIndex + 1) % this.periods.length;
    soundEngine.playSchoolBell();
    this.updateHUD();
    this.persistProgress();
    const period = this.periods[this.currentPeriodIndex];
    this.showToast(`🔔 Okul Zili Çaldı! Yeni Ders: ${period.name}`);
  }

  ringBellManually() {
    soundEngine.playSchoolBell();
    this.showToast('🔔 Okul zili manuel olarak çalındı!');
  }

  /**
   * KARNE
   */
  openReportCard() {
    soundEngine.playInteract();
    const modal = document.getElementById('report-modal');

    const tbody = document.getElementById('report-grades-body');
    if (tbody) {
      tbody.innerHTML = '';
      let totalScore = 0;
      let gradedCount = 0;

      for (const [key, lesson] of Object.entries(this.lessons)) {
        const gradeInfo = this.studentData.grades[key];
        const tr = document.createElement('tr');
        tr.appendChild(el('td', null, lesson.raporAdi));

        if (gradeInfo) {
          totalScore += gradeInfo.score;
          gradedCount++;
          tr.appendChild(el('td', 'num', `%${gradeInfo.score}`));
          const gradeCell = el('td');
          const gradeClass = gradeInfo.grade.startsWith('A') ? 'grade-A' : `grade-${gradeInfo.grade}`;
          gradeCell.appendChild(el('span', `grade-badge ${gradeClass}`, gradeInfo.grade));
          tr.appendChild(gradeCell);
          tr.appendChild(el('td', 'num', String(gradeInfo.ipucu ?? 0)));
        } else {
          tr.appendChild(el('td', 'muted', 'Henüz katılınmadı'));
          const gradeCell = el('td');
          gradeCell.appendChild(el('span', 'grade-badge grade-None', '-'));
          tr.appendChild(gradeCell);
          tr.appendChild(el('td', 'num muted', '-'));
        }
        tbody.appendChild(tr);
      }

      const avg = gradedCount > 0 ? Math.round(totalScore / gradedCount) : null;
      document.getElementById('report-gpa-val').textContent = avg !== null ? `${avg} / 100` : 'Not bekleniyor';
    }

    modal.classList.add('active');
  }

  /**
   * HAFTALIK GÖREV PANOSU
   */
  openTaskBoard() {
    soundEngine.playInteract();
    const { tasks } = this.data;
    const list = document.getElementById('task-list');
    list.innerHTML = '';
    document.getElementById('task-modal-subtitle').textContent = `${tasks.etiket} · örnek görevler`;

    tasks.gorevler.forEach((task, i) => {
      const item = el('details', 'task-item');
      if (i === 0) item.open = true;

      const summary = el('summary', 'task-summary');
      const titleWrap = el('div', 'task-title-wrap');
      titleWrap.append(
        el('span', 'task-title', task.baslik),
        el('span', 'task-meta', `${task.ders} · Hafta ${task.hafta}`)
      );
      const chip = el('span', 'status-chip', task.durum);
      chip.dataset.durum = task.durum;
      summary.append(titleWrap, chip);
      item.appendChild(summary);

      const body = el('div', 'task-body');

      if (task.puan !== null && task.puan !== undefined) {
        const passed = task.kriterler.every(k => k.sonuc === 'tamam');
        const result = el('div', `task-result ${passed ? 'ok' : 'warn'}`);
        result.append(
          el('strong', null, passed ? 'Kriterler karşılandı' : 'Bazı kriterler karşılanmadı'),
          el('span', null, `Puan: %${task.puan}`)
        );
        body.appendChild(result);
      }

      body.appendChild(el('div', 'task-section-title', 'Kriterler'));
      const criteria = el('ul', 'criteria');
      task.kriterler.forEach(k => {
        const li = el('li', `criterion ${k.sonuc || 'bekliyor'}`);
        const icon = el('span', 'criterion-icon', k.sonuc === 'tamam' ? '✓' : k.sonuc === 'eksik' ? '✕' : '');
        icon.setAttribute('aria-label', k.sonuc === 'tamam' ? 'Karşılandı' : k.sonuc === 'eksik' ? 'Karşılanmadı' : 'Değerlendirilmedi');
        const text = el('div', 'criterion-text');
        const name = el('span', 'criterion-name', k.ad);
        if (k.zorunlu) name.appendChild(el('span', 'required-chip', 'Zorunlu'));
        text.append(name, el('span', 'criterion-reason', k.gerekce));
        li.append(icon, text);
        criteria.appendChild(li);
      });
      body.appendChild(criteria);

      if (task.ogretmenNotu) {
        const note = el('div', 'teacher-note');
        note.append(
          el('strong', null, `Öğretmen Değerlendirmesi · ${task.ogretmenNotu.puan}`),
          el('span', null, task.ogretmenNotu.metin)
        );
        body.appendChild(note);
      }

      const action = el('button', 'btn-ghost', 'AI-LA\'da Aç');
      action.type = 'button';
      action.disabled = true;
      action.title = 'Faz 1\'de AI-LA hesabına bağlanacak';
      body.appendChild(action);

      item.appendChild(body);
      list.appendChild(item);
    });

    document.getElementById('task-modal').classList.add('active');
  }

  /**
   * AI-LA REHBER
   */
  openGuide() {
    soundEngine.playInteract();
    this.renderGuidePage(0);
    document.getElementById('guide-modal').classList.add('active');
  }

  renderGuidePage(page) {
    this.guidePage = Math.max(0, Math.min(GUIDE_PAGES.length - 1, page));
    const { title, text } = GUIDE_PAGES[this.guidePage];
    document.getElementById('guide-title').textContent = title;
    document.getElementById('guide-text').textContent = text;
    document.getElementById('guide-step').textContent = `${this.guidePage + 1} / ${GUIDE_PAGES.length}`;
    document.getElementById('guide-prev').disabled = this.guidePage === 0;
    document.getElementById('guide-next').textContent =
      this.guidePage === GUIDE_PAGES.length - 1 ? 'Kampüse Dön' : 'İleri';

    const dots = document.getElementById('guide-dots');
    dots.innerHTML = '';
    GUIDE_PAGES.forEach((_, i) => dots.appendChild(el('span', i === this.guidePage ? 'on' : '')));
  }

  buySnack(type = 'vending') {
    soundEngine.playVending();
    this.studentData.energy = 100;
    if (this.energyFillEl) this.energyFillEl.style.width = '100%';
    this.showToast(type === 'lunch' ? '🍔 Kantin tostu yendi! Enerjin %100 oldu.' : '🥤 Enerji içeceği alındı! Enerjin yenilendi.');
  }

  drinkWater() {
    soundEngine.playSip();
    this.studentData.energy = Math.min(100, this.studentData.energy + 25);
    if (this.energyFillEl) this.energyFillEl.style.width = `${this.studentData.energy}%`;
    this.showToast('💧 Soğuk su içtin, ferahladın! Enerji +%25');
  }

  showNPCDialog(name, speech) {
    soundEngine.playInteract();
    const modal = document.getElementById('npc-modal');
    document.getElementById('npc-modal-title').textContent = name;
    document.getElementById('npc-modal-speech').textContent = speech;
    modal.classList.add('active');
  }

  updateHUD() {
    const period = this.periods[this.currentPeriodIndex];
    if (this.schoolPeriodEl) this.schoolPeriodEl.textContent = `${period.time} - ${period.name}`;
    if (this.questTextEl) this.questTextEl.textContent = period.quest;

    // Karne Ortalaması (henüz not yoksa tire)
    const grades = Object.values(this.studentData.grades).filter(g => g !== null);
    if (this.statGradeEl) {
      this.statGradeEl.textContent = grades.length > 0
        ? `${Math.round(grades.reduce((a, b) => a + b.score, 0) / grades.length)}`
        : '—';
    }
  }

  showToast(message) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(-10px)';
      toast.style.transition = 'all 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, 2800);
  }

  /**
   * MİNİ HARİTA (MINIMAP) ÇİZİCİ
   */
  initMinimap() {
    this.mmCanvas = document.getElementById('minimap-canvas');
    if (!this.mmCanvas) return;
    this.mmCtx = this.mmCanvas.getContext('2d');
  }

  renderMinimap() {
    if (!this.mmCtx || !this.mmCanvas) return;
    const ctx = this.mmCtx;
    const w = this.mmCanvas.width;
    const h = this.mmCanvas.height;

    ctx.clearRect(0, 0, w, h);

    // Harita Arka Planı
    ctx.fillStyle = '#0c1131';
    ctx.fillRect(0, 0, w, h);

    // Koordinat Dönüşümü: Dünya (X: -30..30, Z: -50..40) -> 2D Canvas
    const scaleX = w / 60;
    const scaleZ = h / 90;
    const toMapX = (wx) => (wx + 30) * scaleX;
    const toMapY = (wz) => (wz + 50) * scaleZ;

    // 1. Okul Binası ve Odaları
    // Koridor
    ctx.fillStyle = 'rgba(69, 80, 220, 0.3)';
    ctx.fillRect(toMapX(-4), toMapY(-36), 8 * scaleX, 40 * scaleZ);

    // Sınıflar
    const rooms = [
      { name: '101', x: -19, z: -14, w: 14, l: 12, col: 'rgba(95, 105, 176, 0.5)' },
      { name: '102', x: 5, z: -14, w: 14, l: 12, col: 'rgba(66, 131, 195, 0.5)' },
      { name: '103', x: -19, z: -30, w: 14, l: 12, col: 'rgba(66, 131, 195, 0.5)' },
      { name: '104', x: 5, z: -30, w: 14, l: 12, col: 'rgba(95, 105, 176, 0.5)' },
      { name: 'Kantin', x: -10, z: -50, w: 20, l: 14, col: 'rgba(240, 179, 90, 0.35)' },
      { name: 'Bahçe', x: -25, z: 5, w: 50, l: 35, col: 'rgba(76, 201, 154, 0.18)' }
    ];

    rooms.forEach(r => {
      ctx.fillStyle = r.col;
      ctx.fillRect(toMapX(r.x), toMapY(r.z), r.w * scaleX, r.l * scaleZ);
      ctx.strokeStyle = 'rgba(156, 211, 242, 0.25)';
      ctx.strokeRect(toMapX(r.x), toMapY(r.z), r.w * scaleX, r.l * scaleZ);

      ctx.fillStyle = '#f1f4fd';
      ctx.font = '600 9px Inter, sans-serif';
      ctx.fillText(r.name, toMapX(r.x + 1), toMapY(r.z + 4));
    });

    // 2. Görev panosu ve rehber işaretleri
    const markers = [
      { x: 4.8, z: -27.3, col: '#f0b35a' },
      { x: this.school.mascotPosition?.x ?? -3, z: this.school.mascotPosition?.z ?? 6.6, col: '#9cd3f2' }
    ];
    markers.forEach(m => {
      ctx.fillStyle = m.col;
      ctx.beginPath();
      ctx.arc(toMapX(m.x), toMapY(m.z), 3.2, 0, Math.PI * 2);
      ctx.fill();
    });

    // 3. Basketbol topu
    const ballPos = this.basketball.ball.position;
    ctx.fillStyle = '#e46a1c';
    ctx.beginPath();
    ctx.arc(toMapX(ballPos.x), toMapY(ballPos.z), 2.6, 0, Math.PI * 2);
    ctx.fill();

    // 4. Oyuncu Pozisyonu ve Yön Oku
    const pX = toMapX(this.player.position.x);
    const pY = toMapY(this.player.position.z);

    ctx.save();
    ctx.translate(pX, pY);
    ctx.rotate(-this.player.rotation);

    // Görüş üçgeni / yön oku
    ctx.fillStyle = '#9cd3f2';
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.lineTo(-4, -5);
    ctx.lineTo(4, -5);
    ctx.closePath();
    ctx.fill();

    // Oyuncu parlak noktası
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}
