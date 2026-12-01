// HUD：验证徽章 / 提示 / 浮层文本 / 错误横幅
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class Hud {
  constructor() {
    this.badge = document.getElementById('badge');
    this.hintEl = document.getElementById('hint');
    this.toastEl = document.getElementById('toast');
    this.errorEl = document.getElementById('error');
    this.loadingEl = document.getElementById('loading');
    this.toastTimer = null;
    this.title = '';
    this.rendererVersion = '';
  }

  setHint(text) { if (this.hintEl) this.hintEl.textContent = text; }

  setLoading(text) { if (this.loadingEl) this.loadingEl.textContent = text; }

  ready() { this.loadingEl.classList.add('hidden'); }

  setInfo(m) {
    this.title = m.title;
    this.badge.innerHTML =
      `<div><strong>${esc(m.title)}</strong></div>` +
      `<div class="dim">${esc(m.id)} · 交互 ${m.interactions?.length ?? 0} 个</div>` +
      `<div>完整性校验：<span class="warn">进行中…</span></div>`;
  }

  setRendererVersion(v) { this.rendererVersion = v; }

  setVerify(result) {
    const rows = result.results
      .map(r => `<div class="dim">· ${esc(r.label)} ✓ ${r.bytes ?? '?'} bytes</div>`)
      .join('');
    this.badge.innerHTML =
      `<div><strong>${esc(this.title)}</strong></div>` +
      `<div>完整性 <span class="ok">✓ ${esc(result.level)} 已验证</span>（SHA-256 内容寻址）</div>` +
      rows +
      `<div class="dim">渲染 three@${esc(this.rendererVersion)} · VeriMesh Worlds v0.1</div>`;
  }

  verifyFailed(msg) {
    this.badge.innerHTML =
      `<div><strong>${esc(this.title)}</strong></div>` +
      `<div>完整性 <span class="fail">✗ 校验失败</span></div>` +
      `<div class="dim">${esc(msg)}</div>`;
  }

  toast(text, position = 'center', duration = 4) {
    this.toastEl.textContent = text;
    this.toastEl.style.top = position === 'top' ? '12%' : position === 'bottom' ? 'auto' : '16%';
    this.toastEl.style.bottom = position === 'bottom' ? '14%' : 'auto';
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), duration * 1000);
  }

  fatal(e) {
    console.error(e);
    this.loadingEl.classList.add('hidden');
    this.errorEl.classList.remove('hidden');
    this.errorEl.textContent = String(e?.message ?? e);
  }
}
