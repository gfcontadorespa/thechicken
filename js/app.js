import { GROUPS, TEAMS, generateGroupMatches, KNOCKOUT_MAPPING } from './data.js';

// ==========================================================================
// CONFIGURACIÓN DE ESTADO Y ALMACENAMIENTO LOCAL
// ==========================================================================
const LOCAL_STORAGE_KEY = 'polla_mesa_2026_state';

const DEFAULT_FINANCE = {
  entryFee: 10,
  currency: 'USD',
  friendsCount: 10,
  enableGroupPrize: true,
  groupPrizePercent: 15,
  payoutDistribution: 'top3',
  participantsList: []
};

let state = {
  matches: [],
  knockoutWinners: {}, // Mapea id_partido (73..104) -> teamId
  realKnockoutWinners: {}, // [NUEVO] Mapea id_partido -> teamId real
  knockoutScores: {}, // [NUEVO FASE 3]
  realKnockoutScores: {}, // [NUEVO FASE 3]
  finance: { ...DEFAULT_FINANCE }, // [NUEVO FASE 3]
  currentGroup: 'A',
  tournamentMode: 'all', // [NUEVO] 'groups' (solo fase de grupos) o 'all' (todo el torneo)
  userProfile: null // [NUEVO FASE 7]
};

let adminMode = false; // [NUEVO] Control del Modo Administrador

// Inicializar el estado de la aplicación
function initApp() {
  const savedState = localStorage.getItem(LOCAL_STORAGE_KEY);
  if (savedState) {
    try {
      const parsed = JSON.parse(savedState);
      // Validar estructura básica
      if (parsed.matches && Array.isArray(parsed.matches) && parsed.knockoutWinners) {
        state = parsed;
        
        // Inicializar nuevas propiedades si no existen
        if (state.userProfile === undefined) {
          state.userProfile = null;
        }
        if (!state.realKnockoutWinners) {
          state.realKnockoutWinners = {};
        }
        if (!state.tournamentMode) {
          state.tournamentMode = 'all';
        }
        if (!state.knockoutScores) {
          state.knockoutScores = {};
        }
        if (!state.realKnockoutScores) {
          state.realKnockoutScores = {};
        }
        if (!state.groupsViewMode) {
          state.groupsViewMode = 'groups';
        }
        if (!state.currentSelectedDay) {
          state.currentSelectedDay = '';
        }
        if (!state.finance) {
          state.finance = { ...DEFAULT_FINANCE };
        } else {
          state.finance = { ...DEFAULT_FINANCE, ...state.finance };
        }
        
        // Si por alguna razón cambiaron los partidos base, fusionar o reiniciar
        if (state.matches.length !== 72) {
          state.matches = generateGroupMatches();
          state.knockoutWinners = {};
          state.realKnockoutWinners = {};
          state.knockoutScores = {};
          state.realKnockoutScores = {};
        }
      } else {
        resetState();
      }
    } catch (e) {
      console.error("Error al cargar predicciones guardadas, reiniciando...", e);
      resetState();
    }
  } else {
    resetState();
  }

  // Asegurar inicialización de marcadores reales en los partidos si no existen
  state.matches.forEach(m => {
    if (m.realHomeScore === undefined) m.realHomeScore = null;
    if (m.realAwayScore === undefined) m.realAwayScore = null;
  });

  // Inicializar componentes de la UI
  setupTabs();
  setupCountdown();
  refreshGroupsView();
  updateProgressStats();
  updatePointsUI();
  updateTournamentStepper();
  setupStepperListeners();
  setupPDFReportListeners();
  updateDashboardGreeting();
  
  // Registrar eventos generales
  document.getElementById('btn-quick-simulate').addEventListener('click', simulateFullTournament);
  document.getElementById('btn-clear-predictions').addEventListener('click', () => {
    if (confirm('¿Estás seguro de que deseas reiniciar todos tus pronósticos y resultados reales? Esta acción no se puede deshacer.')) {
      resetState();
      saveState();
      refreshGroupsView();
      updateProgressStats();
      updatePointsUI();
      renderFinanceWidgets(); // Refrescar finanzas
      alert('Pronósticos reiniciados con éxito.');
    }
  });

  // Registrar eventos de cambio de vista de grupos (Por Grupos vs Por Días)
  const btnViewByGroups = document.getElementById('btn-view-by-groups');
  const btnViewByDays = document.getElementById('btn-view-by-days');

  if (btnViewByGroups && btnViewByDays) {
    btnViewByGroups.addEventListener('click', () => {
      if (state.groupsViewMode === 'groups') return;
      state.groupsViewMode = 'groups';
      saveState();
      refreshGroupsView();
    });

    btnViewByDays.addEventListener('click', () => {
      if (state.groupsViewMode === 'days') return;
      state.groupsViewMode = 'days';
      saveState();
      refreshGroupsView();
    });
  }

  document.getElementById('btn-simulate-group').addEventListener('click', () => {
    if (state.groupsViewMode === 'days') {
      simulateDay(state.currentSelectedDay);
    } else {
      simulateGroup(state.currentGroup);
    }
  });

  // Configurar e inicializar Módulo Financiero
  setupFinanceListeners();
  renderFinanceWidgets();

  // Configurar e inicializar Onboarding
  setupOnboarding();

  const adminOnlyPanel = document.querySelector('.admin-only-panel');
  if (adminOnlyPanel) {
    adminOnlyPanel.style.display = adminMode ? 'block' : 'none';
  }

  // Escuchar cambio del Modo Administrador
  const adminToggle = document.getElementById('admin-mode-toggle');
  adminToggle.checked = adminMode;
  adminToggle.addEventListener('change', (e) => {
    adminMode = e.target.checked;
    
    // Aplicar clase visual general si se desea
    document.body.classList.toggle('admin-active-mode', adminMode);

    const adminOnlyPanel = document.querySelector('.admin-only-panel');
    if (adminOnlyPanel) {
      adminOnlyPanel.style.display = adminMode ? 'block' : 'none';
    }
    
    // Volver a renderizar la vista actual para reflejar cambios
    selectGroup(state.currentGroup);
    
    // Si la pestaña final está activa, volver a pintar
    const bracketTab = document.getElementById('bracket');
    if (bracketTab.classList.contains('active')) {
      renderBracket();
    }

    // Refrescar finanzas (para que se cargue la cuota y ledger si cambian en admin)
    renderFinanceWidgets();
  });

  // Escuchar cambio de la Duración del Torneo
  const durationRadios = document.getElementsByName('tournament-duration');
  durationRadios.forEach(radio => {
    // Sincronizar UI con el estado guardado
    if (radio.value === state.tournamentMode) {
      radio.checked = true;
    }
    
    radio.addEventListener('change', (e) => {
      if (e.target.checked) {
        state.tournamentMode = e.target.value;
        saveState();
        applyTournamentModeUI();
        updateProgressStats();
        updatePointsUI();
        renderFinanceWidgets(); // Refrescar finanzas al cambiar duración
      }
    });
  });

  // Aplicar visibilidad de torneo inicial
  applyTournamentModeUI();

  // Guardado y Carga de archivos
  document.getElementById('btn-export').addEventListener('click', exportPredictions);
  document.getElementById('import-file').addEventListener('change', importPredictions);
}

function resetState() {
  state.matches = generateGroupMatches();
  state.knockoutWinners = {};
  state.realKnockoutWinners = {};
  state.knockoutScores = {};
  state.realKnockoutScores = {};
  state.finance = { ...DEFAULT_FINANCE, participantsList: [] };
  state.currentGroup = 'A';
  state.tournamentMode = 'all';
  state.groupsViewMode = 'groups';
  state.currentSelectedDay = '';
  state.userProfile = null;
}

function saveState() {
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
}

// Aplicar ajustes visuales según la duración elegida del torneo
function applyTournamentModeUI() {
  const bracketBtn = document.getElementById('nav-btn-bracket');
  const dashKnockoutItem = document.getElementById('knockout-progress-item');
  
  if (state.tournamentMode === 'groups') {
    bracketBtn.style.display = 'none';
    if (dashKnockoutItem) dashKnockoutItem.style.display = 'none';
    
    // Si el usuario estaba parado en el Bracket, redirigir al Dashboard
    const bracketTab = document.getElementById('bracket');
    if (bracketTab.classList.contains('active')) {
      document.querySelector('[data-tab=dashboard]').click();
    }
  } else {
    bracketBtn.style.display = 'flex';
    if (dashKnockoutItem) dashKnockoutItem.style.display = 'flex';
  }
}

// Verificar si se ha ingresado al menos un resultado oficial/real
export function hasRealResultsEntered() {
  return state.matches.some(m => m.realHomeScore !== null && m.realAwayScore !== null);
}

// Verificar si un partido está bloqueado para predicciones (5 minutos antes del kickoff)
export function isMatchLocked(kickoffIsoStr) {
  if (!kickoffIsoStr) return false;
  
  const kickoffTime = new Date(kickoffIsoStr).getTime();
  const currentTime = Date.now();
  const FIVE_MINUTES_IN_MS = 5 * 60 * 1000;
  
  return currentTime >= (kickoffTime - FIVE_MINUTES_IN_MS);
}

// ==========================================================================
// ENRUTADOR Y CONTROLADOR DE PESTAÑAS (TABS)
// ==========================================================================
function setupTabs() {
  const navButtons = document.querySelectorAll('.nav-btn');
  const tabContents = document.querySelectorAll('.tab-content');

  navButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const tabId = btn.getAttribute('data-tab');
      
      navButtons.forEach(b => b.classList.remove('active'));
      tabContents.forEach(c => c.classList.remove('active'));

      btn.classList.add('active');
      const targetContent = document.getElementById(tabId);
      if (targetContent) {
        targetContent.classList.add('active');
        targetContent.style.animation = 'fadeIn 0.4s ease-out';
      }

      // Si entra a la pestaña del bracket, renderizarlo para asegurar que esté al día
      if (tabId === 'bracket') {
        renderBracket();
      }
      
      // Si entra a la pestaña de estadísticas, actualizar
      if (tabId === 'predictions') {
        updateStatsTab();
      }
    });
  });
}

// ==========================================================================
// CONTADOR REGRESIVO (COUNTDOWN)
// ==========================================================================
function setupCountdown() {
  // Fecha oficial de inauguración: 11 de Junio, 2026, 13:00:00 (Tiempo Local)
  const targetDate = new Date('June 11, 2026 13:00:00 GMT-0600').getTime();

  function updateClock() {
    const now = new Date().getTime();
    const diff = targetDate - now;

    if (diff <= 0) {
      document.getElementById('countdown').innerHTML = `<span class="countdown-label text-emerald"><i class="fa-solid fa-futbol"></i> ¡El Mundial 2026 ha comenzado!</span>`;
      return;
    }

    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((diff % (1000 * 60)) / 1000);

    document.getElementById('days').innerText = String(days).padStart(2, '0');
    document.getElementById('hours').innerText = String(hours).padStart(2, '0');
    document.getElementById('minutes').innerText = String(minutes).padStart(2, '0');
    document.getElementById('seconds').innerText = String(seconds).padStart(2, '0');
  }

  updateClock();
  setInterval(updateClock, 1000);
}

// ==========================================================================
// VISTA 2: LÓGICA Y RENDERIZADO DE LA FASE DE GRUPOS
// ==========================================================================
// ==========================================================================
// VISTA 2: LÓGICA Y RENDERIZADO DE LA FASE DE GRUPOS Y CALENDARIO
// ==========================================================================

function getMatchDateKey(kickoffIsoStr) {
  if (!kickoffIsoStr) return '';
  const d = new Date(kickoffIsoStr);
  const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const monthLabel = months[d.getMonth()] || 'Jun';
  return `${d.getDate()} ${monthLabel}`;
}

function getUniqueGroupMatchDates() {
  const dates = new Set();
  state.matches.forEach(m => {
    if (m.phase === 'groups') {
      dates.add(getMatchDateKey(m.kickoff));
    }
  });

  // Ordenar cronológicamente basándonos en la primera coincidencia de kickoff de esa fecha
  return Array.from(dates).sort((a, b) => {
    const firstA = state.matches.find(m => m.phase === 'groups' && getMatchDateKey(m.kickoff) === a);
    const firstB = state.matches.find(m => m.phase === 'groups' && getMatchDateKey(m.kickoff) === b);
    if (!firstA || !firstB) return 0;
    return new Date(firstA.kickoff) - new Date(firstB.kickoff);
  });
}

function applyGroupsViewModeUI() {
  const btnViewByGroups = document.getElementById('btn-view-by-groups');
  const btnViewByDays = document.getElementById('btn-view-by-days');
  const layout = document.querySelector('.groups-layout');

  if (state.groupsViewMode === 'days') {
    if (btnViewByGroups) btnViewByGroups.classList.remove('active');
    if (btnViewByDays) btnViewByDays.classList.add('active');
    if (layout) layout.classList.add('view-by-days');
  } else {
    if (btnViewByGroups) btnViewByGroups.classList.add('active');
    if (btnViewByDays) btnViewByDays.classList.remove('active');
    if (layout) layout.classList.remove('view-by-days');
  }
  
  updateSimulateButtonText();
}

function updateSimulateButtonText() {
  const btn = document.getElementById('btn-simulate-group');
  if (!btn) return;
  if (state.groupsViewMode === 'days') {
    btn.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles"></i> Simular Día`;
  } else {
    btn.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles"></i> Simular Grupo`;
  }
}

function refreshGroupsView() {
  applyGroupsViewModeUI();
  renderGroupsSelector();
  
  if (state.groupsViewMode === 'days') {
    const uniqueDays = getUniqueGroupMatchDates();
    if (!state.currentSelectedDay || !uniqueDays.includes(state.currentSelectedDay)) {
      state.currentSelectedDay = uniqueDays[0] || '';
    }
    selectGroupDay(state.currentSelectedDay);
  } else {
    selectGroup(state.currentGroup || 'A');
  }
}

function renderGroupsSelector() {
  const container = document.getElementById('groups-nav-tabs');
  if (!container) return;
  container.innerHTML = '';
  
  const titleEl = document.querySelector('.groups-selector h3');

  if (state.groupsViewMode === 'groups') {
    if (titleEl) titleEl.innerText = 'Grupos';
    GROUPS.forEach(g => {
      const btn = document.createElement('button');
      btn.className = `group-tab-btn ${state.currentGroup === g ? 'active' : ''}`;
      btn.innerText = `G-${g}`;
      btn.addEventListener('click', () => selectGroup(g));
      container.appendChild(btn);
    });
  } else {
    if (titleEl) titleEl.innerText = 'Calendario';
    const uniqueDays = getUniqueGroupMatchDates();
    
    uniqueDays.forEach(day => {
      const btn = document.createElement('button');
      btn.className = `group-tab-btn ${state.currentSelectedDay === day ? 'active' : ''}`;
      btn.innerText = day;
      btn.addEventListener('click', () => selectGroupDay(day));
      container.appendChild(btn);
    });
  }
}

function selectGroup(groupChar) {
  state.currentGroup = groupChar;
  saveState();

  // Actualizar botones activos
  document.querySelectorAll('.group-tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.innerText === `G-${groupChar}`);
  });

  const titleEl = document.getElementById('current-group-title');
  if (titleEl) titleEl.innerText = `Grupo ${groupChar}`;
  
  renderGroupMatches(groupChar, false);
  calculateAndRenderStandings(groupChar);
}

function selectGroupDay(day) {
  state.currentSelectedDay = day;
  saveState();

  // Actualizar botones activos
  document.querySelectorAll('.group-tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.innerText === day);
  });

  const titleEl = document.getElementById('current-group-title');
  if (titleEl) titleEl.innerText = `Jornada: ${day}`;
  
  renderGroupMatches(day, true);
}

function renderGroupMatches(groupCharOrDay, isDay = false) {
  const container = document.getElementById('matches-list');
  if (!container) return;
  container.innerHTML = '';

  const matchesToRender = isDay 
    ? state.matches.filter(m => m.phase === 'groups' && getMatchDateKey(m.kickoff) === groupCharOrDay)
    : state.matches.filter(m => m.group === groupCharOrDay);

  matchesToRender.forEach(m => {
    const homeTeam = TEAMS[m.home];
    const awayTeam = TEAMS[m.away];

    // Verificar si el partido está bloqueado para el Participante (los administradores nunca se bloquean)
    const locked = !adminMode && isMatchLocked(m.kickoff);
    
    // Determinar qué marcadores mostramos en las casillas principales
    const showHomeScore = adminMode ? m.realHomeScore : m.homeScore;
    const showAwayScore = adminMode ? m.realAwayScore : m.awayScore;

    const matchEl = document.createElement('div');
    matchEl.className = `match-card ${locked ? 'locked' : ''} ${adminMode ? 'admin-editing' : ''}`;
    
    let infoMetaHtml = '';
    const dateLabel = isDay ? `Grupo ${m.group} &bull; ${m.date}` : m.date;
    if (adminMode) {
      infoMetaHtml = `<span>Partido #${m.id} &bull; ${dateLabel}</span> <span class="lock-tag" style="background:rgba(255,71,87,0.1); border-color:var(--danger); color:var(--danger);"><i class="fa-solid fa-user-shield"></i> RESULTADO REAL (ADMIN)</span>`;
    } else {
      infoMetaHtml = `<span>Partido #${m.id} &bull; ${dateLabel}</span> <span>${locked ? '<span class="lock-tag"><i class="fa-solid fa-lock text-danger"></i> BLOQUEADO</span>' : `<i class="fa-solid fa-map-pin"></i> ${m.stadium.split(',')[0]}`}</span>`;
    }

    // Dibujar tarjeta base
    let coreHtml = `
      <div class="match-info-meta">
        ${infoMetaHtml}
      </div>
      <div class="match-card-core">
        <div class="team-block-card">
          <span class="team-flag-emoji">${homeTeam.flag}</span>
          <span class="team-name-label" title="${homeTeam.name}">${homeTeam.name}</span>
        </div>
        
        <div class="score-inputs-wrapper">
          <input type="number" min="0" max="99" class="score-input" data-match-id="${m.id}" data-team="home" value="${showHomeScore !== null ? showHomeScore : ''}" placeholder="-" ${locked ? 'disabled' : ''}>
          <span class="score-separator">:</span>
          <input type="number" min="0" max="99" class="score-input" data-match-id="${m.id}" data-team="away" value="${showAwayScore !== null ? showAwayScore : ''}" placeholder="-" ${locked ? 'disabled' : ''}>
        </div>

        <div class="team-block-card away">
          <span class="team-flag-emoji">${awayTeam.flag}</span>
          <span class="team-name-label" title="${awayTeam.name}">${awayTeam.name}</span>
        </div>
      </div>
    `;

    // Si NO estamos en modo Admin, el partido ya se jugó en real y tenemos pronóstico hecho,
    // mostrar la comparación de puntos y resultados side-by-side
    if (!adminMode && m.realHomeScore !== null && m.realAwayScore !== null && m.homeScore !== null && m.awayScore !== null) {
      const matchPoints = calculateSingleMatchPoints(m);
      let badgeClass = 'badge-zero';
      let badgeLabel = 'Errado (+0)';
      
      if (matchPoints === 5) {
        badgeClass = 'badge-exact';
        badgeLabel = 'Exacto (+5 PTS)';
      } else if (matchPoints === 3) {
        badgeClass = 'badge-diff';
        badgeLabel = 'Diferencia (+3 PTS)';
      } else if (matchPoints === 2) {
        badgeClass = 'badge-trend';
        badgeLabel = 'Ganador (+2 PTS)';
      }

      coreHtml += `
        <div class="prediction-comparison-wrapper">
          <div class="real-score-badge">Resultado Real: <span class="score-val">${m.realHomeScore} - ${m.realAwayScore}</span></div>
          <div class="points-result-badge ${badgeClass}">${badgeLabel}</div>
        </div>
      `;
    }

    matchEl.innerHTML = coreHtml;

    // Escuchar cambios de puntuación
    const inputs = matchEl.querySelectorAll('.score-input');
    inputs.forEach(input => {
      input.addEventListener('input', (e) => {
        const matchId = parseInt(e.target.getAttribute('data-match-id'));
        const teamSide = e.target.getAttribute('data-team');
        const val = e.target.value.trim();
        const score = val === '' ? null : Math.max(0, parseInt(val));

        updateMatchScore(matchId, teamSide, score);
      });
    });

    container.appendChild(matchEl);
  });
}

function updateMatchScore(matchId, teamSide, score) {
  const matchIndex = state.matches.findIndex(m => m.id === matchId);
  if (matchIndex !== -1) {
    const match = state.matches[matchIndex];
    // Protección adicional por código (solo para participantes)
    if (!adminMode && isMatchLocked(match.kickoff)) {
      alert("Este partido ya ha comenzado o está cerrado para predicciones.");
      return;
    }

    if (adminMode) {
      // Guardar marcador real
      if (teamSide === 'home') {
        state.matches[matchIndex].realHomeScore = score;
      } else {
        state.matches[matchIndex].realAwayScore = score;
      }
    } else {
      // Guardar pronóstico del usuario
      if (teamSide === 'home') {
        state.matches[matchIndex].homeScore = score;
      } else {
        state.matches[matchIndex].awayScore = score;
      }
    }

    saveState();
    calculateAndRenderStandings(match.group);
    updateProgressStats();
    updatePointsUI();
    
    // Al cambiar la fase de grupos, los clasificados del bracket cambian de forma en vivo
    invalidateDownstreamKnockouts();
  }
}

// Calcular puntos acumulados de un único partido de grupos
function calculateSingleMatchPoints(m) {
  if (m.homeScore === null || m.awayScore === null || m.realHomeScore === null || m.realAwayScore === null) {
    return 0;
  }
  
  if (m.homeScore === m.realHomeScore && m.awayScore === m.realAwayScore) {
    return 5; // Resultado Exacto
  }
  
  const predictedDiff = m.homeScore - m.awayScore;
  const realDiff = m.realHomeScore - m.realAwayScore;
  
  const predictedWinner = predictedDiff > 0 ? 1 : (predictedDiff < 0 ? -1 : 0);
  const realWinner = realDiff > 0 ? 1 : (realDiff < 0 ? -1 : 0);

  if (predictedWinner === realWinner) {
    if (predictedDiff === realDiff) {
      return 3; // Diferencia exacta
    } else {
      return 2; // Tendencia
    }
  }
  
  return 0;
}

// ==========================================================================
// CÁLCULO DE CLASIFICACIONES DE GRUPOS (SOPORTA PREDECIDO O REAL)
// ==========================================================================
function calculateGroupStandings(groupChar, useRealResults = false) {
  const groupTeams = Object.values(TEAMS).filter(t => t.group === groupChar);
  const groupMatches = state.matches.filter(m => m.group === groupChar);

  // Inicializar estadísticas de los equipos
  const standings = {};
  groupTeams.forEach(t => {
    standings[t.id] = {
      team: t,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      gf: 0,
      gc: 0,
      gd: 0,
      pts: 0
    };
  });

  // Procesar cada partido
  groupMatches.forEach(m => {
    const homeScore = useRealResults ? m.realHomeScore : m.homeScore;
    const awayScore = useRealResults ? m.realAwayScore : m.awayScore;

    if (homeScore !== null && awayScore !== null) {
      const home = standings[m.home];
      const away = standings[m.away];

      home.played++;
      away.played++;
      home.gf += homeScore;
      home.gc += awayScore;
      away.gf += awayScore;
      away.gc += homeScore;

      if (homeScore > awayScore) {
        home.won++;
        home.pts += 3;
        away.lost++;
      } else if (homeScore < awayScore) {
        away.won++;
        away.pts += 3;
        home.lost++;
      } else {
        home.drawn++;
        home.pts += 1;
        away.drawn++;
        away.pts += 1;
      }
    }
  });

  // Calcular diferencia de goles
  Object.values(standings).forEach(s => {
    s.gd = s.gf - s.gc;
  });

  // Convertir a array y ordenar según reglas de desempate FIFA:
  const sorted = Object.values(standings).sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    if (b.gd !== a.gd) return b.gd - a.gd;
    if (b.gf !== a.gf) return b.gf - a.gf;
    return b.team.rating - a.team.rating; // Mayor rating desempata
  });

  return sorted;
}

function calculateAndRenderStandings(groupChar) {
  // Renderizar la tabla basada en Resultados Reales si hay datos reales ingresados, 
  // o si estamos activamente editando como administrador. De lo contrario, usar pronósticos.
  const useReal = adminMode || hasRealResultsEntered();
  const standings = calculateGroupStandings(groupChar, useReal);
  const tbody = document.getElementById('standings-tbody');
  tbody.innerHTML = '';

  // Obtener los mejores 3ros globales para ver si este tercer lugar entra temporalmente en zona verde
  const bestThirds = getBestThirdPlacedTeams(useReal);
  const thirdPlaceIds = bestThirds.map(s => s.team.id);

  standings.forEach((s, idx) => {
    const tr = document.createElement('tr');
    
    // Asignar clase de calificación para coloreado de bordes en CSS
    let qClass = '';
    if (idx < 2) {
      qClass = 'q-direct';
    } else if (idx === 2) {
      if (thirdPlaceIds.includes(s.team.id)) {
        qClass = 'q-third';
      } else {
        qClass = 'eliminated';
      }
    } else {
      qClass = 'eliminated';
    }

    tr.className = qClass;
    tr.innerHTML = `
      <td>${idx + 1}</td>
      <td>
        <span class="team-flag-emoji" style="margin-right:0.35rem;">${s.team.flag}</span>
        <span>${s.team.name}</span>
      </td>
      <td>${s.played}</td>
      <td>${s.won}</td>
      <td>${s.drawn}</td>
      <td>${s.lost}</td>
      <td>${s.gf}</td>
      <td>${s.gc}</td>
      <td>${s.gd >= 0 ? '+' + s.gd : s.gd}</td>
      <td class="pts-col">${s.pts}</td>
    `;
    tbody.appendChild(tr);
  });
}

// ==========================================================================
// CÁLCULO DE LOS 8 MEJORES TERCEROS
// ==========================================================================
export function getBestThirdPlacedTeams(useRealResults = false) {
  const thirds = [];

  GROUPS.forEach(g => {
    const standings = calculateGroupStandings(g, useRealResults);
    // El tercer lugar está en la posición de índice 2
    if (standings[2]) {
      thirds.push(standings[2]);
    }
  });

  // Ordenar los terceros lugares según las mismas reglas
  const sortedThirds = thirds.sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    if (b.gd !== a.gd) return b.gd - a.gd;
    if (b.gf !== a.gf) return b.gf - a.gf;
    return b.team.rating - a.team.rating;
  });

  // Retornamos los 8 mejores
  return sortedThirds.slice(0, 8);
}

// ==========================================================================
// VISTA 3: FASE DE ELIMINACIÓN DIRECTA (BRACKET)
// ==========================================================================
// VISTA 3: FASE DE ELIMINACIÓN DIRECTA (BRACKET)
// ==========================================================================
function getQualifierByLabel(label, useRealResults = false) {
  // Comprobar si es un ganador de grupo o runner-up
  if (label.match(/^[12][A-L]$/)) {
    const pos = parseInt(label.charAt(0)) - 1; // 0 para 1°, 1 para 2°
    const groupChar = label.charAt(1);
    const standings = calculateGroupStandings(groupChar, useRealResults);
    return standings[pos] ? standings[pos].team : null;
  }

  // Si es un mejor tercero
  if (label.startsWith('3° #')) {
    const rank = parseInt(label.replace('3° #', '')) - 1; // 0 a 7
    const bestThirds = getBestThirdPlacedTeams(useRealResults);
    return bestThirds[rank] ? bestThirds[rank].team : null;
  }

  return null;
}

function resolveKnockoutTeam(matchId, side, useRealResults = false) {
  const matchConfig = KNOCKOUT_MAPPING[matchId];
  if (!matchConfig) return null;

  const label = side === 'home' ? matchConfig.homeLabel : matchConfig.awayLabel;

  // Si la etiqueta es un calificador directo del grupo o mejor tercero
  if (label.match(/^[12][A-L]$/) || label.startsWith('3° #')) {
    return getQualifierByLabel(label, useRealResults);
  }

  // Si la etiqueta depende de un partido previo
  if (label.startsWith('Ganador')) {
    const prevMatch = Object.entries(KNOCKOUT_MAPPING).find(([id, conf]) => {
      return conf.nextMatchId === matchId && conf.nextSide === side;
    });

    if (prevMatch) {
      const prevMatchId = parseInt(prevMatch[0]);
      // En modo de resultados reales, el clasificado viene de la copa real de eliminación
      const prevWinnerId = useRealResults ? state.realKnockoutWinners[prevMatchId] : state.knockoutWinners[prevMatchId];
      return prevWinnerId ? TEAMS[prevWinnerId] : null;
    }
  }

  if (label.startsWith('Perdedor Semifinal')) {
    const semiId = label.endsWith('1') ? 101 : 102;
    const semiWinnerId = useRealResults ? state.realKnockoutWinners[semiId] : state.knockoutWinners[semiId];
    if (!semiWinnerId) return null; // No se ha jugado la semifinal

    // El perdedor es el equipo de la semifinal que NO es el ganador
    const homeTeam = resolveKnockoutTeam(semiId, 'home', useRealResults);
    const awayTeam = resolveKnockoutTeam(semiId, 'away', useRealResults);

    if (homeTeam && awayTeam) {
      return semiWinnerId === homeTeam.id ? awayTeam : homeTeam;
    }
  }

  return null;
}

function renderBracket() {
  // En el modo en vivo (Opción 2), los casilleros Ronda de 32 del bracket 
  // se alimentan de los resultados reales del grupo de la Copa del Mundo, 
  // no de las predicciones del usuario.
  // Pero si el Admin aún no ha ingresado resultados reales (antes del mundial), 
  // permitimos que se previsualice con las predicciones del usuario.
  const useRealForStandings = hasRealResultsEntered() || adminMode;

  renderStageColumn('stage-r32', 73, 88, useRealForStandings);
  renderStageColumn('stage-r16', 89, 96, useRealForStandings);
  renderStageColumn('stage-qf', 97, 100, useRealForStandings);
  renderStageColumn('stage-sf', 101, 102, useRealForStandings);

  // Renderizar la Final y Tercer puesto
  renderFinalsCard(103, useRealForStandings); // Tercer Puesto
  renderFinalsCard(104, useRealForStandings); // Final

  // Renderizar Campeón Mundial
  updateChampionDisplay();
}

function renderStageColumn(elementId, startId, endId, useRealForStandings = false) {
  const col = document.getElementById(elementId);
  col.innerHTML = '';

  for (let matchId = startId; matchId <= endId; matchId++) {
    const config = KNOCKOUT_MAPPING[matchId];
    
    // El equipo disponible viene de la clasificación en vivo real o predict
    const homeTeam = resolveKnockoutTeam(matchId, 'home', useRealForStandings);
    const awayTeam = resolveKnockoutTeam(matchId, 'away', useRealForStandings);
    
    // Obtener marcadores y ganador desempate
    const scoresObj = adminMode ? state.realKnockoutScores[matchId] : state.knockoutScores[matchId];
    const homeScore = (scoresObj && scoresObj.homeScore !== null && scoresObj.homeScore !== undefined) ? scoresObj.homeScore : null;
    const awayScore = (scoresObj && scoresObj.awayScore !== null && scoresObj.awayScore !== undefined) ? scoresObj.awayScore : null;
    const penWinner = (scoresObj && scoresObj.penWinner !== null && scoresObj.penWinner !== undefined) ? scoresObj.penWinner : null;

    // Determinar ganador
    let winnerId = null;
    if (homeScore !== null && awayScore !== null) {
      if (homeScore > awayScore && homeTeam) {
        winnerId = homeTeam.id;
      } else if (homeScore < awayScore && awayTeam) {
        winnerId = awayTeam.id;
      } else if (homeScore === awayScore) {
        winnerId = penWinner;
      }
    } else {
      winnerId = adminMode ? state.realKnockoutWinners[matchId] : state.knockoutWinners[matchId];
    }

    // Verificar si el partido de eliminación está bloqueado (solo admin edita en locked)
    const locked = !adminMode && isMatchLocked(config.kickoff);

    const card = document.createElement('div');
    card.className = `bracket-match-card ${locked ? 'locked' : ''} ${adminMode ? 'admin-editing' : ''}`;
    
    let isHomeWinner = winnerId && homeTeam && winnerId === homeTeam.id;
    let isAwayWinner = winnerId && awayTeam && winnerId === awayTeam.id;

    let showHomePenTag = '';
    let showAwayPenTag = '';
    
    if (homeScore !== null && awayScore !== null && homeScore === awayScore) {
      if (isHomeWinner) {
        showHomePenTag = `<span class="penalties-winner-tag"><i class="fa-solid fa-star"></i> PEN</span>`;
      } else if (isAwayWinner) {
        showAwayPenTag = `<span class="penalties-winner-tag"><i class="fa-solid fa-star"></i> PEN</span>`;
      }
    }

    // Crear bloque visual
    card.innerHTML = `
      <div class="bracket-match-meta">
        <span>Partido #${matchId} &bull; ${config.date}</span>
        <span title="${config.stadium}">
          ${locked ? '<i class="fa-solid fa-lock text-danger"></i>' : (adminMode ? '<i class="fa-solid fa-user-shield text-danger"></i>' : '<i class="fa-solid fa-map-pin"></i>')} ${config.stadium.split(',')[0]}
        </span>
      </div>
      
      <div class="bracket-team-slot ${isHomeWinner ? 'winner' : ''} ${winnerId && !isHomeWinner && homeTeam ? 'loser' : ''} ${locked ? 'locked-slot' : ''}" data-match-id="${matchId}" data-team-id="${homeTeam ? homeTeam.id : ''}">
        <div class="team-slot-info" style="display:flex; align-items:center;">
          <span class="team-slot-flag">${homeTeam ? homeTeam.flag : '⚪'}</span>
          <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:85px;">${homeTeam ? homeTeam.name : config.homeLabel}</span>
          ${homeScore !== null && awayScore !== null && homeScore === awayScore && !winnerId && homeTeam && awayTeam ? '<span class="penalties-badge">PEN</span>' : ''}
          ${showHomePenTag}
        </div>
        <div class="bracket-score-wrapper">
          <input type="number" min="0" max="99" class="bracket-score-input" data-match-id="${matchId}" data-team="home" value="${homeScore !== null ? homeScore : ''}" placeholder="-" ${locked || !homeTeam || !awayTeam ? 'disabled' : ''}>
          ${isHomeWinner && homeScore === null ? '<i class="fa-solid fa-circle-check winner-icon"></i>' : ''}
        </div>
      </div>

      <div class="bracket-team-slot ${isAwayWinner ? 'winner' : ''} ${winnerId && !isAwayWinner && awayTeam ? 'loser' : ''} ${locked ? 'locked-slot' : ''}" data-match-id="${matchId}" data-team-id="${awayTeam ? awayTeam.id : ''}">
        <div class="team-slot-info" style="display:flex; align-items:center;">
          <span class="team-slot-flag">${awayTeam ? awayTeam.flag : '⚪'}</span>
          <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:85px;">${awayTeam ? awayTeam.name : config.awayLabel}</span>
          ${homeScore !== null && awayScore !== null && homeScore === awayScore && !winnerId && homeTeam && awayTeam ? '<span class="penalties-badge">PEN</span>' : ''}
          ${showAwayPenTag}
        </div>
        <div class="bracket-score-wrapper">
          <input type="number" min="0" max="99" class="bracket-score-input" data-match-id="${matchId}" data-team="away" value="${awayScore !== null ? awayScore : ''}" placeholder="-" ${locked || !homeTeam || !awayTeam ? 'disabled' : ''}>
          ${isAwayWinner && awayScore === null ? '<i class="fa-solid fa-circle-check winner-icon"></i>' : ''}
        </div>
      </div>
    `;

    // Evitar burbujeo en inputs y capturar cambio de marcador
    const inputs = card.querySelectorAll('.bracket-score-input');
    inputs.forEach(input => {
      input.addEventListener('click', (e) => {
        e.stopPropagation();
      });
      
      input.addEventListener('input', (e) => {
        e.stopPropagation();
        const mId = parseInt(e.target.getAttribute('data-match-id'));
        const teamSide = e.target.getAttribute('data-team');
        const val = e.target.value.trim();
        const score = val === '' ? null : Math.max(0, parseInt(val));
        
        updateKnockoutScore(mId, teamSide, score);
      });
    });

    // Eventos de selección de ganadores si no está bloqueado
    if (!locked) {
      card.querySelectorAll('.bracket-team-slot').forEach(slot => {
        slot.addEventListener('click', () => {
          const teamId = slot.getAttribute('data-team-id');
          if (teamId) {
            advanceKnockoutTeam(matchId, teamId);
          }
        });
      });
    }

    col.appendChild(card);
  }
}

function renderFinalsCard(matchId, useRealForStandings = false) {
  const container = document.getElementById(`match-${matchId}`);
  container.innerHTML = '';

  const config = KNOCKOUT_MAPPING[matchId];
  const homeTeam = resolveKnockoutTeam(matchId, 'home', useRealForStandings);
  const awayTeam = resolveKnockoutTeam(matchId, 'away', useRealForStandings);
  
  // Obtener marcadores y ganador desempate
  const scoresObj = adminMode ? state.realKnockoutScores[matchId] : state.knockoutScores[matchId];
  const homeScore = (scoresObj && scoresObj.homeScore !== null && scoresObj.homeScore !== undefined) ? scoresObj.homeScore : null;
  const awayScore = (scoresObj && scoresObj.awayScore !== null && scoresObj.awayScore !== undefined) ? scoresObj.awayScore : null;
  const penWinner = (scoresObj && scoresObj.penWinner !== null && scoresObj.penWinner !== undefined) ? scoresObj.penWinner : null;

  // Determinar ganador
  let winnerId = null;
  if (homeScore !== null && awayScore !== null) {
    if (homeScore > awayScore && homeTeam) {
      winnerId = homeTeam.id;
    } else if (homeScore < awayScore && awayTeam) {
      winnerId = awayTeam.id;
    } else if (homeScore === awayScore) {
      winnerId = penWinner;
    }
  } else {
    winnerId = adminMode ? state.realKnockoutWinners[matchId] : state.knockoutWinners[matchId];
  }

  // Verificar bloqueo (5 minutos antes)
  const locked = !adminMode && isMatchLocked(config.kickoff);

  container.className = `bracket-match-card ${locked ? 'locked' : ''} ${adminMode ? 'admin-editing' : ''}`;
  
  let isHomeWinner = winnerId && homeTeam && winnerId === homeTeam.id;
  let isAwayWinner = winnerId && awayTeam && winnerId === awayTeam.id;

  let showHomePenTag = '';
  let showAwayPenTag = '';
  
  if (homeScore !== null && awayScore !== null && homeScore === awayScore) {
    if (isHomeWinner) {
      showHomePenTag = `<span class="penalties-winner-tag"><i class="fa-solid fa-trophy text-gold"></i> PEN</span>`;
    } else if (isAwayWinner) {
      showAwayPenTag = `<span class="penalties-winner-tag"><i class="fa-solid fa-trophy text-gold"></i> PEN</span>`;
    }
  }

  container.innerHTML = `
    <div class="bracket-match-meta">
      <span>Partido #${matchId} &bull; ${config.date}</span>
      <span title="${config.stadium}">
        ${locked ? '<i class="fa-solid fa-lock text-danger"></i>' : (adminMode ? '<i class="fa-solid fa-user-shield text-danger"></i>' : '<i class="fa-solid fa-map-pin"></i>')} ${config.stadium.split(',')[0]}
      </span>
    </div>
    
    <div class="bracket-team-slot ${isHomeWinner ? 'winner' : ''} ${winnerId && !isHomeWinner && homeTeam ? 'loser' : ''} ${locked ? 'locked-slot' : ''}" data-match-id="${matchId}" data-team-id="${homeTeam ? homeTeam.id : ''}">
      <div class="team-slot-info" style="display:flex; align-items:center;">
        <span class="team-slot-flag">${homeTeam ? homeTeam.flag : '⚪'}</span>
        <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:85px;">${homeTeam ? homeTeam.name : config.homeLabel}</span>
        ${homeScore !== null && awayScore !== null && homeScore === awayScore && !winnerId && homeTeam && awayTeam ? '<span class="penalties-badge">PEN</span>' : ''}
        ${showHomePenTag}
      </div>
      <div class="bracket-score-wrapper">
        <input type="number" min="0" max="99" class="bracket-score-input" data-match-id="${matchId}" data-team="home" value="${homeScore !== null ? homeScore : ''}" placeholder="-" ${locked || !homeTeam || !awayTeam ? 'disabled' : ''}>
        ${isHomeWinner && homeScore === null ? '<i class="fa-solid fa-trophy winner-icon text-gold"></i>' : ''}
      </div>
    </div>

    <div class="bracket-team-slot ${isAwayWinner ? 'winner' : ''} ${winnerId && !isAwayWinner && awayTeam ? 'loser' : ''} ${locked ? 'locked-slot' : ''}" data-match-id="${matchId}" data-team-id="${awayTeam ? awayTeam.id : ''}">
      <div class="team-slot-info" style="display:flex; align-items:center;">
        <span class="team-slot-flag">${awayTeam ? awayTeam.flag : '⚪'}</span>
        <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:85px;">${awayTeam ? awayTeam.name : config.awayLabel}</span>
        ${homeScore !== null && awayScore !== null && homeScore === awayScore && !winnerId && homeTeam && awayTeam ? '<span class="penalties-badge">PEN</span>' : ''}
        ${showAwayPenTag}
      </div>
      <div class="bracket-score-wrapper">
        <input type="number" min="0" max="99" class="bracket-score-input" data-match-id="${matchId}" data-team="away" value="${awayScore !== null ? awayScore : ''}" placeholder="-" ${locked || !homeTeam || !awayTeam ? 'disabled' : ''}>
        ${isAwayWinner && awayScore === null ? '<i class="fa-solid fa-trophy winner-icon text-gold"></i>' : ''}
      </div>
    </div>
  `;

  // Evitar burbujeo en inputs y capturar cambio de marcador
  const inputs = container.querySelectorAll('.bracket-score-input');
  inputs.forEach(input => {
    input.addEventListener('click', (e) => {
      e.stopPropagation();
    });
    
    input.addEventListener('input', (e) => {
      e.stopPropagation();
      const mId = parseInt(e.target.getAttribute('data-match-id'));
      const teamSide = e.target.getAttribute('data-team');
      const val = e.target.value.trim();
      const score = val === '' ? null : Math.max(0, parseInt(val));
      
      updateKnockoutScore(mId, teamSide, score);
    });
  });

  if (!locked) {
    container.querySelectorAll('.bracket-team-slot').forEach(slot => {
      slot.addEventListener('click', () => {
        const teamId = slot.getAttribute('data-team-id');
        if (teamId) {
          advanceKnockoutTeam(matchId, teamId);
        }
      });
    });
  }
}

function updateKnockoutScore(matchId, teamSide, score) {
  const config = KNOCKOUT_MAPPING[matchId];
  if (config && !adminMode && isMatchLocked(config.kickoff)) {
    alert("Este partido de eliminación directa está bloqueado para predicciones.");
    return;
  }

  const scoresDict = adminMode ? state.realKnockoutScores : state.knockoutScores;
  if (!scoresDict[matchId]) {
    scoresDict[matchId] = { homeScore: null, awayScore: null, penWinner: null };
  }

  if (teamSide === 'home') {
    scoresDict[matchId].homeScore = score;
  } else {
    scoresDict[matchId].awayScore = score;
  }

  // Calcular el ganador a partir del marcador
  const homeTeam = resolveKnockoutTeam(matchId, 'home', adminMode || hasRealResultsEntered());
  const awayTeam = resolveKnockoutTeam(matchId, 'away', adminMode || hasRealResultsEntered());
  
  const hScore = scoresDict[matchId].homeScore;
  const aScore = scoresDict[matchId].awayScore;

  let autoWinnerId = null;
  if (hScore !== null && aScore !== null) {
    if (hScore > aScore && homeTeam) {
      autoWinnerId = homeTeam.id;
      scoresDict[matchId].penWinner = null; // Borrar penalti si ya no es empate
    } else if (hScore < aScore && awayTeam) {
      autoWinnerId = awayTeam.id;
      scoresDict[matchId].penWinner = null; // Borrar penalti si ya no es empate
    } else if (hScore === aScore) {
      // Si es empate, mantener el penWinner anterior si sigue siendo válido
      const prevPenWinner = scoresDict[matchId].penWinner;
      if (prevPenWinner && homeTeam && prevPenWinner === homeTeam.id) {
        autoWinnerId = homeTeam.id;
      } else if (prevPenWinner && awayTeam && prevPenWinner === awayTeam.id) {
        autoWinnerId = awayTeam.id;
      } else {
        autoWinnerId = null; // Requiere selección manual de penales
      }
    }
  }

  // Sincronizar con el ganador oficial/predict del bracket
  if (adminMode) {
    if (autoWinnerId) {
      state.realKnockoutWinners[matchId] = autoWinnerId;
    } else {
      delete state.realKnockoutWinners[matchId];
    }
  } else {
    if (autoWinnerId) {
      state.knockoutWinners[matchId] = autoWinnerId;
    } else {
      delete state.knockoutWinners[matchId];
    }
  }

  saveState();
  invalidateDownstreamMatchesFrom(matchId);
  saveState();
  renderBracket();
  updateProgressStats();
  updatePointsUI();
}

function advanceKnockoutTeam(matchId, winnerTeamId) {
  const config = KNOCKOUT_MAPPING[matchId];
  if (config && !adminMode && isMatchLocked(config.kickoff)) {
    alert("Este partido de eliminación directa está bloqueado para predicciones.");
    return;
  }

  const scoresDict = adminMode ? state.realKnockoutScores : state.knockoutScores;
  const scores = scoresDict[matchId];
  const homeScore = scores ? scores.homeScore : null;
  const awayScore = scores ? scores.awayScore : null;

  if (homeScore !== null && awayScore !== null) {
    if (homeScore === awayScore) {
      // Definición por penales: guardar el ganador de penales
      scores.penWinner = winnerTeamId;
      if (adminMode) {
        state.realKnockoutWinners[matchId] = winnerTeamId;
      } else {
        state.knockoutWinners[matchId] = winnerTeamId;
      }
    } else {
      // Si no es un empate, el ganador ya está definido por goles reglamentarios.
      return; 
    }
  } else {
    // Flujo tradicional directo (sin marcadores ingresados)
    if (adminMode) {
      state.realKnockoutWinners[matchId] = winnerTeamId;
    } else {
      state.knockoutWinners[matchId] = winnerTeamId;
    }
  }
  
  saveState();
  invalidateDownstreamMatchesFrom(matchId);
  saveState();
  renderBracket();
  updateProgressStats();
  updatePointsUI();
}

// Limpia las elecciones posteriores en el bracket si el equipo clasificado cambia
function invalidateDownstreamMatchesFrom(matchId) {
  const matchConfig = KNOCKOUT_MAPPING[matchId];
  if (!matchConfig || !matchConfig.nextMatchId) return;

  const nextMatchId = matchConfig.nextMatchId;
  const currentNextWinner = state.knockoutWinners[nextMatchId];

  // Si el ganador del siguiente partido ya no está en los dos equipos posibles del siguiente partido, se borra
  const possibleHome = resolveKnockoutTeam(nextMatchId, 'home');
  const possibleAway = resolveKnockoutTeam(nextMatchId, 'away');

  if (currentNextWinner) {
    if ((!possibleHome || currentNextWinner !== possibleHome.id) && 
        (!possibleAway || currentNextWinner !== possibleAway.id)) {
      delete state.knockoutWinners[nextMatchId];
      // Continuar en cascada
      invalidateDownstreamMatchesFrom(nextMatchId);
    }
  }

  // De forma especial, si cambiamos ganadores en las Semifinales (101 o 102), el partido de Tercer Puesto (103) también se ve afectado
  if (matchId === 101 || matchId === 102) {
    const thirdWinner = state.knockoutWinners[103];
    if (thirdWinner) {
      const thirdHome = resolveKnockoutTeam(103, 'home');
      const thirdAway = resolveKnockoutTeam(103, 'away');
      if ((!thirdHome || thirdWinner !== thirdHome.id) && 
          (!thirdAway || thirdWinner !== thirdAway.id)) {
        delete state.knockoutWinners[103];
      }
    }
  }
}

// Invalida todo el bracket ante un cambio en la fase de grupos
function invalidateDownstreamKnockouts() {
  // Comprobamos si el equipo que estaba asignado en la ronda de 32 sigue existiendo en el slot.
  // Si los nombres cambiaron debido a las clasificaciones de los grupos, borramos el ganador registrado en la R32.
  let changed = false;

  for (let matchId = 73; matchId <= 88; matchId++) {
    const winnerId = state.knockoutWinners[matchId];
    if (winnerId) {
      const home = resolveKnockoutTeam(matchId, 'home');
      const away = resolveKnockoutTeam(matchId, 'away');

      // Si el ganador guardado ya no coincide con ninguno de los dos nuevos equipos calificados
      if ((!home || winnerId !== home.id) && (!away || winnerId !== away.id)) {
        delete state.knockoutWinners[matchId];
        changed = true;
        invalidateDownstreamMatchesFrom(matchId);
      }
    }
  }

  if (changed) {
    saveState();
    renderBracket();
  }
}

function updateChampionDisplay() {
  const display = document.getElementById('champion-display');
  const nameEl = document.getElementById('champion-team-name');
  
  const finalWinnerId = state.knockoutWinners[104];
  if (finalWinnerId) {
    const champion = TEAMS[finalWinnerId];
    nameEl.innerHTML = `<span class="team-slot-flag" style="font-size:1.8rem; margin-right:0.5rem;">${champion.flag}</span> ${champion.name}`;
    display.style.borderColor = 'var(--gold)';
    display.style.boxShadow = '0 0 40px rgba(255, 215, 0, 0.25)';
  } else {
    nameEl.innerText = 'Por Definir';
    display.style.borderColor = 'var(--border-glass)';
    display.style.boxShadow = 'var(--shadow-panel)';
  }
}

// ==========================================================================
// SIMULADOR DE PARTIDOS E INTELIGENCIA ARTIFICIAL (RATING-BASED SIMULATION)
// ==========================================================================

// Simular un grupo individual basado en el FIFA Rating
function simulateGroup(groupChar) {
  const groupMatches = state.matches.filter(m => m.group === groupChar);

  groupMatches.forEach(m => {
    const homeTeam = TEAMS[m.home];
    const awayTeam = TEAMS[m.away];

    // Simular puntuación considerando sus ratings FIFA
    // El rating promedio es de 60 a 90.
    const homeWeight = homeTeam.rating + 5; // Ligera ventaja de localía en emparejamientos
    const awayWeight = awayTeam.rating;

    const diff = homeWeight - awayWeight; // Diferencia
    
    // Ruletas aleatorias de goles
    // Un promedio de 1 a 3 goles por partido
    let homeGoals = Math.max(0, Math.floor((Math.random() * 2.8) + (diff / 10)));
    let awayGoals = Math.max(0, Math.floor((Math.random() * 2.8) - (diff / 10)));

    // Forzar límites sensatos
    if (homeGoals > 9) homeGoals = 9;
    if (awayGoals > 9) awayGoals = 9;

    m.homeScore = homeGoals;
    m.awayScore = awayGoals;
  });

  saveState();
  selectGroup(groupChar);
  updateProgressStats();
  invalidateDownstreamKnockouts();
  alert(`Grupo ${groupChar} simulado exitosamente basado en el ranking FIFA.`);
}

// Simular todo el torneo de principio a fin de forma inteligente
function simulateFullTournament() {
  if (!confirm('Esta opción simulará automáticamente todos los 104 partidos del torneo (Grupos y Eliminatorias) en función del Ranking FIFA. ¿Deseas continuar?')) {
    return;
  }

  // 1. Simular Fase de Grupos
  state.matches.forEach(m => {
    const homeTeam = TEAMS[m.home];
    const awayTeam = TEAMS[m.away];
    const diff = (homeTeam.rating + 3) - awayTeam.rating;
    
    let homeGoals = Math.max(0, Math.floor((Math.random() * 2.5) + (diff / 12)));
    let awayGoals = Math.max(0, Math.floor((Math.random() * 2.5) - (diff / 12)));

    if (homeGoals > 8) homeGoals = 8;
    if (awayGoals > 8) awayGoals = 8;

    m.homeScore = homeGoals;
    m.awayScore = awayGoals;
  });

  saveState();
  invalidateDownstreamKnockouts();

  // 2. Simular Fase Eliminatoria paso a paso en cascada
  const stages = [
    { start: 73, end: 88 }, // Ronda de 32
    { start: 89, end: 96 }, // Ronda de 16
    { start: 97, end: 100 },// Cuartos
    { start: 101, end: 102 },// Semis
    { start: 103, end: 104 } // Finales
  ];

  stages.forEach(stage => {
    for (let id = stage.start; id <= stage.end; id++) {
      const homeTeam = resolveKnockoutTeam(id, 'home');
      const awayTeam = resolveKnockoutTeam(id, 'away');

      if (homeTeam && awayTeam) {
        const homeWeight = homeTeam.rating;
        const awayWeight = awayTeam.rating;
        
        // Simular goles reglamentarios (de 0 a 6)
        const diff = homeWeight - awayWeight;
        let homeGoals = Math.max(0, Math.floor((Math.random() * 2.2) + (diff / 18)));
        let awayGoals = Math.max(0, Math.floor((Math.random() * 2.2) - (diff / 18)));
        
        if (homeGoals > 6) homeGoals = 6;
        if (awayGoals > 6) awayGoals = 6;

        let penWinner = null;
        let winner = null;

        if (homeGoals > awayGoals) {
          winner = homeTeam.id;
        } else if (homeGoals < awayGoals) {
          winner = awayTeam.id;
        } else {
          // Empate: definir por penaltis proporcional al rating
          const total = homeWeight + awayWeight;
          winner = (Math.random() * total) < homeWeight ? homeTeam.id : awayTeam.id;
          penWinner = winner;
        }

        // Guardar en predicciones
        state.knockoutScores[id] = {
          homeScore: homeGoals,
          awayScore: awayGoals,
          penWinner: penWinner
        };
        state.knockoutWinners[id] = winner;
      }
    }
  });

  saveState();
  
  // Refrescar vistas
  selectGroup(state.currentGroup);
  renderBracket();
  updateProgressStats();
  
  alert('¡El Mundial completo ha sido simulado! Navega por las pestañas para ver los clasificados y el campeón.');
}

// ==========================================================================
// PANELES DE ESTADÍSTICAS Y PROGRESO GENERAL
function updateProgressStats() {
  let groupPredicted = 0;
  state.matches.forEach(m => {
    if (m.homeScore !== null && m.awayScore !== null) {
      groupPredicted++;
    }
  });

  const isGroupsOnly = state.tournamentMode === 'groups';
  let knockoutPredicted = 0;
  if (!isGroupsOnly) {
    knockoutPredicted = Object.keys(state.knockoutWinners).length;
  }
  
  const totalPredicted = groupPredicted + knockoutPredicted;
  const maxMatches = isGroupsOnly ? 72 : 104;
  const percentage = Math.round((totalPredicted / maxMatches) * 100);

  // Actualizar etiquetas en la interfaz
  document.getElementById('groups-prog').innerText = `${groupPredicted} / 72`;
  
  const koProg = document.getElementById('knockout-prog');
  if (koProg) koProg.innerText = `${knockoutPredicted} / 32`;
  
  document.getElementById('total-prog').innerText = `${totalPredicted} / ${maxMatches}`;
  document.getElementById('progress-percentage').innerText = `${percentage}%`;

  // Actualizar anillo SVG
  const bar = document.getElementById('progress-circle-bar');
  if (bar) {
    const radius = bar.r.baseVal.value;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference - (percentage / 100) * circumference;
    bar.style.strokeDashoffset = offset;
  }

  // Actualizar el stepper de avance del torneo
  updateTournamentStepper();
}

function updateStatsTab() {
  let wins = 0;
  let draws = 0;
  let totalGoals = 0;
  let predictedCount = 0;

  state.matches.forEach(m => {
    if (m.homeScore !== null && m.awayScore !== null) {
      predictedCount++;
      totalGoals += (m.homeScore + m.awayScore);

      if (m.homeScore > m.awayScore || m.homeScore < m.awayScore) {
        wins++;
      } else {
        draws++;
      }
    }
  });

  const avgGoals = predictedCount > 0 ? (totalGoals / predictedCount).toFixed(2) : '0.00';

  document.getElementById('stat-wins').innerText = wins;
  document.getElementById('stat-draws').innerText = draws;
  document.getElementById('stat-goals').innerText = totalGoals;
  document.getElementById('stat-avg-goals').innerText = avgGoals;
}

// ==========================================================================
// EXPORTACIÓN E IMPORTACIÓN EN JSON
// ==========================================================================
function exportPredictions() {
  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state));
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute("href", dataStr);
  
  // Nombre de archivo con la marca solicitada
  downloadAnchor.setAttribute("download", "the_chicken_2026_picks.json");
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
}

function importPredictions(e) {
  const fileReader = new FileReader();
  const file = e.target.files[0];

  if (!file) return;

  document.getElementById('import-file-name').innerText = file.name;

  fileReader.onload = function(event) {
    try {
      const parsed = JSON.parse(event.target.result);
      
      if (parsed.matches && Array.isArray(parsed.matches) && parsed.knockoutWinners) {
        state = parsed;
        
        // Sincronizar nuevas propiedades de importaciones antiguas
        if (state.userProfile === undefined) state.userProfile = null;
        if (!state.realKnockoutWinners) state.realKnockoutWinners = {};
        if (!state.tournamentMode) state.tournamentMode = 'all';
        if (!state.knockoutScores) state.knockoutScores = {};
        if (!state.realKnockoutScores) state.realKnockoutScores = {};
        if (!state.finance) {
          state.finance = { ...DEFAULT_FINANCE };
        } else {
          state.finance = { ...DEFAULT_FINANCE, ...state.finance };
        }
        
        saveState();
        
        // Recargar vistas completas
        refreshGroupsView();
        renderBracket();
        applyTournamentModeUI();
        updateProgressStats();
        updatePointsUI();
        
        // Sincronizar selectores de radio UI
        const durationRadios = document.getElementsByName('tournament-duration');
        durationRadios.forEach(radio => {
          if (radio.value === state.tournamentMode) {
            radio.checked = true;
          }
        });

        // Sincronizar e inicializar inputs de finanzas en Modo Admin
        const entryFeeInput = document.getElementById('admin-entry-fee');
        const currencySelect = document.getElementById('admin-currency');
        const friendsCountInput = document.getElementById('admin-friends-count');
        const payoutDistSelect = document.getElementById('admin-payout-dist');
        const enableGroupPrizeCheckbox = document.getElementById('admin-enable-group-prize');

        if (entryFeeInput) entryFeeInput.value = state.finance.entryFee;
        if (currencySelect) currencySelect.value = state.finance.currency;
        if (friendsCountInput) friendsCountInput.value = state.finance.friendsCount;
        if (payoutDistSelect) payoutDistSelect.value = state.finance.payoutDistribution;
        if (enableGroupPrizeCheckbox) enableGroupPrizeCheckbox.checked = state.finance.enableGroupPrize;

        renderFinanceWidgets();
        
        alert('Polla importada con éxito de forma local.');
      } else {
        alert('El archivo no posee el formato válido de una polla mundialista.');
      }
    } catch (err) {
      alert('Ocurrió un error al procesar el archivo JSON.');
      console.error(err);
    }
  };

  fileReader.readAsText(file);
}

// ==========================================================================
// MOTOR DE PUNTUACIÓN EN VIVO (LIVE POINTS ENGINE)
// ==========================================================================

// Calcular puntos acumulados del participante
export function calculateUserPoints() {
  let points = 0;

  // 1. Fase de Grupos: Compara marcadores del usuario contra reales oficiales
  state.matches.forEach(m => {
    points += calculateSingleMatchPoints(m);
  });

  // 2. Fase Final (Bracket): solo si el torneo no está en modo grupos
  if (state.tournamentMode === 'all') {
    Object.keys(state.knockoutWinners).forEach(mId => {
      const matchId = parseInt(mId);
      const predictedWinner = state.knockoutWinners[matchId];
      const realWinner = state.realKnockoutWinners[matchId];

      if (predictedWinner && realWinner && predictedWinner === realWinner) {
        // Puntos oficiales progresivos por ronda de eliminación
        if (matchId >= 73 && matchId <= 88) points += 5;       // R32
        else if (matchId >= 89 && matchId <= 96) points += 10;   // R16
        else if (matchId >= 97 && matchId <= 100) points += 20;  // QF
        else if (matchId >= 101 && matchId <= 102) points += 40; // SF
        else if (matchId === 103) points += 60;                  // 3er Puesto
        else if (matchId === 104) points += 100;                 // Final
      }
    });

    // 3. Puntos por marcador de eliminación directa (Fase Final)
    for (let matchId = 73; matchId <= 104; matchId++) {
      const pred = state.knockoutScores[matchId];
      const real = state.realKnockoutScores[matchId];

      if (pred && real && pred.homeScore !== null && pred.awayScore !== null && real.homeScore !== null && real.awayScore !== null) {
        if (pred.homeScore === real.homeScore && pred.awayScore === real.awayScore) {
          points += 5; // Exacto
        } else {
          const predDiff = pred.homeScore - pred.awayScore;
          const realDiff = real.homeScore - real.awayScore;
          
          const predW = predDiff > 0 ? 1 : (predDiff < 0 ? -1 : 0);
          const realW = realDiff > 0 ? 1 : (realDiff < 0 ? -1 : 0);

          if (predW === realW) {
            if (predDiff === realDiff) {
              points += 3; // Diferencia
            } else {
              points += 2; // Tendencia
            }
          }
        }
      }
    }
  }

  return points;
}

// Actualizar widgets de puntos en la cabecera y el tablero principal
export function updatePointsUI() {
  const pointsVal = calculateUserPoints();
  const hasReal = hasRealResultsEntered();

  // Widget del Header
  const headerWidget = document.getElementById('points-badge-header');
  const headerVal = document.getElementById('header-points-value');
  if (headerWidget && headerVal) {
    headerVal.innerText = pointsVal;
    headerWidget.style.display = hasReal ? 'flex' : 'none';
  }

  // Widget del Dashboard
  const dashWidget = document.getElementById('points-dashboard-item');
  const dashVal = document.getElementById('dashboard-points-value');
  if (dashWidget && dashVal) {
    dashVal.innerText = `${pointsVal} Pts`;
    dashWidget.style.display = hasReal ? 'flex' : 'none';
  }
}

// Inicializar la aplicación al cargar
window.addEventListener('DOMContentLoaded', initApp);
export { initApp };

// ==========================================================================
// FASE 3: MODULO FINANCIERO Y DE PREMIOS (CASH LEAGUE)
// ==========================================================================

function formatCurrency(value) {
  const currency = state.finance.currency || 'USD';
  const symbols = { USD: '$', COP: '$', MXN: '$', CLP: '$', EUR: '€' };
  const symbol = symbols[currency] || '$';
  
  if (currency === 'COP' || currency === 'CLP') {
    return `${symbol}${Math.round(value).toLocaleString('es-CO')}`;
  }
  return `${symbol}${value.toFixed(2)}`;
}

function renderFinanceWidgets() {
  const f = state.finance;
  
  // Mostrar bolsa de premios en el Dashboard
  const cashCard = document.getElementById('dashboard-cash-pool-card');
  if (cashCard) {
    cashCard.style.display = 'flex';
  }

  // Cálculos matemáticos
  const totalPot = f.friendsCount * f.entryFee;
  const paidCount = f.participantsList.filter(p => p.paid).length;
  const collected = paidCount * f.entryFee;
  const pending = Math.max(0, totalPot - collected);

  // Actualizar pozo acumulado en UI
  const poolTotalVal = document.getElementById('cash-pool-total-value');
  const poolCollVal = document.getElementById('cash-pool-collected-value');
  const poolPendVal = document.getElementById('cash-pool-pending-value');

  if (poolTotalVal) poolTotalVal.innerText = formatCurrency(totalPot);
  if (poolCollVal) poolCollVal.innerText = formatCurrency(collected);
  if (poolPendVal) poolPendVal.innerText = formatCurrency(pending);

  // Calcular premios desglosados
  let groupPrize = 0;
  let remainingPot = totalPot;
  const isGroupsOnly = state.tournamentMode === 'groups';

  // Ocultar configuración en el panel admin si es solo fase de grupos
  const groupPrizeConfigWrapper = document.getElementById('admin-group-prize-config-wrapper');
  if (groupPrizeConfigWrapper) {
    groupPrizeConfigWrapper.style.display = isGroupsOnly ? 'none' : 'block';
  }

  if (!isGroupsOnly && f.enableGroupPrize) {
    groupPrize = totalPot * (f.groupPrizePercent / 100);
    remainingPot = totalPot - groupPrize;
  }

  // Elementos de desglose
  const groupPrizeItem = document.getElementById('payout-group-prize-item');
  const groupPrizeVal = document.getElementById('payout-group-prize-value');
  
  if (!isGroupsOnly && f.enableGroupPrize && groupPrizeItem && groupPrizeVal) {
    groupPrizeItem.style.display = 'flex';
    groupPrizeVal.innerText = formatCurrency(groupPrize);
  } else if (groupPrizeItem) {
    groupPrizeItem.style.display = 'none';
  }

  const top1Item = document.getElementById('payout-top1-item');
  const top1Val = document.getElementById('payout-top1-value');
  const top2Item = document.getElementById('payout-top2-item');
  const top2Val = document.getElementById('payout-top2-value');
  const top3Item = document.getElementById('payout-top3-item');
  const top3Val = document.getElementById('payout-top3-value');

  if (f.payoutDistribution === 'top1') {
    if (top1Item) {
      top1Item.style.display = 'flex';
      top1Val.innerText = formatCurrency(remainingPot);
    }
    if (top2Item) top2Item.style.display = 'none';
    if (top3Item) top3Item.style.display = 'none';
  } else if (f.payoutDistribution === 'top2') {
    if (top1Item) {
      top1Item.style.display = 'flex';
      top1Val.innerText = formatCurrency(remainingPot * 0.70);
    }
    if (top2Item) {
      top2Item.style.display = 'flex';
      top2Val.innerText = formatCurrency(remainingPot * 0.30);
    }
    if (top3Item) top3Item.style.display = 'none';
  } else if (f.payoutDistribution === 'top3') {
    if (top1Item) {
      top1Item.style.display = 'flex';
      top1Val.innerText = formatCurrency(remainingPot * 0.60);
    }
    if (top2Item) {
      top2Item.style.display = 'flex';
      top2Val.innerText = formatCurrency(remainingPot * 0.30);
    }
    if (top3Item) {
      top3Item.style.display = 'flex';
      top3Val.innerText = formatCurrency(remainingPot * 0.10);
    }
  }

  // Renderizar Libro de Caja (Admin)
  const tbody = document.getElementById('ledger-tbody');
  if (tbody) {
    tbody.innerHTML = '';
    
    if (f.participantsList.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 1rem;">No hay amigos registrados.</td></tr>`;
    } else {
      f.participantsList.forEach((p, idx) => {
        const tr = document.createElement('tr');
        tr.style.borderBottom = '1px solid rgba(255,255,255,0.02)';
        
        const badgeClass = p.paid ? 'paid' : 'pending';
        const badgeLabel = p.paid ? 'Cobrado' : 'Pendiente';
        
        tr.innerHTML = `
          <td style="padding: 0.45rem 0.5rem; font-weight: 500; text-align: left;">${p.name}</td>
          <td style="padding: 0.45rem 0.5rem; text-align: left;">${formatCurrency(f.entryFee)}</td>
          <td style="padding: 0.45rem 0.5rem; text-align: left;">
            <span class="ledger-status-badge ${badgeClass}" data-idx="${idx}">${badgeLabel}</span>
          </td>
          <td style="padding: 0.45rem 0.5rem; text-align: center;">
            <button class="btn-delete-friend" data-idx="${idx}"><i class="fa-solid fa-trash-can"></i></button>
          </td>
        `;
        
        // Listener para cambiar estado de pago
        tr.querySelector('.ledger-status-badge').addEventListener('click', (e) => {
          const index = parseInt(e.target.getAttribute('data-idx'));
          state.finance.participantsList[index].paid = !state.finance.participantsList[index].paid;
          saveState();
          renderFinanceWidgets();
        });

        // Listener para borrar amigo
        tr.querySelector('.btn-delete-friend').addEventListener('click', (e) => {
          const index = parseInt(e.currentTarget.getAttribute('data-idx'));
          if (confirm(`¿Estás seguro de que deseas eliminar a ${state.finance.participantsList[index].name}?`)) {
            state.finance.participantsList.splice(index, 1);
            saveState();
            renderFinanceWidgets();
          }
        });

        tbody.appendChild(tr);
      });
    }
  }
}

function draftInviteEmail(friendName = '') {
  const f = state.finance;
  const totalPot = f.friendsCount * f.entryFee;
  const isGroupsOnly = state.tournamentMode === 'groups';
  
  let groupPrize = 0;
  let remainingPot = totalPot;
  if (!isGroupsOnly && f.enableGroupPrize) {
    groupPrize = totalPot * (f.groupPrizePercent / 100);
    remainingPot = totalPot - groupPrize;
  }
  
  const currency = f.currency || 'USD';
  
  let payoutText = '';
  if (f.payoutDistribution === 'top1') {
    payoutText = `- 🥇 1° Puesto: ${remainingPot.toLocaleString()} ${currency} (100% del pozo)\n`;
  } else if (f.payoutDistribution === 'top2') {
    payoutText = `- 🥇 1° Puesto: ${(remainingPot * 0.7).toLocaleString()} ${currency} (70%)\n` +
                 `- 🥈 2° Puesto: ${(remainingPot * 0.3).toLocaleString()} ${currency} (30%)\n`;
  } else if (f.payoutDistribution === 'top3') {
    payoutText = `- 🥇 1° Puesto: ${(remainingPot * 0.6).toLocaleString()} ${currency} (60%)\n` +
                 `- 🥈 2° Puesto: ${(remainingPot * 0.3).toLocaleString()} ${currency} (30%)\n` +
                 `- 🥉 3° Puesto: ${(remainingPot * 0.1).toLocaleString()} ${currency} (10%)\n`;
  }

  let phaseText = '';
  if (!isGroupsOnly && f.enableGroupPrize) {
    phaseText = `¡Además, hay un mini-bono de ${groupPrize.toLocaleString()} ${currency} (${f.groupPrizePercent}% del pozo) para el ganador de la Fase de Grupos!\n\n`;
  }

  const salutation = friendName ? `¡Hola, ${friendName}!` : '¡Hola!';

  const emailBody = `${salutation}

Te invito a unirte a mi quiniela mundialista en "The Chicken" 🏆🐔.

Detalles del torneo de la mesa:
- Cuota de entrada: ${f.entryFee.toLocaleString()} ${currency}
- Total de participantes esperados: ${f.friendsCount}
- Pozo total estimado: ${totalPot.toLocaleString()} ${currency}

Distribución de Premios del Podio Final:
${payoutText}
${phaseText}Para registrar tus pronósticos y comenzar a jugar, ingresa a la plataforma web de The Chicken.

¡Mucha suerte y que gane el mejor! ⚽🔥`;

  return emailBody;
}

function setupFinanceListeners() {
  // Inputs de Configuración
  const entryFeeInput = document.getElementById('admin-entry-fee');
  const currencySelect = document.getElementById('admin-currency');
  const friendsCountInput = document.getElementById('admin-friends-count');
  const payoutDistSelect = document.getElementById('admin-payout-dist');
  const enableGroupPrizeCheckbox = document.getElementById('admin-enable-group-prize');

  // Sincronizar inputs iniciales con el estado
  if (entryFeeInput) entryFeeInput.value = state.finance.entryFee;
  if (currencySelect) currencySelect.value = state.finance.currency;
  if (friendsCountInput) friendsCountInput.value = state.finance.friendsCount;
  if (payoutDistSelect) payoutDistSelect.value = state.finance.payoutDistribution;
  if (enableGroupPrizeCheckbox) enableGroupPrizeCheckbox.checked = state.finance.enableGroupPrize;

  // Registrar listeners de cambio
  if (entryFeeInput) {
    entryFeeInput.addEventListener('change', (e) => {
      state.finance.entryFee = Math.max(0, parseFloat(e.target.value) || 0);
      saveState();
      renderFinanceWidgets();
    });
  }

  if (currencySelect) {
    currencySelect.addEventListener('change', (e) => {
      state.finance.currency = e.target.value;
      saveState();
      renderFinanceWidgets();
    });
  }

  if (friendsCountInput) {
    friendsCountInput.addEventListener('change', (e) => {
      state.finance.friendsCount = Math.max(1, parseInt(e.target.value) || 1);
      saveState();
      renderFinanceWidgets();
    });
  }

  if (payoutDistSelect) {
    payoutDistSelect.addEventListener('change', (e) => {
      state.finance.payoutDistribution = e.target.value;
      saveState();
      renderFinanceWidgets();
    });
  }

  if (enableGroupPrizeCheckbox) {
    enableGroupPrizeCheckbox.addEventListener('change', (e) => {
      state.finance.enableGroupPrize = e.target.checked;
      saveState();
      renderFinanceWidgets();
    });
  }

  // Botón "Agregar Amigo" y formulario
  const btnAdd = document.getElementById('btn-add-participant');
  const addForm = document.getElementById('ledger-add-form');
  const btnCancel = document.getElementById('btn-cancel-participant');
  const btnSave = document.getElementById('btn-save-participant');
  const inputName = document.getElementById('new-participant-name');

  if (btnAdd && addForm) {
    btnAdd.addEventListener('click', () => {
      addForm.style.display = 'block';
      if (inputName) {
        inputName.value = '';
        inputName.focus();
      }
    });
  }

  if (btnCancel && addForm) {
    btnCancel.addEventListener('click', () => {
      addForm.style.display = 'none';
    });
  }

  if (btnSave && addForm && inputName) {
    btnSave.addEventListener('click', () => {
      const name = inputName.value.trim();
      if (name) {
        state.finance.participantsList.push({ name, paid: false });
        saveState();
        addForm.style.display = 'none';
        renderFinanceWidgets();
      }
    });
  }

  // Soporte para Enter en el input de nombre
  if (inputName && btnSave) {
    inputName.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        btnSave.click();
      }
    });
  }

  // Módulo de Invitaciones por Email (Admin Invite)
  const btnEmailInvite = document.getElementById('btn-email-invite');
  const inviteModal = document.getElementById('admin-invite-modal');
  const inviteEmailBody = document.getElementById('invite-email-body');
  const inviteRecipientInput = document.getElementById('invite-email-recipient');
  const btnCloseInviteModal = document.getElementById('btn-close-invite-modal');
  const btnSendEmailInvite = document.getElementById('btn-send-email-invite');

  if (btnEmailInvite && inviteModal) {
    btnEmailInvite.addEventListener('click', () => {
      inviteModal.style.display = 'flex';
      if (inviteEmailBody) {
        inviteEmailBody.value = draftInviteEmail();
      }
      if (inviteRecipientInput) {
        inviteRecipientInput.value = '';
        inviteRecipientInput.focus();
      }
    });
  }

  if (btnCloseInviteModal && inviteModal) {
    btnCloseInviteModal.addEventListener('click', () => {
      inviteModal.style.display = 'none';
    });
  }

  if (btnSendEmailInvite && inviteModal && inviteRecipientInput && inviteEmailBody) {
    btnSendEmailInvite.addEventListener('click', () => {
      const recipient = inviteRecipientInput.value.trim();
      const subject = encodeURIComponent('Invitación a unirte a The Chicken 🏆🐔');
      const body = encodeURIComponent(inviteEmailBody.value);
      
      window.open(`mailto:${recipient}?subject=${subject}&body=${body}`);
      inviteModal.style.display = 'none';
    });
  }
}

// ==========================================================================
// FASE 4: ONBOARDING INTERACTIVO DUAL (TUTORIALES)
// ==========================================================================

const PARTICIPANT_TOUR_STEPS = [
  {
    title: "🏆 ¡Bienvenido Participante!",
    desc: "Esta guía interactiva te enseñará a dominar tu quiniela en 5 pasos rápidos. ¡Vamos allá!",
    targetSelector: null,
    tab: "dashboard"
  },
  {
    title: "⚽ Pronosticar Grupos",
    desc: "Aquí verás los partidos de cada grupo. Escribe tus marcadores y mira cómo se actualiza la clasificación en directo en tiempo real. Recuerda: ¡los pronósticos se bloquean 5 minutos antes de iniciar el partido! (Marcado con candado rojo).",
    targetSelector: "#matches-list",
    tab: "groups"
  },
  {
    title: "🌳 El Bracket de Eliminatorias",
    desc: "¡La fase final es interactiva! Predice marcadores y si hay empate, haz clic en el equipo para clasificarlo por penales (marcado con 🏆 PEN). Avanzarás tu llave dinámicamente hasta coronar al campeón mundial.",
    targetSelector: "#bracket-container",
    tab: "bracket"
  },
  {
    title: "💰 La Bolsa de Premios de la Mesa",
    desc: "Aquí puedes ver el pozo acumulado estimado de tu mesa, cuánto se ha cobrado realmente y el desglose de lo que ganará el Campeón de la Fase de Grupos (bono intermedio) y el podio final del torneo.",
    targetSelector: "#dashboard-cash-pool-card",
    tab: "dashboard"
  },
  {
    title: "💾 Guardar y Compartir Polla",
    desc: "Tu progreso se guarda automáticamente en tu navegador. Una vez completes tus pronósticos, ven aquí para descargar tu archivo JSON de la polla y enviárselo a tu organizador.",
    targetSelector: ".save-management-card",
    tab: "predictions"
  }
];

const ADMIN_TOUR_STEPS = [
  {
    id: "welcome",
    title: "🔧 ¡Bienvenido Organizador!",
    desc: "Esta guía interactiva te mostrará cómo administrar la cuota de dinero y los resultados reales del mundial en vivo. ¡Comencemos!",
    targetSelector: null,
    tab: "dashboard"
  },
  {
    id: "toggle",
    title: "🔌 Interruptor del Modo Admin",
    desc: "Este es tu panel secreto. Al encenderlo, toda la aplicación se transforma para capturar los Resultados Reales del Mundial en vez de tus predicciones.",
    targetSelector: ".admin-nav-toggle-wrapper",
    tab: "dashboard"
  },
  {
    id: "rules",
    title: "⚙️ Ajustar Reglas de Premios",
    desc: "Define la cuota de entrada y cuántos amigos jugarán. Puedes activar el premio del 15% para el Ganador de la Fase de Grupos y seleccionar el reparto del podio final.",
    targetSelector: ".finance-settings-section",
    tab: "dashboard"
  },
  {
    id: "ledger",
    title: "📖 Libro de Caja y Cobros",
    desc: "Lleva tus cuentas de forma impecable. Agrega amigos, haz clic en Cobrado/Pendiente y usa el nuevo botón 'Enviar Invitación' para pre-redactar correos personalizados con los montos y premios de la mesa, y enviárselos por email.",
    targetSelector: ".finance-ledger-section",
    tab: "dashboard"
  },
  {
    id: "results",
    title: "📊 Cargar Resultados Reales",
    desc: "Cuando se juegue un partido real, ve a la fase de grupos o al bracket con el Modo Admin activo e ingresa los marcadores reales. El sistema calculará la tabla verídica y otorgará puntos automáticos a todos.",
    targetSelector: "#matches-list",
    tab: "groups"
  },
  {
    id: "security",
    title: "🔒 Validar Pronósticos (Antitrampas)",
    desc: "Cada participante puede generar un PDF oficial de sus pronósticos con una Firma de Seguridad SHA-256 única. Como administrador, puedes solicitar este reporte antes del torneo y verificar la firma para garantizar que nadie altere sus predicciones a mitad de camino.",
    targetSelector: ".save-management-card",
    tab: "predictions"
  }
];

let activeTour = null; // 'participant' o 'admin'
let currentTourStep = 0;
let previousAdminModeVal = false;
let currentTourSteps = [];
let tourLeagueModeSelected = 'cash'; // 'cash' o 'fun'

function updateDashboardGreeting() {
  const welcomeTitle = document.getElementById('welcome-title');
  if (welcomeTitle) {
    if (state.userProfile) {
      const favTeam = TEAMS[state.userProfile.favoriteTeam];
      const flag = favTeam ? favTeam.flag : '🏆';
      welcomeTitle.innerHTML = `¡Hola, ${state.userProfile.firstName}! ${flag}`;
    } else {
      welcomeTitle.innerHTML = `Bienvenido a The Chicken 🐔🏆⚽`;
    }
  }
}

const COUNTRIES = [
  { code: 'mex', name: 'México', flag: '🇲🇽' },
  { code: 'col', name: 'Colombia', flag: '🇨🇴' },
  { code: 'ven', name: 'Venezuela', flag: '🇻🇪' },
  { code: 'ecu', name: 'Ecuador', flag: '🇪🇨' },
  { code: 'per', name: 'Perú', flag: '🇵🇪' },
  { code: 'arg', name: 'Argentina', flag: '🇦🇷' },
  { code: 'esp', name: 'España', flag: '🇪🇸' },
  { code: 'usa', name: 'Estados Unidos', flag: '🇺🇸' },
  { code: 'can', name: 'Canadá', flag: '🇨🇦' },
  { code: 'chi', name: 'Chile', flag: '🇨🇱' },
  { code: 'uru', name: 'Uruguay', flag: '🇺🇾' },
  { code: 'bra', name: 'Brasil', flag: '🇧🇷' },
  { code: 'crc', name: 'Costa Rica', flag: '🇨🇷' },
  { code: 'pan', name: 'Panamá', flag: '🇵🇦' },
  { code: 'bol', name: 'Bolivia', flag: '🇧🇴' },
  { code: 'pry', name: 'Paraguay', flag: '🇵🇾' },
  { code: 'dom', name: 'República Dominicana', flag: '🇩🇴' },
  { code: 'gtm', name: 'Guatemala', flag: '🇬🇹' },
  { code: 'slv', name: 'El Salvador', flag: '🇸🇻' },
  { code: 'hnd', name: 'Honduras', flag: '🇭🇳' },
  { code: 'nic', name: 'Nicaragua', flag: '🇳🇮' },
  { code: 'cub', name: 'Cuba', flag: '🇨🇺' },
  { code: 'pri', name: 'Puerto Rico', flag: '🇵🇷' },
  { code: 'hti', name: 'Haití', flag: '🇭🇹' },
  { code: 'other', name: 'Otro / Internacional', flag: '🌍' }
];

function setupOnboarding() {
  const welcomeModal = document.getElementById('onboarding-welcome-modal');
  const profileModal = document.getElementById('onboarding-profile-modal');
  
  // Populate favorite team dropdown in profile modal
  const favTeamSelect = document.getElementById('profile-favorite-team');
  if (favTeamSelect) {
    favTeamSelect.innerHTML = '<option value="" disabled selected>Selecciona tu equipo favorito...</option>' + 
      Object.values(TEAMS)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(t => `<option value="${t.id}">${t.flag} ${t.name}</option>`)
        .join('');
  }

  // Populate country dropdown dynamically and alphabetically sorted
  const profileCountrySelect = document.getElementById('profile-country');
  if (profileCountrySelect) {
    profileCountrySelect.innerHTML = '<option value="" disabled selected>Selecciona tu país...</option>' + 
      [...COUNTRIES]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(c => `<option value="${c.name}">${c.flag} ${c.name}</option>`).join('');
      
    // Pre-selección inteligente basada en la zona horaria del sistema del usuario (Zero API lag)
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    let detectedCountry = '';
    if (timezone) {
      if (timezone.includes('Mexico')) detectedCountry = 'México';
      else if (timezone.includes('Bogota') || timezone.includes('Colombia')) detectedCountry = 'Colombia';
      else if (timezone.includes('Caracas') || timezone.includes('Venezuela')) detectedCountry = 'Venezuela';
      else if (timezone.includes('Guayaquil') || timezone.includes('Ecuador')) detectedCountry = 'Ecuador';
      else if (timezone.includes('Lima') || timezone.includes('Peru')) detectedCountry = 'Perú';
      else if (timezone.includes('Buenos_Aires') || timezone.includes('Argentina')) detectedCountry = 'Argentina';
      else if (timezone.includes('Madrid') || timezone.includes('Spain')) detectedCountry = 'España';
      else if (timezone.includes('Santiago') || timezone.includes('Chile')) detectedCountry = 'Chile';
      else if (timezone.includes('Montevideo') || timezone.includes('Uruguay')) detectedCountry = 'Uruguay';
      else if (timezone.includes('New_York') || timezone.includes('Los_Angeles') || timezone.includes('Chicago') || timezone.includes('America/Denver') || timezone.includes('America/Phoenix')) detectedCountry = 'Estados Unidos';
      else if (timezone.includes('Toronto') || timezone.includes('Vancouver')) detectedCountry = 'Canadá';
      else if (timezone.includes('Sao_Paulo')) detectedCountry = 'Brasil';
      else if (timezone.includes('Costa_Rica')) detectedCountry = 'Costa Rica';
      else if (timezone.includes('Panama')) detectedCountry = 'Panamá';
      else if (timezone.includes('La_Paz')) detectedCountry = 'Bolivia';
      else if (timezone.includes('Asuncion')) detectedCountry = 'Paraguay';
      else if (timezone.includes('Santo_Domingo')) detectedCountry = 'República Dominicana';
      else if (timezone.includes('Guatemala')) detectedCountry = 'Guatemala';
      else if (timezone.includes('El_Salvador')) detectedCountry = 'El Salvador';
      else if (timezone.includes('Tegucigalpa')) detectedCountry = 'Honduras';
      else if (timezone.includes('Managua')) detectedCountry = 'Nicaragua';
      else if (timezone.includes('Havana')) detectedCountry = 'Cuba';
      else if (timezone.includes('Puerto_Rico')) detectedCountry = 'Puerto Rico';
      else if (timezone.includes('Port-au-Prince')) detectedCountry = 'Haití';
    }
    
    if (detectedCountry) {
      profileCountrySelect.value = detectedCountry;
    }
  }

  if (state.onboardingCompleted === undefined) {
    state.onboardingCompleted = false;
  }

  // Comprobar si el perfil de usuario existe
  if (!state.userProfile) {
    // Mostrar modal de registro obligatoriamente
    if (profileModal) {
      profileModal.style.display = 'flex';
    }
    if (welcomeModal) {
      welcomeModal.style.display = 'none';
    }
  } else {
    // Si ya existe el perfil, aplicar el saludo personalizado
    updateDashboardGreeting();
    
    // Y si no ha completado el tour, mostrar el de bienvenida
    if (!state.onboardingCompleted) {
      if (welcomeModal) {
        welcomeModal.style.display = 'flex';
      }
    }
  }

  // Enlazar botón de guardar perfil
  const btnSaveProfile = document.getElementById('btn-save-profile');
  if (btnSaveProfile) {
    btnSaveProfile.addEventListener('click', () => {
      const firstName = document.getElementById('profile-firstname').value.trim();
      const lastName = document.getElementById('profile-lastname').value.trim();
      const country = document.getElementById('profile-country').value.trim();
      const favoriteTeam = document.getElementById('profile-favorite-team').value;

      if (!firstName || !lastName || !country || !favoriteTeam) {
        alert('Por favor completa todos los campos del perfil.');
        return;
      }

      state.userProfile = {
        firstName,
        lastName,
        country,
        favoriteTeam
      };
      
      saveState();
      updateDashboardGreeting();
      
      if (profileModal) {
        profileModal.style.display = 'none';
      }
      
      // Lanzar el tour de bienvenida si no se ha completado
      if (!state.onboardingCompleted) {
        if (welcomeModal) {
          welcomeModal.style.display = 'flex';
        }
      }
    });
  }

  // Enlazar botones del modal de bienvenida
  const btnStartParticipant = document.getElementById('btn-start-participant-tour');
  const btnStartAdmin = document.getElementById('btn-start-admin-tour');
  const btnSkip = document.getElementById('btn-skip-onboarding');

  if (btnStartParticipant) {
    btnStartParticipant.addEventListener('click', () => {
      welcomeModal.style.display = 'none';
      startTour('participant');
    });
  }

  if (btnStartAdmin) {
    btnStartAdmin.addEventListener('click', () => {
      welcomeModal.style.display = 'none';
      startTour('admin');
    });
  }

  if (btnSkip) {
    btnSkip.addEventListener('click', () => {
      welcomeModal.style.display = 'none';
      state.onboardingCompleted = true;
      saveState();
    });
  }

  // Enlazar botones de control del Tour
  const btnNext = document.getElementById('btn-tour-next');
  const btnBack = document.getElementById('btn-tour-back');
  const btnClose = document.getElementById('btn-tour-close');

  if (btnNext) {
    btnNext.addEventListener('click', nextTourStep);
  }

  if (btnBack) {
    btnBack.addEventListener('click', prevTourStep);
  }

  if (btnClose) {
    btnClose.addEventListener('click', stopTour);
  }

  // Enlazar disparadores manuales en la pestaña de Reglamento
  const btnRestartParticipant = document.getElementById('btn-restart-tour-participant');
  const btnRestartAdmin = document.getElementById('btn-restart-tour-admin');

  if (btnRestartParticipant) {
    btnRestartParticipant.addEventListener('click', () => {
      document.querySelector('[data-tab=dashboard]').click();
      startTour('participant');
    });
  }

  if (btnRestartAdmin) {
    btnRestartAdmin.addEventListener('click', () => {
      document.querySelector('[data-tab=dashboard]').click();
      startTour('admin');
    });
  }
}

function startTour(tourType) {
  activeTour = tourType;
  currentTourStep = 0;
  previousAdminModeVal = adminMode;

  const controller = document.getElementById('onboarding-tour-controller');
  if (controller) {
    controller.style.display = 'flex';
  }

  if (tourType === 'admin') {
    setAdminModeVal(true);
    tourLeagueModeSelected = 'cash'; // Por defecto iniciamos en cash
    currentTourSteps = [...ADMIN_TOUR_STEPS];
  } else {
    setAdminModeVal(false);
    currentTourSteps = [...PARTICIPANT_TOUR_STEPS];
  }

  renderTourStep();
}

function setAdminModeVal(val) {
  adminMode = val;
  const adminToggle = document.getElementById('admin-mode-toggle');
  if (adminToggle) adminToggle.checked = val;
  document.body.classList.toggle('admin-active-mode', val);
  
  const adminOnlyPanel = document.querySelector('.admin-only-panel');
  if (adminOnlyPanel) {
    adminOnlyPanel.style.display = val ? 'block' : 'none';
  }
  
  selectGroup(state.currentGroup);
  renderFinanceWidgets();
}

function stopTour() {
  clearOnboardingHighlights();

  const controller = document.getElementById('onboarding-tour-controller');
  if (controller) {
    controller.style.display = 'none';
  }

  setAdminModeVal(previousAdminModeVal);

  activeTour = null;
  state.onboardingCompleted = true;
  saveState();
}

function nextTourStep() {
  if (currentTourStep < currentTourSteps.length - 1) {
    currentTourStep++;
    renderTourStep();
  } else {
    stopTour();
    alert("¡Felicidades! Has completado el tour introductorio. ¡Ahora estás listo para dominar The Chicken!");
  }
}

function prevTourStep() {
  if (currentTourStep > 0) {
    currentTourStep--;
    renderTourStep();
  }
}

function clearOnboardingHighlights() {
  document.querySelectorAll('.onboarding-highlight-participant, .onboarding-highlight-admin').forEach(el => {
    el.classList.remove('onboarding-highlight-participant');
    el.classList.remove('onboarding-highlight-admin');
  });
}

function renderTourStep() {
  const steps = currentTourSteps;
  const step = steps[currentTourStep];

  clearOnboardingHighlights();

  if (step.tab) {
    const tabButton = document.querySelector(`[data-tab=${step.tab}]`);
    if (tabButton) {
      tabButton.click();
    }
  }

  const titleEl = document.getElementById('onboarding-step-title');
  const descEl = document.getElementById('onboarding-step-desc');
  const counterEl = document.getElementById('onboarding-step-counter');
  const badgeEl = document.getElementById('onboarding-tour-badge');

  if (titleEl) titleEl.innerText = step.title;
  
  if (descEl) {
    if (step.id === 'toggle') {
      descEl.innerHTML = step.desc + `
        <div class="tour-choice-container" style="margin-top: 0.75rem; border-top: 1px solid rgba(255,255,255,0.05); padding-top: 0.75rem;">
          <p style="font-weight: 600; font-size: 0.72rem; color: var(--text-primary); margin-bottom: 0.5rem; text-align: left;">¿Será una liga cash (de pago/premios) o gratis por diversión?</p>
          <div style="display: flex; gap: 0.5rem; justify-content: stretch;">
            <button class="btn btn-sm" id="btn-tour-cash" style="flex: 1; padding: 0.35rem 0.5rem; font-size: 0.65rem; border-radius: 6px; font-weight: 600; cursor: pointer; transition: all 0.2s;">
              💰 Liga Cash
            </button>
            <button class="btn btn-sm" id="btn-tour-fun" style="flex: 1; padding: 0.35rem 0.5rem; font-size: 0.65rem; border-radius: 6px; font-weight: 600; cursor: pointer; transition: all 0.2s;">
              ⚽ Diversión
            </button>
          </div>
          <div id="tour-choice-feedback" style="margin-top: 0.5rem; font-size: 0.68rem; line-height: 1.35; font-style: italic; display: none; text-align: left; padding: 0.35rem; background: rgba(255,255,255,0.02); border-radius: 4px; border-left: 2px solid rgba(255,255,255,0.1);"></div>
        </div>
      `;
      
      const btnCash = document.getElementById('btn-tour-cash');
      const btnFun = document.getElementById('btn-tour-fun');
      const feedbackEl = document.getElementById('tour-choice-feedback');
      
      const updateTourModeUI = (mode) => {
        tourLeagueModeSelected = mode;
        if (mode === 'cash') {
          btnCash.style.background = 'rgba(255, 215, 0, 0.15)';
          btnCash.style.border = '1px solid var(--gold)';
          btnCash.style.color = 'var(--gold)';
          
          btnFun.style.background = 'rgba(255,255,255,0.03)';
          btnFun.style.border = '1px solid rgba(255,255,255,0.1)';
          btnFun.style.color = 'var(--text-secondary)';
          
          if (feedbackEl) {
            feedbackEl.innerText = "¡Excelente! Sabemos que con algo de motivación la polla se pone mejor 🐔🏆. Continuaremos con la configuración de premios y el libro de caja.";
            feedbackEl.style.display = 'block';
            feedbackEl.style.borderColor = 'var(--gold)';
            feedbackEl.style.color = 'var(--gold)';
          }
          
          currentTourSteps = [...ADMIN_TOUR_STEPS];
        } else {
          btnCash.style.background = 'rgba(255,255,255,0.03)';
          btnCash.style.border = '1px solid rgba(255,255,255,0.1)';
          btnCash.style.color = 'var(--text-secondary)';
          
          btnFun.style.background = 'rgba(0, 240, 118, 0.15)';
          btnFun.style.border = '1px solid var(--emerald)';
          btnFun.style.color = 'var(--emerald)';
          
          if (feedbackEl) {
            feedbackEl.innerText = "¡Súper! Jugar gratis por diversión es genial. Aunque sabemos que con algo de motivación la polla se pone mejor 😉, igual puedes configurar premios después. Saltaremos esos pasos por ahora.";
            feedbackEl.style.display = 'block';
            feedbackEl.style.borderColor = 'var(--emerald)';
            feedbackEl.style.color = 'var(--emerald)';
          }
          
          currentTourSteps = ADMIN_TOUR_STEPS.filter(s => s.id !== 'rules' && s.id !== 'ledger');
        }
        
        if (counterEl) counterEl.innerText = `Paso ${currentTourStep + 1} de ${currentTourSteps.length}`;
        
        const dotsContainer = document.getElementById('onboarding-progress-dots');
        if (dotsContainer) {
          dotsContainer.innerHTML = '';
          currentTourSteps.forEach((_, idx) => {
            const dot = document.createElement('span');
            dot.className = `progress-dot ${idx === currentTourStep ? (activeTour === 'admin' ? 'admin-active' : 'active') : ''}`;
            dotsContainer.appendChild(dot);
          });
        }
        
        const btnNext = document.getElementById('btn-tour-next');
        if (btnNext) {
          btnNext.innerText = currentTourStep === currentTourSteps.length - 1 ? 'Finalizar' : 'Siguiente';
        }
      };
      
      btnCash.addEventListener('click', () => updateTourModeUI('cash'));
      btnFun.addEventListener('click', () => updateTourModeUI('fun'));
      
      updateTourModeUI(tourLeagueModeSelected);
    } else if (step.id === 'ledger') {
      descEl.innerHTML = step.desc + `
        <div class="tour-invite-quickform" style="margin-top: 0.75rem; border-top: 1px solid rgba(255,255,255,0.05); padding-top: 0.75rem; text-align: left;">
          <p style="font-weight: 700; font-size: 0.72rem; color: var(--gold); margin-bottom: 0.4rem; display: flex; align-items: center; gap: 0.3rem;"><i class="fa-solid fa-paper-plane"></i> Acceso Rápido: ¡Invita a tu primer amigo ya!</p>
          <div style="display: flex; flex-direction: column; gap: 0.4rem; margin-bottom: 0.5rem;">
            <input type="text" id="tour-invite-name" placeholder="Nombre de tu amigo..." style="width: 100%; padding: 0.4rem; border-radius: 6px; border: 1px solid var(--border-glass); background: #0b0f19; color: white; font-family: var(--font-body); font-size: 0.75rem; outline: none; transition: var(--transition-smooth);">
            <input type="email" id="tour-invite-email" placeholder="Email (opcional)..." style="width: 100%; padding: 0.4rem; border-radius: 6px; border: 1px solid var(--border-glass); background: #0b0f19; color: white; font-family: var(--font-body); font-size: 0.75rem; outline: none; transition: var(--transition-smooth);">
          </div>
          <button class="btn btn-sm" id="btn-tour-quick-invite" style="width: 100%; padding: 0.45rem; font-size: 0.72rem; font-weight: 700; border-radius: 6px; cursor: pointer; background: linear-gradient(135deg, rgba(255, 215, 0, 0.2) 0%, rgba(18, 24, 43, 0.8) 100%); border: 1px solid var(--gold); color: var(--gold); display: flex; align-items: center; justify-content: center; gap: 0.35rem; transition: all 0.2s;">
            <i class="fa-solid fa-user-plus"></i> Agregar e Invitar por Email
          </button>
          <div id="tour-invite-success" style="margin-top: 0.4rem; font-size: 0.65rem; color: var(--emerald); font-weight: 500; display: none; text-align: left; padding: 0.25rem; background: rgba(0, 240, 118, 0.05); border-left: 2px solid var(--emerald); border-radius: 4px;"></div>
        </div>
      `;
      
      const btnTourQuickInvite = document.getElementById('btn-tour-quick-invite');
      const inputTourName = document.getElementById('tour-invite-name');
      const inputTourEmail = document.getElementById('tour-invite-email');
      const successEl = document.getElementById('tour-invite-success');
      
      if (btnTourQuickInvite) {
        btnTourQuickInvite.addEventListener('click', () => {
          const name = inputTourName ? inputTourName.value.trim() : '';
          const email = inputTourEmail ? inputTourEmail.value.trim() : '';
          
          if (!name) {
            alert('Por favor, ingresa al menos el nombre de tu amigo para agregarlo al libro de caja.');
            if (inputTourName) inputTourName.focus();
            return;
          }
          
          // 1. Agregar al libro contable en el estado
          state.finance.participantsList.push({ name, paid: false });
          saveState();
          
          // 2. Re-renderizar la tabla contable del admin al fondo
          renderFinanceWidgets();
          
          // 3. Informar del éxito
          if (successEl) {
            successEl.innerHTML = `✔️ Amigo <strong>${name}</strong> agregado con éxito al libro.`;
            successEl.style.display = 'block';
            setTimeout(() => { successEl.style.display = 'none'; }, 4000);
          }
          
          // 4. Si se especificó correo, gatillar cliente nativo con mailto personalizado
          if (email) {
            const subject = encodeURIComponent('Invitación a unirte a The Chicken 🏆🐔');
            const body = encodeURIComponent(draftInviteEmail(name));
            window.open(`mailto:${email}?subject=${subject}&body=${body}`);
          } else {
            // Si no hay email, abrir de todos modos la modal del administrador con la plantilla ya personalizada por nombre
            const inviteModal = document.getElementById('admin-invite-modal');
            const inviteEmailBody = document.getElementById('invite-email-body');
            const inviteRecipientInput = document.getElementById('invite-email-recipient');
            
            if (inviteModal) {
              inviteModal.style.display = 'flex';
              if (inviteEmailBody) inviteEmailBody.value = draftInviteEmail(name);
              if (inviteRecipientInput) {
                inviteRecipientInput.value = '';
                inviteRecipientInput.focus();
              }
            }
          }
          
          // Resetear inputs del tour
          if (inputTourName) inputTourName.value = '';
          if (inputTourEmail) inputTourEmail.value = '';
        });
      }
    } else {
      descEl.innerText = step.desc;
    }
  }

  if (counterEl && step.id !== 'toggle') counterEl.innerText = `Paso ${currentTourStep + 1} de ${steps.length}`;
  
  if (badgeEl) {
    if (activeTour === 'admin') {
      badgeEl.innerText = "ADMINISTRADOR";
      badgeEl.style.background = "rgba(255, 215, 0, 0.1)";
      badgeEl.style.color = "var(--gold)";
      badgeEl.style.borderColor = "rgba(255, 215, 0, 0.2)";
    } else {
      badgeEl.innerText = "PARTICIPANTE";
      badgeEl.style.background = "rgba(0, 240, 118, 0.1)";
      badgeEl.style.color = "var(--emerald)";
      badgeEl.style.borderColor = "rgba(0, 240, 118, 0.2)";
    }
  }

  const dotsContainer = document.getElementById('onboarding-progress-dots');
  if (dotsContainer && step.id !== 'toggle') {
    dotsContainer.innerHTML = '';
    steps.forEach((_, idx) => {
      const dot = document.createElement('span');
      dot.className = `progress-dot ${idx === currentTourStep ? (activeTour === 'admin' ? 'admin-active' : 'active') : ''}`;
      dotsContainer.appendChild(dot);
    });
  }

  if (step.targetSelector) {
    setTimeout(() => {
      const target = document.querySelector(step.targetSelector);
      if (target) {
        target.classList.add(activeTour === 'admin' ? 'onboarding-highlight-admin' : 'onboarding-highlight-participant');
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 100);
  }

  const btnBack = document.getElementById('btn-tour-back');
  const btnNext = document.getElementById('btn-tour-next');

  if (btnBack) {
    btnBack.style.visibility = currentTourStep === 0 ? 'hidden' : 'visible';
  }

  if (btnNext && step.id !== 'toggle') {
    btnNext.innerText = currentTourStep === steps.length - 1 ? 'Finalizar' : 'Siguiente';
  }
}

// ==========================================================================
// FASE 5: LÓGICA DEL STEPPER DE AVANCE Y SIMULADOR DE DIAS
// ==========================================================================

function updateTournamentStepper() {
  // 1. Calcular totales predichos para cada fase
  let groupsCount = 0;
  state.matches.forEach(m => {
    if (m.homeScore !== null && m.awayScore !== null) {
      groupsCount++;
    }
  });

  const r32Count = countKnockoutPredictions(73, 88);
  const r16Count = countKnockoutPredictions(89, 96);
  const qfCount = countKnockoutPredictions(97, 100);
  const sfCount = countKnockoutPredictions(101, 102);
  const finalCount = countKnockoutPredictions(103, 104);

  // Actualizar etiquetas en la interfaz
  const elGroups = document.getElementById('step-progress-groups');
  const elR32 = document.getElementById('step-progress-r32');
  const elR16 = document.getElementById('step-progress-r16');
  const elQf = document.getElementById('step-progress-qf');
  const elSf = document.getElementById('step-progress-sf');
  const elFinal = document.getElementById('step-progress-final');

  if (elGroups) elGroups.innerText = `${groupsCount}/72`;
  if (elR32) elR32.innerText = `${r32Count}/16`;
  if (elR16) elR16.innerText = `${r16Count}/8`;
  if (elQf) elQf.innerText = `${qfCount}/4`;
  if (elSf) elSf.innerText = `${sfCount}/2`;
  if (elFinal) elFinal.innerText = `${finalCount}/2`;

  // Actualizar clases de los nodos
  updateStepNodeClass('step-groups', groupsCount, 72);
  updateStepNodeClass('step-r32', r32Count, 16);
  updateStepNodeClass('step-r16', r16Count, 8);
  updateStepNodeClass('step-qf', qfCount, 4);
  updateStepNodeClass('step-sf', sfCount, 2);
  updateStepNodeClass('step-final', finalCount, 2);

  // Calcular fraccion de avance para el llenado de la pista del Stepper
  let fractionCompleted = 0;
  fractionCompleted += groupsCount / 72;
  if (groupsCount === 72) {
    fractionCompleted += r32Count / 16;
    if (r32Count === 16) {
      fractionCompleted += r16Count / 8;
      if (r16Count === 8) {
        fractionCompleted += qfCount / 4;
        if (qfCount === 4) {
          fractionCompleted += sfCount / 2;
          if (sfCount === 2) {
            fractionCompleted += finalCount / 2;
          }
        }
      }
    }
  }

  // 6 pasos con 5 intervalos. Si todos estan listos, el llenado llega al 100%
  const fillPercentage = Math.min(100, Math.round((fractionCompleted / 5) * 100));
  const fillEl = document.getElementById('stepper-track-fill');
  if (fillEl) {
    fillEl.style.width = `${fillPercentage}%`;
  }
}

function updateStepNodeClass(elementId, count, max) {
  const el = document.getElementById(elementId);
  if (!el) return;

  el.classList.remove('active', 'completed');
  if (count === max) {
    el.classList.add('completed');
  } else if (count > 0) {
    el.classList.add('active');
  }
}

function countKnockoutPredictions(startId, endId) {
  let count = 0;
  for (let id = startId; id <= endId; id++) {
    if (state.knockoutWinners[id] !== undefined) {
      count++;
    }
  }
  return count;
}

function setupStepperListeners() {
  const steps = [
    { id: 'step-groups', tab: 'groups', columnId: null },
    { id: 'step-r32', tab: 'bracket', columnId: 'stage-r32' },
    { id: 'step-r16', tab: 'bracket', columnId: 'stage-r16' },
    { id: 'step-qf', tab: 'bracket', columnId: 'stage-qf' },
    { id: 'step-sf', tab: 'bracket', columnId: 'stage-sf' },
    { id: 'step-final', tab: 'bracket', columnId: 'stage-final' }
  ];

  steps.forEach(step => {
    const el = document.getElementById(step.id);
    if (el) {
      el.addEventListener('click', () => {
        // Redirigir de pestaña
        const navBtn = document.querySelector(`.nav-btn[data-tab="${step.tab}"]`);
        if (navBtn) {
          navBtn.click();
        }

        // Si es el bracket, dar un brevísimo tiempo para que se pinte en pantalla y hacer scroll
        if (step.tab === 'bracket' && step.columnId) {
          setTimeout(() => {
            const col = document.getElementById(step.columnId);
            if (col) {
              col.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
            }
          }, 150);
        }
      });
    }
  });
}

function simulateDay(dayKey) {
  const dayMatches = state.matches.filter(m => m.phase === 'groups' && getMatchDateKey(m.kickoff) === dayKey);

  dayMatches.forEach(m => {
    // Proteger si el partido esta bloqueado
    if (!adminMode && isMatchLocked(m.kickoff)) return;

    const homeTeam = TEAMS[m.home];
    const awayTeam = TEAMS[m.away];

    const homeWeight = homeTeam.rating + 5;
    const awayWeight = awayTeam.rating;
    const diff = homeWeight - awayWeight;
    
    let homeGoals = Math.max(0, Math.floor((Math.random() * 2.8) + (diff / 10)));
    let awayGoals = Math.max(0, Math.floor((Math.random() * 2.8) - (diff / 10)));

    if (homeGoals > 9) homeGoals = 9;
    if (awayGoals > 9) awayGoals = 9;

    m.homeScore = homeGoals;
    m.awayScore = awayGoals;
  });

  saveState();
  
  // Actualizar tabla de posiciones de todos los grupos involucrados en este dia
  const groupsToUpdate = new Set(dayMatches.map(m => m.group));
  groupsToUpdate.forEach(groupChar => {
    calculateAndRenderStandings(groupChar);
  });

  selectGroupDay(dayKey);
  updateProgressStats();
  invalidateDownstreamKnockouts();
  alert(`Partidos del ${dayKey} simulados exitosamente basado en el ranking FIFA.`);
}

// ==========================================================================
// CRIPTOGRAFÍA DE SEGURIDAD PARA PICKS (SHA-256 DIGITAL SIGNATURE)
// ==========================================================================

function serializePredictions() {
  const parts = [];
  
  // 1. Partidos de grupo (1-72) ordenados por ID
  const sortedMatches = [...state.matches].sort((a, b) => a.id - b.id);
  sortedMatches.forEach(m => {
    const home = m.homeScore !== null ? m.homeScore : 'X';
    const away = m.awayScore !== null ? m.awayScore : 'X';
    parts.push(`G${m.id}:${home}-${away}`);
  });
  
  // 2. Partidos eliminatorios (73-104) ordenados por ID
  for (let id = 73; id <= 104; id++) {
    const scoreObj = state.knockoutScores[id];
    const winner = state.knockoutWinners[id] || 'X';
    if (scoreObj) {
      const home = scoreObj.homeScore !== null ? scoreObj.homeScore : 'X';
      const away = scoreObj.awayScore !== null ? scoreObj.awayScore : 'X';
      const pen = scoreObj.penWinner || '';
      parts.push(`K${id}:${home}-${away}:${pen}:${winner}`);
    } else {
      parts.push(`K${id}:X-X::${winner}`);
    }
  }
  
  return parts.join(';');
}

function fallbackHash(str) {
  let hash1 = 5381;
  let hash2 = 8933;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash1 = ((hash1 << 5) + hash1) ^ char;
    hash2 = ((hash2 << 5) + hash2) ^ char;
  }
  const h1 = Math.abs(hash1).toString(16).padStart(8, '0');
  const h2 = Math.abs(hash2).toString(16).padStart(8, '0');
  return (h1 + h2).toUpperCase();
}

async function generateSecuritySignature() {
  const serialized = serializePredictions();
  let hashHex = '';
  
  if (window.crypto && window.crypto.subtle) {
    try {
      const encoder = new TextEncoder();
      const data = encoder.encode(serialized);
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    } catch (e) {
      console.warn("Subtle crypto failed, using fallback hash", e);
      hashHex = fallbackHash(serialized);
    }
  } else {
    hashHex = fallbackHash(serialized);
  }
  
  const shortHash = hashHex.slice(0, 16).padEnd(16, '0');
  return `${shortHash.slice(0, 4)}-${shortHash.slice(4, 8)}-${shortHash.slice(8, 12)}-${shortHash.slice(12, 16)}`;
}

function setupPDFReportListeners() {
  const btnGeneratePdf = document.getElementById('btn-generate-pdf');
  if (btnGeneratePdf) {
    btnGeneratePdf.addEventListener('click', async () => {
      await generatePrintableReport();
    });
  }
}

async function generatePrintableReport() {
  const securityHash = await generateSecuritySignature();
  let groupsHtml = '';
  state.matches.forEach(m => {
    const homeT = TEAMS[m.home];
    const awayT = TEAMS[m.away];
    const pickStr = m.homeScore !== null && m.awayScore !== null 
      ? `<strong>${m.homeScore} - ${m.awayScore}</strong>` 
      : '<span style="color:#94a3b8;">- : -</span>';
    
    groupsHtml += `
      <div class="print-match-card">
        <div style="font-weight: 700; font-size: 9px; color: #64748b; margin-bottom: 4px; display: flex; justify-content: space-between;">
          <span>#${m.id} - G-${m.group}</span>
          <span>${m.date.split(',')[0]}</span>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; font-size: 11px;">
          <span style="font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 80px;">${homeT.flag} ${homeT.name}</span>
          <span style="padding: 0 4px;">${pickStr}</span>
          <span style="font-weight: 500; text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 80px;">${awayT.name} ${awayT.flag}</span>
        </div>
      </div>
    `;
  });

  function getRoundPicksHtml(startId, endId) {
    let html = '';
    for (let id = startId; id <= endId; id++) {
      const winnerId = state.knockoutWinners[id];
      const winnerTeam = winnerId ? TEAMS[winnerId] : null;
      const winnerName = winnerTeam ? `${winnerTeam.flag} ${winnerTeam.name}` : 'Por definir';
      
      const scoreObj = state.knockoutScores[id];
      const scoreStr = scoreObj && scoreObj.homeScore !== null && scoreObj.awayScore !== null
        ? `(${scoreObj.homeScore} - ${scoreObj.awayScore}${scoreObj.penWinner ? ' 🏆 PEN' : ''})`
        : '';
      
      html += `
        <li style="border-bottom: 1px dashed #e2e8f0; padding: 4px 0; display: flex; justify-content: space-between; font-size: 10px;">
          <span style="color: #64748b; font-weight: 500;">Match ${id}:</span>
          <span style="font-weight: 600; color: #0f172a;">${winnerName} <span style="font-weight: 400; font-size: 9px; color: #64748b;">${scoreStr}</span></span>
        </li>
      `;
    }
    return html;
  }

  const championId = state.knockoutWinners[104];
  const championTeam = championId ? TEAMS[championId] : null;
  const championName = championTeam ? `${championTeam.flag} ${championTeam.name}` : 'Por definir';

  const thirdId = state.knockoutWinners[103];
  const thirdTeam = thirdId ? TEAMS[thirdId] : null;
  const thirdName = thirdTeam ? `${thirdTeam.flag} ${thirdTeam.name}` : 'Por definir';

  let predictedCount = 0;
  state.matches.forEach(m => {
    if (m.homeScore !== null && m.awayScore !== null) predictedCount++;
  });
  const koCount = Object.keys(state.knockoutWinners).length;
  const totalPredicted = predictedCount + koCount;
  const maxMatches = state.tournamentMode === 'groups' ? 72 : 104;
  const percentage = Math.round((totalPredicted / maxMatches) * 100);

  const favTeam = state.userProfile ? TEAMS[state.userProfile.favoriteTeam] : null;
  const participantName = state.userProfile 
    ? `${state.userProfile.firstName} ${state.userProfile.lastName} (${favTeam ? favTeam.flag + ' ' + favTeam.name : ''})`
    : 'The Chicken';

  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert("Por favor habilita las ventanas emergentes en tu navegador para ver el reporte imprimible.");
    return;
  }

  const dateNow = new Date().toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' });

  printWindow.document.write(`
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Reporte de Pronósticos - The Chicken 🐔🏆⚽</title>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@600;700&display=swap" rel="stylesheet">
  <style>
    body {
      font-family: 'Inter', sans-serif;
      color: #334155;
      background: #ffffff;
      margin: 0;
      padding: 20px;
      line-height: 1.4;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .print-header {
      border-bottom: 2px solid #10b981;
      padding-bottom: 12px;
      margin-bottom: 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .brand-title {
      font-family: 'Space Grotesk', sans-serif;
      font-size: 22px;
      font-weight: 700;
      color: #0f172a;
      margin: 0;
    }
    .badge-report {
      background: #ecfdf5;
      border: 1px solid #10b981;
      color: #047857;
      font-weight: 700;
      padding: 4px 10px;
      border-radius: 12px;
      font-size: 11px;
    }
    .participant-info-card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 12px 16px;
      margin-bottom: 20px;
      display: flex;
      justify-content: space-between;
    }
    .info-col h4 {
      margin: 0 0 4px 0;
      font-size: 9px;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .info-col p {
      margin: 0;
      font-size: 13px;
      font-weight: 700;
      color: #0f172a;
    }
    .section-title {
      font-family: 'Space Grotesk', sans-serif;
      font-size: 15px;
      font-weight: 700;
      color: #0f172a;
      border-left: 4px solid #10b981;
      padding-left: 8px;
      margin: 25px 0 12px 0;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .matches-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
    .print-match-card {
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 8px;
      background: #f8fafc;
      page-break-inside: avoid;
    }
    .bracket-stages-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
    }
    .stage-box {
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 10px;
      background: #ffffff;
      box-shadow: 0 1px 3px rgba(0,0,0,0.02);
      page-break-inside: avoid;
    }
    .stage-box h3 {
      margin: 0 0 8px 0;
      font-size: 11px;
      color: #047857;
      font-family: 'Space Grotesk', sans-serif;
      border-bottom: 1px solid #f1f5f9;
      padding-bottom: 4px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .stage-box ul {
      list-style: none;
      padding: 0;
      margin: 0;
    }
    .podium-box {
      background: linear-gradient(135deg, #fef3c7 0%, #fffbeb 100%);
      border: 1px solid #fde047;
      border-radius: 8px;
      padding: 12px;
      display: flex;
      justify-content: space-around;
      margin-bottom: 20px;
      page-break-inside: avoid;
    }
    .podium-item {
      text-align: center;
    }
    .podium-item .lbl {
      font-size: 9px;
      color: #713f12;
      font-weight: 600;
      text-transform: uppercase;
    }
    .podium-item .val {
      font-size: 14px;
      font-weight: 700;
      color: #451a03;
      margin-top: 2px;
    }
    @media print {
      body {
        padding: 0;
        margin: 0;
      }
      .no-print {
        display: none !important;
      }
    }
  </style>
</head>
<body>
  <div class="print-header">
    <div>
      <h1 class="brand-title">The Chicken 🐔🏆⚽</h1>
      <span style="font-size: 11px; color: #64748b;">Reporte de Pronósticos Oficial - Mundial USA 2026</span>
    </div>
    <div style="text-align: right; display: flex; flex-direction: column; align-items: flex-end; gap: 4px;">
      <span class="badge-report" style="margin-bottom: 2px;">PDF VECTORIAL</span>
      <span style="font-size: 9px; font-family: monospace; color: #047857; background: #ecfdf5; border: 1px solid #10b981; padding: 2px 6px; border-radius: 4px; font-weight: 600;">
        🔒 FIRMA: ${securityHash}
      </span>
    </div>
  </div>

  <div class="participant-info-card">
    <div class="info-col">
      <h4>Participante</h4>
      <p>${participantName}</p>
    </div>
    <div class="info-col">
      <h4>Fecha Generación</h4>
      <p>${dateNow}</p>
    </div>
    <div class="info-col">
      <h4>Progreso Predicción</h4>
      <p>${totalPredicted} / ${maxMatches} part. (${percentage}%)</p>
    </div>
    <div class="info-col">
      <h4>Modo Torneo</h4>
      <p>${state.tournamentMode === 'groups' ? 'Solo Grupos' : 'Copa Completa'}</p>
    </div>
  </div>

  ${state.tournamentMode === 'all' ? `
  <div class="podium-box">
    <div class="podium-item">
      <div class="lbl">🥇 CAMPEÓN MUNDIAL PREDICHO</div>
      <div class="val">${championName}</div>
    </div>
    <div class="podium-item">
      <div class="lbl">🥉 TERCER PUESTO PREDICHO</div>
      <div class="val">${thirdName}</div>
    </div>
  </div>
  ` : ''}

  <h2 class="section-title">⚽ Picks: Fase de Grupos</h2>
  <div class="matches-grid">
    ${groupsHtml}
  </div>

  ${state.tournamentMode === 'all' ? `
  <h2 class="section-title">🌳 Picks: Fase Eliminatoria (Bracket)</h2>
  <div class="bracket-stages-grid">
    <div class="stage-box">
      <h3>Ronda de 32</h3>
      <ul>
        ${getRoundPicksHtml(73, 88)}
      </ul>
    </div>
    <div class="stage-box">
      <h3>Octavos de Final</h3>
      <ul>
        ${getRoundPicksHtml(89, 96)}
      </ul>
    </div>
    <div class="stage-box">
      <h3>Fases Finales</h3>
      <ul>
        ${getRoundPicksHtml(97, 100)}
        <li style="border-bottom: 1px dashed #e2e8f0; padding: 4px 0; font-size: 11px; font-weight: 700; color: #047857; margin-top: 8px;">SEMIFINALISTAS</li>
        ${getRoundPicksHtml(101, 102)}
        <li style="border-bottom: 1px dashed #e2e8f0; padding: 4px 0; font-size: 11px; font-weight: 700; color: #047857; margin-top: 8px;">TERCER PUESTO & FINAL</li>
        ${getRoundPicksHtml(103, 104)}
      </ul>
    </div>
  </div>
  ` : ''}

  <div style="margin-top: 30px; border-top: 1px solid #e2e8f0; padding-top: 10px; font-size: 9px; color: #94a3b8; text-align: center; font-style: italic; display: flex; flex-direction: column; gap: 4px; align-items: center;">
    <div>&copy; 2026 The Chicken. Este es un reporte oficial e inmutable generado directamente desde el motor de apuestas local.</div>
    <div style="font-family: monospace; font-weight: 600; color: #64748b; font-size: 10px;">🔒 VERIFICATION HASH: ${securityHash}</div>
  </div>

  <script>
    window.onload = function() {
      setTimeout(() => {
        window.print();
        setTimeout(() => { window.close(); }, 500);
      }, 300);
    };
  </script>
</body>
</html>
  `);
  printWindow.document.close();
}
