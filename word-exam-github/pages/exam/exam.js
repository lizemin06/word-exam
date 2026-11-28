const app = getApp();
const store = require('../../utils/store.js');
const exam = require('../../utils/exam.js');
const audio = require('../../utils/audio.js');
const guard = require('../../utils/guard.js');
const records = require('../../utils/records.js');

Page({
  data: {
    mode: 'mock',
    isFormal: false,
    isMock: true,
    isTablet: false,
    questions: [],
    currentQ: null,
    current: 0,
    total: 0,
    answeredCount: 0,
    progressPercent: 0,
    feedback: { show: false, ok: false },
    selectedText: '',
    spellPicked: [],
    spellText: '',
    writeText: '',
    focusWrite: false,
    timerText: '',
    timerDanger: false,
    showCard: false,
    cardItems: [],
    scopeLabel: '',
    candidateLabel: '',
    canPlay: true,
    accentLabel: '美式',
    examTitle: '',
    nextText: '下一题 →',
  },

  onLoad: async function () {
    if (!(await guard.ensureSignedIn(this))) return;
    const progress = store.getProgress();
    if (!progress || !progress.questions || !progress.questions.length) {
      wx.showToast({ title: '没有找到试卷，请重新选择考试', icon: 'none' });
      setTimeout(function () { wx.redirectTo({ url: '/pages/index/index' }); }, 800);
      return;
    }
    const isFormal = progress.mode === 'formal';
    const questions = progress.questions.map(function (q) {
      let displaySub = q.subPrompt;
      if (isFormal) {
        if (q.type === 'en2cn') displaySub = '';
        else if (q.type === 'cn2en') displaySub = '请用键盘写出对应的英文单词（大小写不限）';
        else if (q.type === 'spell') displaySub = '请按正确顺序拼出这个单词';
      }
      return {
        id: q.id, type: q.type, typeLabel: q.typeLabel, hint: q.hint,
        word: q.word, prompt: q.prompt, subPrompt: q.subPrompt,
        displaySub: displaySub, options: q.options, letters: q.letters,
        answer: q.answer, input: q.type === 'cn2en' || !!q.input,
      };
    });
    this.progress = progress;
    this.questions = questions;
    this.answers = progress.answers && progress.answers.length ? progress.answers.slice() : [];
    this.elapsed = progress.elapsed || 0;
    this.isFormal = isFormal;
    this.finished = false;
    const accent = app.globalData.accent;

    this.setData({
      mode: progress.mode,
      isFormal: isFormal,
      isMock: !isFormal,
      isTablet: app.globalData.isTablet,
      questions: questions,
      total: questions.length,
      scopeLabel: progress.scopeLabel || '全部单词',
      candidateLabel: progress.candidateName || '________',
      accentLabel: accent === 'uk' ? '英式' : '美式',
      examTitle: isFormal ? '正式考试进行中' : '模拟考试 · 边答边学',
    });
    wx.setNavigationBarTitle({ title: isFormal ? '正式考试进行中' : '模拟考试' });
    this.setQuestion(Math.min(progress.current || 0, questions.length - 1));
    this.startTimer();
  },

  onUnload: function () {
    this.clearTimer();
    audio.stop();
    if (!this.finished && this.progress) {
      this.flushWrite();
      this.saveProgressState();
    }
    records.flush().catch(function () {});
  },

  onHide: function () {
    if (!this.finished && this.progress) {
      this.flushWrite();
      this.saveProgressState();
    }
    records.flush().catch(function () {});
  },

  startTimer: function () {
    const that = this;
    this.clearTimer();
    const initial = this.isFormal
      ? exam.formatDuration(Math.max(0, this.progress.duration - this.elapsed))
      : '已用 ' + exam.formatDuration(this.elapsed);
    this.setData({ timerText: initial });
    this.timer = setInterval(function () {
      that.elapsed += 1;
      if (that.isFormal) {
        const remain = that.progress.duration - that.elapsed;
        that.setData({
          timerText: exam.formatDuration(Math.max(0, remain)),
          timerDanger: remain <= 60,
        });
        if (remain <= 0 && !that.finished) {
          that.clearTimer();
          wx.showToast({ title: '考试时间到，已自动交卷', icon: 'none' });
          that.finish(true);
        }
      } else {
        that.setData({ timerText: '已用 ' + exam.formatDuration(that.elapsed) });
      }
    }, 1000);
  },

  clearTimer: function () {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  },

  countAnswered: function () {
    let n = 0;
    for (let i = 0; i < this.answers.length; i += 1) {
      const a = this.answers[i];
      if (a !== '' && a !== null && a !== undefined) n += 1;
    }
    return n;
  },

  // 正式考试里，键盘输入题即使没点「确认答案」，离开本题时也保存已输入的文字
  flushWrite: function () {
    if (!this.isFormal || !this.data.currentQ || !this.data.currentQ.input) return false;
    const text = String(this.data.writeText || '').trim();
    if (!text) return false;
    const idx = this.data.current;
    if (this.answers[idx] === text) return false;
    const answers = this.answers.slice();
    answers[idx] = text;
    this.answers = answers;
    return true;
  },

  restoreSpell: function (q, text) {
    const used = {};
    const picked = [];
    const chars = String(text || '').split('');
    chars.forEach(function (ch) {
      for (let i = 0; i < q.letters.length; i += 1) {
        if (!used[i] && q.letters[i].ch === ch) {
          used[i] = true;
          picked.push({ ch: ch, idx: q.letters[i].idx, pos: picked.length });
          break;
        }
      }
    });
    return picked;
  },

  setQuestion: function (index) {
    if (index !== this.data.current) this.flushWrite();
    const q = this.questions[index];
    if (!q) return;
    const given = this.answers[index] || '';
    const isMock = !this.isFormal;
    const feedback = { show: false, ok: false };
    if (isMock && given) {
      feedback.show = true;
      feedback.ok = exam.sameAnswer(given, q.answer);
    }
    const opts = q.options.map(function (o, i) {
      let state = '';
      if (isMock && feedback.show) {
        if (o.text === q.answer) state = 'right';
        else if (o.text === given) state = 'wrong';
      } else if (o.text === given) {
        state = 'picked';
      }
      return { key: o.key, text: o.text, keyText: ['A', 'B', 'C', 'D'][i] || String(i + 1), state: state };
    });
    let picked = [];
    if (q.type === 'spell' && given) picked = this.restoreSpell(q, given);
    const pickedIds = picked.map(function (p) { return p.idx; });
    const lettersView = q.letters.map(function (l) {
      return { ch: l.ch, idx: l.idx, used: pickedIds.indexOf(l.idx) >= 0 };
    });
    const sylView = (q.word.syls || []).map(function (s, i) {
      return { key: 's' + i, t: s.t, s: s.s };
    });
    const total = this.questions.length;
    const cardItems = this.questions.map(function (item, i) {
      const a = this.answers[i];
      return { no: i + 1, done: !!(a !== '' && a !== null && a !== undefined), active: i === index };
    }, this);
    const currentQ = {
      id: q.id, type: q.type, typeLabel: q.typeLabel, hint: q.hint,
      word: q.word, prompt: q.prompt, displaySub: q.displaySub,
      answer: q.answer, opts: opts, lettersView: lettersView, sylView: sylView,
      input: q.input,
    };
    // 键盘写单词题答题前不播放读音，避免直接听到答案
    const canPlay = q.type === 'listen' || (isMock && q.type === 'en2cn');
    this.setData({
      current: index,
      currentQ: currentQ,
      feedback: feedback,
      selectedText: given,
      spellPicked: picked,
      spellText: picked.map(function (p) { return p.ch; }).join(''),
      writeText: given,
      focusWrite: !!q.input && !given,
      answeredCount: this.countAnswered(),
      progressPercent: Math.round(((index + 1) / total) * 100),
      cardItems: cardItems,
      canPlay: canPlay,
      nextText: index === total - 1 ? '查看结果 →' : '下一题 →',
    });
    this.saveProgressState();
  },

  saveProgressState: function () {
    if (!this.progress || this.finished) return;
    this.progress.answers = this.answers;
    this.progress.current = this.data.current;
    this.progress.elapsed = this.elapsed;
    store.saveProgress(this.progress);
  },

  saveAnswer: function (text, autoNext) {
    if (this.finished) return;
    const index = this.data.current;
    const answers = this.answers.slice();
    answers[index] = text;
    this.answers = answers;
    const q = this.questions[index];
    const ok = exam.sameAnswer(text, q.answer);
    if (!this.isFormal && !ok) store.addMistakes([q.word.id]);
    if (!this.isFormal) audio.play(q.word.speak, app.globalData.accent, null);
    this.setQuestion(index);
    if (autoNext !== false && this.isFormal && index < this.questions.length - 1) {
      const that = this;
      setTimeout(function () {
        if (!that.finished && that.data.current === index) that.setQuestion(index + 1);
      }, 260);
    }
  },

  selectOption: function (event) {
    if (this.data.feedback.show) return;
    this.saveAnswer(event.currentTarget.dataset.text);
  },

  // ---- 键盘写单词 ----
  onWriteInput: function (event) {
    this.setData({ writeText: event.detail.value });
  },

  submitWrite: function () {
    if (this.data.feedback.show) return;
    const text = String(this.data.writeText || '').trim();
    if (!text) {
      wx.showToast({ title: '先用键盘写出英文单词', icon: 'none' });
      return;
    }
    this.saveAnswer(text, false);
    if (this.isFormal) {
      wx.showToast({ title: '已作答', icon: 'none', duration: 900 });
    }
  },

  tapLetter: function (event) {
    if (this.data.feedback.show || this.data.selectedText) return;
    if (this.isFormal && this.data.selectedText) return;
    const idx = Number(event.currentTarget.dataset.idx);
    const picked = this.data.spellPicked.slice();
    for (let i = 0; i < picked.length; i += 1) if (picked[i].idx === idx) return;
    picked.push({ ch: event.currentTarget.dataset.ch, idx: idx, pos: picked.length });
    this.updateSpell(picked);
  },

  removeLetter: function (event) {
    const pos = Number(event.currentTarget.dataset.pos);
    const picked = this.data.spellPicked.slice();
    picked.splice(pos, 1);
    picked.forEach(function (p, i) { p.pos = i; });
    this.updateSpell(picked);
  },

  clearSpell: function () {
    this.updateSpell([]);
  },

  updateSpell: function (picked) {
    const ids = picked.map(function (p) { return p.idx; });
    const lettersView = this.data.currentQ.lettersView.map(function (l) {
      return { ch: l.ch, idx: l.idx, used: ids.indexOf(l.idx) >= 0 };
    });
    this.setData({
      spellPicked: picked,
      spellText: picked.map(function (p) { return p.ch; }).join(''),
      'currentQ.lettersView': lettersView,
    });
  },

  submitSpell: function () {
    if (this.data.feedback.show) return;
    const text = this.data.spellText;
    if (!text) {
      wx.showToast({ title: '先点字母拼出单词', icon: 'none' });
      return;
    }
    this.saveAnswer(text);
  },

  playWord: function () {
    const word = this.data.currentQ.word;
    audio.play(word.speak, app.globalData.accent, function () {
      wx.showToast({ title: '发音需要联网，可先看音标和拼读要点跟读', icon: 'none', duration: 2200 });
    });
  },

  playOther: function () {
    const word = this.data.currentQ.word;
    const other = app.globalData.accent === 'uk' ? 'us' : 'uk';
    audio.play(word.speak, other, function () {
      wx.showToast({ title: '发音需要联网，可先看音标和拼读要点跟读', icon: 'none', duration: 2200 });
    });
  },

  prev: function () {
    if (this.data.current > 0) this.setQuestion(this.data.current - 1);
  },

  next: function () {
    if (this.data.current < this.questions.length - 1) {
      this.setQuestion(this.data.current + 1);
    } else {
      this.submitExam();
    }
  },

  skip: function () {
    if (this.data.current < this.questions.length - 1) {
      this.setQuestion(this.data.current + 1);
    } else {
      this.submitExam();
    }
  },

  openCard: function () {
    this.flushWrite();
    this.setData({ showCard: true, answeredCount: this.countAnswered(), cardItems: this.buildCardItems() });
  },

  buildCardItems: function () {
    const current = this.data.current;
    return this.questions.map(function (item, i) {
      const a = this.answers[i];
      return { no: i + 1, done: !!(a !== '' && a !== null && a !== undefined), active: i === current };
    }, this);
  },

  closeCard: function () {
    this.setData({ showCard: false });
  },

  gotoQuestion: function (event) {
    const index = Number(event.currentTarget.dataset.index);
    this.setData({ showCard: false });
    this.setQuestion(index);
  },

  submitExam: function () {
    const that = this;
    this.flushWrite();
    this.setData({ answeredCount: this.countAnswered() });
    const unanswered = this.questions.length - this.countAnswered();
    const content = unanswered > 0
      ? '还有 ' + unanswered + ' 题未作答，未作答按错题计。确定结束吗？'
      : '全部题目已作答，确定交卷并查看成绩单吗？';
    wx.showModal({
      title: this.isFormal ? '交卷' : '结束练习',
      content: content,
      confirmText: this.isFormal ? '确认交卷' : '查看报告',
      success: function (res) {
        if (res.confirm) that.finish(false);
      },
    });
  },

  finish: function (auto) {
    if (this.finished) return;
    this.flushWrite();
    this.finished = true;
    this.clearTimer();
    audio.stop();
    const grade = exam.grade(this.questions, this.answers);
    const level = exam.levelOf(grade.score);
    const record = {
      id: Date.now(),
      mode: this.progress.mode,
      scopeLabel: this.progress.scopeLabel || '全部单词',
      total: grade.total,
      correct: grade.correct,
      score: grade.score,
      elapsed: this.elapsed,
      durationText: exam.formatDuration(this.elapsed),
      dateText: exam.dateText(Date.now()),
      level: level.text,
      code: level.code,
      auto: !!auto,
    };
    store.addRecord(record);
    // 把成绩单同步到云端，老师可在后台按账号查看；断网时自动排队补传
    records.reportExam({ record: record, grade: grade, mode: this.progress.mode, auto: auto });
    store.addMistakes(grade.wrongIds);
    store.clearProgress();
    store.setLastResult({
      mode: this.progress.mode,
      record: record,
      grade: grade,
      auto: !!auto,
      config: this.progress.config || null,
      duration: this.progress.duration || 0,
      candidateName: this.progress.candidateName || '',
    });
    this.setData({ showCard: false });
    wx.redirectTo({ url: '/pages/result/result' });
  },

  exitExam: function () {
    const that = this;
    wx.showModal({
      title: '暂存并退出',
      content: '当前进度会保存在这台设备上，回到首页点「继续答题」即可接着做。',
      confirmText: '暂存退出',
      success: function (res) {
        if (res.confirm) {
          that.flushWrite();
          that.saveProgressState();
          wx.reLaunch({ url: '/pages/index/index' });
        }
      },
    });
  },
});
