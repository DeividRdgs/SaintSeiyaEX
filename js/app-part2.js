

// Mostra a versão no footer (quando o DOM carregar)
function showAppVersion() {
  const el = document.getElementById('app-version');
  if (el) {
    el.textContent = `TRIADE ${APP_VERSION} · ${APP_VERSION_DATE}`;
  }
  // Avisa se atualizou pra uma versão nova (detecta versão salva)
  try {
    const last = localStorage.getItem('triade_app_version');
    if (last && last !== APP_VERSION) {
      // Nova versão detectada — notifica e limpa cache antigo
      setTimeout(() => {
        toast({
          title: '✨ Nova versão!',
          msg: `Atualizado de ${last} → ${APP_VERSION}`,
          type: 'success',
          duration: 5000
        });
      }, 1500);
    }
    localStorage.setItem('triade_app_version', APP_VERSION);
  } catch(_) {}
}
document.addEventListener('DOMContentLoaded', showAppVersion);
document.addEventListener('DOMContentLoaded', function() {
  // Aplica o idioma carregado (do localStorage ou default)
  applyLangToUI();
});

// ═══════════ SISTEMA DE ABAS + ROTEAMENTO ═══════════
// Mapa: tabId interno ↔ slug da URL ↔ título da página
// ═══════════ MAPA DE ROTAS ═══════════
// Abas principais (mostradas na nav superior)
const TAB_ROUTES = {
  'inicio':    { slug: '',              title: 'Início',        title_en: 'Home',         desc: 'Guia completo de Saint Seiya EX (Rebirth 2): codex, team builder, tier list e roleta.', desc_en: 'Complete Saint Seiya EX (Rebirth 2) guide: codex, team builder, tier list and roulette.', private: false },
  'heroes':    { slug: 'herois',        title: 'Heróis',      title_en: 'Heroes',     desc: 'Codex completo dos 103 Cavaleiros do Zodíaco.', desc_en: 'Complete codex of the 103 Knights of the Zodiac.', private: false },
  'artifacts': { slug: 'artefatos',     title: 'Artefatos',  title_en: 'Artifacts', desc: 'Codex dos 34 artefatos lendários.', desc_en: 'Codex of the 34 legendary artifacts.', private: false },
  'cards':     { slug: 'cartas',        title: 'Cartas',     title_en: 'Cards',     desc: 'Codex de Ultimate Power Cards.', desc_en: 'Codex of Ultimate Power Cards.', private: false },
  'tier':      { slug: 'tier-list',     title: 'Tier List',  title_en: 'Tier List', desc: 'Tier list interativa dos Cavaleiros do Zodíaco.', desc_en: 'Interactive tier list of the Knights of the Zodiac.', private: false },
  'roleta':    { slug: 'roleta',        title: 'Roleta de Cavaleiros', title_en: 'Knights Roulette', desc: 'Sorteie cavaleiros e construa sua Tier List ao vivo, ideal para vídeos e lives.', desc_en: 'Spin to draw knights and build your Tier List live, perfect for videos and streams.', private: false },
  'banners':   { slug: 'banners',       title: 'Calendário de Banners', title_en: 'Banner Calendar', desc: 'Previsão da ordem de banners no servidor global, com base no Taiwan.', desc_en: 'Forecast of banner order on the global server, based on Taiwan.', private: false },
  'calculadora': { slug: 'calculadora', title: 'Calculadora de Banner', title_en: 'Banner Calculator', desc: 'Calcule tickets, fragmentos e pacotes necessários para evoluir as estrelas do cavaleiro no banner.', desc_en: 'Calculate the tickets, fragments and packs needed to evolve your knight\'s stars on the banner.', private: false },
  'team':      { slug: 'team-builder',  title: 'Team Builder', title_en: 'Team Builder', desc: 'Monte a equipe perfeita com 9 cavaleiros + 2 suportes + equipamentos.', desc_en: 'Build the perfect team with 9 knights + 2 supports + equipment.', private: false }
};

// Slug → tabId reverso
const SLUG_TO_TAB = {};
Object.entries(TAB_ROUTES).forEach(([id, info]) => {
  SLUG_TO_TAB[info.slug] = id;
});


// Aplica visualmente a aba ativa (sem mexer na URL)
// ════════════════════════════════════════════════════════════
// 📅 ABA BANNERS — modal de zoom
// ════════════════════════════════════════════════════════════
function abrirBannersModal() {
  const modal = document.getElementById('bannersModal');
  if (!modal) return;
  modal.style.display = 'flex';
  document.body.style.overflow = 'hidden'; // trava scroll do body
}
function fecharBannersModal(ev) {
  // Se clicou no conteúdo da imagem (não o fundo), não fecha — só se for no fundo ou no botão X
  if (ev && ev.target && ev.target.tagName === 'IMG') return;
  const modal = document.getElementById('bannersModal');
  if (!modal) return;
  modal.style.display = 'none';
  document.body.style.overflow = '';
}
// Fechar com tecla ESC
document.addEventListener('keydown', function(ev) {
  if (ev.key === 'Escape') {
    const modal = document.getElementById('bannersModal');
    if (modal && modal.style.display === 'flex') {
      fecharBannersModal();
    }
  }
});
// Wire-up: clique na imagem abre o modal
document.addEventListener('DOMContentLoaded', function() {
  const wrapper = document.getElementById('bannersImgWrapper');
  if (wrapper) wrapper.addEventListener('click', abrirBannersModal);
});

// Roda `fn` só depois que o navegador pintou o frame atual. Um setTimeout(0)
// sozinho não garante isso (o Chrome costuma executá-lo antes do próximo
// frame), então encadeia rAF → setTimeout: o rAF cai logo antes da pintura e o
// timer disparado dentro dele só roda depois dela.
function deferAfterPaint(fn) {
  requestAnimationFrame(function () { setTimeout(fn, 0); });
}

// Sequência de navegação entre abas. showHeroDetail/showArtifactDetail gravam
// em _detailOpenedSeq o valor vigente quando abrem: se o detalhe foi aberto
// junto com a navegação atual (ex.: card da home faz navigateToTab + show), o
// hook adiado da aba NÃO pode fechá-lo. Trocar de aba de novo muda o número e
// aí o hook volta a limpar um detalhe antigo.
let _tabNavSeq = 0;
let _detailOpenedSeq = -1;

// deferContent=true (cliques): neste frame só o botão ativo muda — o conteúdo
// antigo continua na tela e a troca pesada acontece no frame seguinte, então a
// interação medida pelo INP termina em poucos ms. Na resolução de URL
// (carregamento/popstate) a troca é imediata pra não atrasar o 1º paint.
function applyTabUI(tabId, doScroll, deferContent) {
  const btn = document.querySelector(`.tab-btn[data-tab="${tabId}"]`);
  if (!btn) return false;
  _tabNavSeq++;

  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');

  const swapContent = function () {
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    const content = document.getElementById('tab-' + tabId);
    if (content) content.classList.add('active');
    // INP: a aba responde neste frame; a renderização pesada vai pro seguinte
    deferAfterPaint(function () { runTabInitHook(tabId); });
  };
  if (deferContent) deferAfterPaint(swapContent); else swapContent();

  if (doScroll) {
    // Topo da página: o topbar fixo fica no lugar e o conteúdo aparece
    // logo abaixo (rolar até o botão o esconderia sob a barra fixa)
    window.scrollTo({top: 0, behavior: 'smooth'});
  }
  updatePageMeta(tabId);
  return true;
}

// Hooks de inicialização (preserva comportamento original)
function runTabInitHook(tabId) {
  if (tabId === 'heroes') {
    // Não fecha um detalhe aberto junto com esta mesma navegação (card da home)
    if (typeof hideHeroDetail === 'function' && _detailOpenedSeq !== _tabNavSeq) hideHeroDetail();
    if (typeof initHeroesTab === 'function') initHeroesTab();
    else if (typeof renderHeroes === 'function') renderHeroes();
  }
  if (tabId === 'artifacts' && typeof initArtifactsTab === 'function') initArtifactsTab();
  if (tabId === 'cards' && typeof initCardsTab === 'function') initCardsTab();
  if (tabId === 'tier' && typeof initTierTab === 'function') initTierTab();
  if (tabId === 'roleta' && typeof initRoletaTab === 'function') initRoletaTab();
  if (tabId === 'team' && typeof initTeamTab === 'function') initTeamTab();
}

// Atualiza title/meta da aba
function updatePageMeta(tabId) {
  const info = TAB_ROUTES[tabId];
  if (!info) return;
  // Escolhe título/descrição baseado no idioma
  const useEn = (typeof _lang !== 'undefined' && _lang === 'en');
  const titleStr = useEn && info.title_en ? info.title_en : info.title;
  const descStr  = useEn && info.desc_en  ? info.desc_en  : info.desc;
  const baseTitle = useEn
    ? 'Saint Seiya EX / Rebirth 2 — Codex, Team Builder & Tier List'
    : 'Saint Seiya EX / Rebirth 2 — Codex, Team Builder e Tier List';
  document.title = (tabId === 'inicio') ? baseTitle : `${titleStr} · Saint Seiya EX`;

  // Helper pra criar/atualizar meta tag por seletor
  const upsertMeta = (selector, attrName, attrValue, contentValue) => {
    let el = document.querySelector(selector);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attrName, attrValue);
      document.head.appendChild(el);
    }
    el.setAttribute('content', contentValue);
  };

  // Meta description
  upsertMeta('meta[name="description"]', 'name', 'description', descStr);

  // Open Graph
  upsertMeta('meta[property="og:title"]', 'property', 'og:title', document.title);
  upsertMeta('meta[property="og:description"]', 'property', 'og:description', descStr);

  // og:url e canonical (URL atual)
  const currentUrl = 'https://saintseiyaex.netlify.app' + location.pathname;
  upsertMeta('meta[property="og:url"]', 'property', 'og:url', currentUrl);
  // Canonical link
  let canonical = document.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.setAttribute('rel', 'canonical');
    document.head.appendChild(canonical);
  }
  canonical.setAttribute('href', currentUrl);

  // og:locale baseado no idioma
  const locale = useEn ? 'en_US' : (typeof _lang !== 'undefined' && _lang === 'es' ? 'es_ES' : 'pt_BR');
  upsertMeta('meta[property="og:locale"]', 'property', 'og:locale', locale);

  // Twitter Card
  upsertMeta('meta[name="twitter:title"]', 'name', 'twitter:title', document.title);
  upsertMeta('meta[name="twitter:description"]', 'name', 'twitter:description', descStr);
}

// Navega pra uma aba principal e atualiza URL
function navigateToTab(tabId, options) {
  options = options || {};
  const info = TAB_ROUTES[tabId];
  if (!info) return;

  const success = applyTabUI(tabId, options.scroll !== false, true);
  if (!success) return;

  // Atualiza URL sem recarregar
  if (!options.skipHistory) {
    const path = info.slug ? '/' + info.slug : '/';
    const newUrl = path + location.search + location.hash;
    if (location.pathname !== path) {
      history.pushState({tab: tabId}, '', newUrl);
    }
  }
}

// Resolve o que mostrar baseado na URL
function resolveRouteFromURL() {
  const path = location.pathname.replace(/^\/+|\/+$/g, '');

  // /herois/<slug> → detalhe de herói (páginas pré-renderizadas p/ SEO)
  if (path.indexOf('herois/') === 0) {
    applyTabUI('heroes', false);
    const heroSlug = path.split('/')[1] || '';
    if (typeof openHeroBySlug === 'function') openHeroBySlug(heroSlug);
    return;
  }

  // /artefatos/<slug> → detalhe de artefato (F5 mantém a página aberta)
  if (path.indexOf('artefatos/') === 0) {
    applyTabUI('artifacts', false);
    const artSlug = path.split('/')[1] || '';
    if (typeof openArtifactBySlug === 'function') openArtifactBySlug(artSlug);
    return;
  }

  // /cartas/<slug> → detalhe de carta
  if (path.indexOf('cartas/') === 0) {
    applyTabUI('cards', false);
    const cardSlug = path.split('/')[1] || '';
    if (typeof openCardBySlug === 'function') openCardBySlug(cardSlug);
    return;
  }

  // Outras rotas: aba principal pelo slug
  const tabId = SLUG_TO_TAB[path];
  if (tabId) {
    applyTabUI(tabId, false);
  } else {
    applyTabUI('inicio', false);
    if (path !== '') history.replaceState({tab: 'inicio'}, '', '/');
  }
}

// Click nas abas principais
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const target = btn.getAttribute('data-tab');
    navigateToTab(target);
  });
});

// Botões voltar/avançar do navegador
window.addEventListener('popstate', () => {
  resolveRouteFromURL();
});

// Resolve URL inicial ao carregar
document.addEventListener('DOMContentLoaded', resolveRouteFromURL);
if (document.readyState !== 'loading') {
  resolveRouteFromURL();
}

// ═══════════ UTILITÁRIOS (toast, escape, vibração) ═══════════
function escapeHtml(s) {
  return String(s||'').replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[c]);
}

// ═══════════ TOAST NOTIFICATIONS ═══════════
// Uso: toast('Mensagem'), toast('Título', 'mensagem'), toast({title, msg, type, duration, icon})
// Tipos: 'success', 'error', 'warn', 'info'
function toast(arg1, arg2, arg3) {
  let cfg;
  if (typeof arg1 === 'object' && arg1 !== null) {
    cfg = arg1;
  } else if (arg2 !== undefined) {
    cfg = { title: arg1, msg: arg2, type: arg3 };
  } else {
    cfg = { msg: arg1 };
  }

  const type = cfg.type || 'info';
  const icons = { success: '✓', error: '✗', warn: '⚠', info: 'ℹ' };
  const icon = cfg.icon || icons[type] || icons.info;
  const duration = cfg.duration || 3500;

  const container = document.getElementById('toast-container');
  if (!container) return;

  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.innerHTML = `
    <span class="toast-icon">${icon}</span>
    <div class="toast-body">
      ${cfg.title ? `<div class="toast-title">${cfg.title}</div>` : ''}
      ${cfg.msg ? `<div class="toast-msg">${cfg.msg}</div>` : ''}
    </div>
  `;

  container.appendChild(el);
  // Force reflow pra animar
  requestAnimationFrame(() => el.classList.add('show'));

  // Click pra fechar antes do tempo
  el.addEventListener('click', () => closeToast(el));

  // Auto-fechar
  setTimeout(() => closeToast(el), duration);
}

function closeToast(el) {
  if (!el || el._closing) return;
  el._closing = true;
  el.classList.remove('show');
  el.classList.add('hide');
  setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 350);
}

// ═══════════ VIBRAÇÃO NO MOBILE ═══════════
// Wrapper seguro pra navigator.vibrate (alguns navegadores não suportam)
function buzz(pattern) {
  try {
    if ('vibrate' in navigator) {
      // pattern pode ser número (ms) ou array [vibrate, pause, vibrate, ...]
      navigator.vibrate(pattern);
    }
  } catch(_) {}
}

// ═══════════ PRÉ-CARREGAR IMAGENS DOS TOP HERÓIS ═══════════
// Aproveita o tempo ocioso após o load pra baixar imagens dos cavaleiros mais usados
// (SSR + cavaleiros de ouro). Quando o usuário abrir o Codex, já está no cache do navegador.
function preloadTopHeroImages() {
  try {
    if (typeof CODEX_HEROES === 'undefined') return;
    // Pega até 24 SSR (cavaleiros de ouro + lideres) — mesma quantidade do primeiro batch lazy
    const tops = CODEX_HEROES
      .filter(h => h.rarity === 'ssr' && h.image)
      .slice(0, 24);
    tops.forEach(h => {
      const img = new Image();
      img.decoding = 'async';
      img.loading = 'lazy';
      img.src = h.image;
    });
  } catch(_) {}
}

// ═══════════════════════════════════════════════════════════════════
// ⚜ CODEX: HEROES / ARTIFACTS / TEAM BUILDER ⚜
// ═══════════════════════════════════════════════════════════════════

// 🏛️ FACÇÕES (origem do cavaleiro)
const CODEX_FACTIONS = {
  santuario: { name: 'Santuário', name_en: 'Sanctuary', name_es: 'Santuario', icon: '⚜️', color: '#d4af37' },
  submundo:  { name: 'Submundo',  name_en: 'Underworld', name_es: 'Inframundo', icon: '💀', color: '#9d4edd' },
  asgard:    { name: 'Asgard',    name_en: 'Asgard', name_es: 'Asgard', icon: '❄️', color: '#74c0fc' },
  atlantida: { name: 'Atlântida', name_en: 'Atlantis', name_es: 'Atlántida', icon: '🌊', color: '#4cc9f0' },
  outros:    { name: 'Outros',    name_en: 'Others', name_es: 'Otros', icon: '🔷', color: '#8d78c9' }
};

// 🎯 POSIÇÃO (formação)
const CODEX_POSITIONS = {
  frente: { name: 'Frente', name_en: 'Front', name_es: 'Frente', icon: '🛡️', color: '#ef476f' },
  meio:   { name: 'Meio',   name_en: 'Middle', name_es: 'Medio', icon: '⚔️', color: '#ffd166' },
  tras:   { name: 'Trás',   name_en: 'Back',  name_es: 'Atrás', icon: '🏹', color: '#06d6a0' }
};

// 💥 TIPO DE DANO
const CODEX_DAMAGE = {
  fisico: { name: 'Físico', name_en: 'Physical', name_es: 'Físico', icon: '⚔️', color: '#ff6b35' },
  mental: { name: 'Mental', name_en: 'Mental',   name_es: 'Mental', icon: '🧠', color: '#9d4edd' }
};

// 🎴 CLASSES
const CODEX_CLASSES = {
  lutador:  { name: 'Lutador',  name_en: 'Fighter', name_es: 'Luchador',  icon: '👊' },
  tanque:   { name: 'Tanque',   name_en: 'Tank',    name_es: 'Tanque',    icon: '🛡️' },
  suporte:  { name: 'Suporte',  name_en: 'Support', name_es: 'Soporte',   icon: '✨' },
  arqueiro: { name: 'Arqueiro', name_en: 'Archer',  name_es: 'Arquero',   icon: '🏹' },
  mago:     { name: 'Mago',     name_en: 'Mage',    name_es: 'Mago',      icon: '🔮' }
};

// 🌟 RARIDADES
const CODEX_RARITIES = ['ur', 'ssr', 'sr', 'r'];

// 🦸 DADOS DOS HERÓIS — edite/adicione aqui
