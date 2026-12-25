// Primera visita: a la pagina de login (como Roblox)
if (!localStorage.getItem('osc_entered') && !/googlebot|bingbot|duckduckbot/i.test(navigator.userAgent)) {
  window.location.replace('login.html');
}

// Música de fondo Kevin MacLeod
var bgTracks = ['New Friendly','Radio Martini','Shiny Tech','Rocket','Chee Zee Cave'];
var bgAudio = new Audio();
bgAudio.volume = 0.5;
bgAudio.preload = 'auto';
function syncBgVolume(v) { bgAudio.volume = Math.min(1, Math.max(0, v)); }
var bgOn = false;
function bgNext() {
  var t = bgTracks[Math.floor(Math.random() * bgTracks.length)];
  bgAudio.src = 'music/' + encodeURIComponent(t) + '.mp3';
  bgAudio.load();
  var p = bgAudio.play();
  if (p) p.catch(function() { setTimeout(function() { if (bgOn) bgNext(); }, 1000); });
  var np = document.getElementById('now-playing');
  if (np) { np.textContent = '🎧 Ahora sonando: ' + t; np.style.display = 'block'; }
}
bgAudio.addEventListener('error', function() { if (bgOn) setTimeout(bgNext, 1000); });
bgAudio.addEventListener('ended', function() { if (bgOn) bgNext(); });
function stopBgMusic() {
  if (!bgOn) return;
  bgOn = false;
  bgAudio.pause();
  var b = document.getElementById('bg-music-btn');
  if (b) b.textContent = '🎵 Música de fondo: OFF';
  var np = document.getElementById('now-playing');
  if (np) { np.textContent = ''; np.style.display = 'none'; }
}
document.addEventListener('DOMContentLoaded', function() {
  var btn = document.getElementById('bg-music-btn');
  if (!btn) return;
  btn.addEventListener('click', function() {
    if (bgOn) { stopBgMusic(); }
    else { bgOn = true; btn.textContent = '🎵 Música de fondo: ON'; bgNext(); }
    localStorage.setItem('osc_music_pref', bgOn ? 'on' : 'off');
  });
});

// Configuración de Firebase
const firebaseConfig = {
  apiKey: "AIzaSyDcUdBkyrT6jyV-w1hycZ25tMFR3JAk5eE",
  authDomain: "wotosc-66c47.firebaseapp.com",
  projectId: "wotosc-66c47",
  storageBucket: "wotosc-66c47.firebasestorage.app",
  messagingSenderId: "252026023370",
  appId: "1:252026023370:web:cf217f507607ffa0bc3333",
  measurementId: "G-F23DFYVPLF"
};

// Inicializar Firebase
if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}

const auth = firebase.auth();
const db = firebase.firestore();

var allEpisodes = [];
var currentFilter = 'all';
var searchQuery = '';
var favoriteIds = [];
try { favoriteIds = JSON.parse(localStorage.getItem('osc_favs') || '[]'); } catch(e) { favoriteIds = []; }
var watchedIds = JSON.parse(localStorage.getItem('osc_watched') || '[]');
var currentUser = null;
var audioCtx = null;
var hoverVolume = parseFloat(localStorage.getItem('osc_volume') || '0.15');

// --- Control de volumen para los videos de YouTube ---
var ytPlayers = [];
var videoVolume = 100;
var ytApiReady = false;
var ytApiLoading = false;
var playerIdCounter = 0;

// Sistema de Audio
function initAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
}

var lastPopSound = 0;
function playGuiHoverSound() {
  var nowMs = Date.now();
  if (nowMs - lastPopSound < 90) return; // anti doble-pop
  lastPopSound = nowMs;
  try {
    if (!audioCtx || audioCtx.state !== 'running') return;
    var osc = audioCtx.createOscillator();
    var gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(350, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(800, audioCtx.currentTime + 0.05);
    gain.gain.setValueAtTime(hoverVolume, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.05);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.05);
  } catch (e) {
    console.error(e);
  }
}

// Carga el script oficial de la API de YouTube (una sola vez)
function loadYouTubeAPI() {
  if (ytApiLoading || (window.YT && window.YT.Player)) return;
  ytApiLoading = true;
  var tag = document.createElement('script');
  tag.src = "https://www.youtube.com/iframe_api";
  var firstScriptTag = document.getElementsByTagName('script')[0];
  firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
}

window.onYouTubeIframeAPIReady = function() {
  ytApiReady = true;
  attachPlayersToExistingIframes();
};

function attachPlayersToExistingIframes() {
  if (!ytApiReady) return;
  document.querySelectorAll('iframe.yt-embed').forEach(function(iframe) {
    createPlayerForIframe(iframe);
  });
}

function createPlayerForIframe(iframe) {
  if (!ytApiReady || !window.YT || !window.YT.Player) return;
  new YT.Player(iframe.id, {
    events: {
      onReady: function(event) {
        event.target.setVolume(videoVolume);
        ytPlayers.push(event.target);
      }
    }
  });
}

// Favoritos (Local o Nube)
function loadLocalFavorites() {
  favoriteIds = JSON.parse(localStorage.getItem('osc_favs') || '[]');
}

function saveFavorites(id, starElement) {
  var index = favoriteIds.indexOf(id);
  if (index === -1) {
    favoriteIds.push(id);
    starElement.classList.add('active');
    starElement.textContent = '★';
  } else {
    favoriteIds.splice(index, 1);
    starElement.classList.remove('active');
    starElement.textContent = '☆';
  }

  var favsTs = Date.now();
  localStorage.setItem('osc_favs', JSON.stringify(favoriteIds));
  localStorage.setItem('osc_favs_ts', String(favsTs));
  if (currentUser) {
    db.collection('users').doc(currentUser.uid).set({
      favorites: favoriteIds,
      favoritesUpdatedAt: favsTs
    }, { merge: true }).catch(function(err) {
      console.error('Error guardando favoritos en la nube:', err);
    });
  }

  if (currentFilter === 'favs') {
    applyFilters();
  }
}

function setupProfile() {
  updateSidebarUserUI();
}

function updateSidebarUserUI() {
  const container = document.getElementById('sidebar-user-info');
  if (!container) return;

  const currentAvatarSrc = localStorage.getItem('custom_avatar') || 'profile_match.png';
  const currentDisplayName = localStorage.getItem('custom_display_name') || (currentUser ? currentUser.displayName : 'Usuario');

  if (currentUser) {
    container.innerHTML = `
      <input type="file" id="avatar-input" accept="image/*" style="display: none;" onchange="changeAvatar(event)">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 12px;">
        <img id="user-avatar" src="${currentAvatarSrc}" onclick="document.getElementById('avatar-input').click()" title="Haz clic para cambiar foto" style="width: 40px; height: 40px; border-radius: 50%; object-fit: cover; border: 2px solid #00ff66; cursor: pointer; flex-shrink: 0;" />
        <div>
          <span id="user-name-display" onclick="toggleNameEdit()" style="cursor: pointer; font-weight: bold; font-size: 0.95rem; color: #fff;" title="Haz clic para cambiar nombre">${currentDisplayName}</span>
          <div id="edit-name-container" style="display: none; align-items: center; gap: 4px; margin-top: 4px;">
            <input type="text" id="user-name-edit" style="background: #222; color: #00ff66; border: 1px solid #00ff66; border-radius: 4px; padding: 2px 6px; font-size: 13px;">
            <button onclick="saveCustomName()" class="theme-btn" style="padding: 2px 8px; font-size: 11px; cursor: pointer;">Guardar</button>
          </div>
          <p style="margin: 2px 0 0; font-size: 0.8rem; color: #00ff66;">Conectado con Google</p>
        </div>
      </div>
      <button id="sidebar-logout-btn" class="sidebar-option-btn" style="background: rgba(239, 68, 68, 0.2); border-color: rgba(239, 68, 68, 0.4); text-align: center;">Cerrar Sesión</button>
    `;

    document.getElementById('sidebar-logout-btn').addEventListener('click', function() {
      auth.signOut();
      closeSidebar();
    });

    var nameEditInput = document.getElementById('user-name-edit');
    if (nameEditInput) {
      nameEditInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') saveCustomName();
      });
    }
  } else {
    container.innerHTML = `
      <p style="font-size: 0.9rem; color: #a1a1aa; margin-bottom: 12px;">No has iniciado sesión con cuenta.</p>
      <button id="sidebar-login-btn" class="sidebar-option-btn" style="background: rgba(59, 130, 246, 0.2); border-color: rgba(59, 130, 246, 0.4); text-align: center;">🔑 Acceder / Crear cuenta</button>
    `;

    document.getElementById('sidebar-login-btn').addEventListener('click', function() {
      var provider = new firebase.auth.GoogleAuthProvider();
      auth.signInWithPopup(provider).catch(function(error) {
        console.error("Error al iniciar sesión:", error);
      });
      closeSidebar();
    });
  }
}

function openSidebar() {
  updateSidebarUserUI();
  document.getElementById('right-sidebar').classList.add('active');
  document.getElementById('sidebar-overlay').classList.add('active');
}

function closeSidebar() {
  document.getElementById('right-sidebar').classList.remove('active');
  document.getElementById('sidebar-overlay').classList.remove('active');
}

function toggleNameEdit() {
  const userNameDisplay = document.getElementById('user-name-display');
  const editContainer = document.getElementById('edit-name-container');
  const userNameEdit = document.getElementById('user-name-edit');

  if (userNameDisplay && editContainer && userNameEdit) {
    userNameEdit.value = userNameDisplay.textContent;
    userNameDisplay.style.display = 'none';
    editContainer.style.display = 'flex';
    userNameEdit.focus();
  }
}

function saveCustomName() {
  const userNameEdit = document.getElementById('user-name-edit');
  if (!userNameEdit) return;
  const newName = userNameEdit.value.trim();

  if (newName) {
    localStorage.setItem('custom_display_name', newName);
    if (currentUser) {
      db.collection('users').doc(currentUser.uid).set({
        displayName: newName
      }, { merge: true });
    }
  }
  updateSidebarUserUI();
}

function changeAvatar(event) {
  const file = event.target.files[0];
  if (file) {
    const reader = new FileReader();
    reader.onload = function(e) {
      localStorage.setItem('custom_avatar', e.target.result);
      updateSidebarUserUI();
    };
    reader.readAsDataURL(file);
  }
}


function renderStats() {
  const el = document.getElementById('sidebar-stats');
  if (!el) return;
  const counts = {};
  allEpisodes.forEach(ep => { counts[ep.show] = (counts[ep.show] || 0) + 1; });
  let out = '<b>Total: ' + allEpisodes.length + '</b><br>';
  Object.keys(counts).forEach(show => { out += show + ': ' + counts[show] + '<br>'; });
  el.innerHTML = out;
}

function applyFilters() {
  renderStats();
  var filtered = allEpisodes;

  if (currentFilter === 'favs') {
    filtered = filtered.filter(function(ep) {
      return favoriteIds.indexOf(ep.youtubeId) !== -1;
    });
  } else if (currentFilter === 'watched') {
    filtered = filtered.filter(function(ep) {
      return watchedIds.indexOf(ep.youtubeId) !== -1;
    });
  } else if (currentFilter !== 'all') {
    filtered = filtered.filter(function(ep) {
      return ep.show === currentFilter;
    });
  }

  if (searchQuery.trim() !== '') {
    var query = searchQuery.toLowerCase();
    filtered = filtered.filter(function(ep) {
      return ep.title.toLowerCase().indexOf(query) !== -1;
    });
  }

  renderEpisodes(filtered);
}

function renderEpisodes(episodesToRender) {
  var episodesContainer = document.getElementById('episodes-container');
  if (!episodesContainer) return;
  if (localStorage.getItem('osc_hide_watched') === 'on' && currentFilter !== 'watched') {
    episodesToRender = episodesToRender.filter(function(ep) { return watchedIds.indexOf(ep.youtubeId) === -1; });
  }

  episodesContainer.innerHTML = '';
  ytPlayers = [];

  if (episodesToRender.length === 0) {
    var emptyMessage = currentFilter === 'favs'
      ? (window.oscLang === 'en' ? 'No favorites yet (click the ☆ star to save one).' : 'Aún no has guardado episodios en Favoritos (haz clic en la estrella ☆ para guardar uno).')
      : (window.oscLang === 'en' ? 'No episodes found.' : 'No se encontraron episodios.');
    episodesContainer.innerHTML = '<p class="no-episodes">' + emptyMessage + '</p>';
    return;
  }

  episodesToRender.forEach(function(ep) {
    var card = document.createElement('div');
    card.className = 'card';
    card.addEventListener('mouseenter', playGuiHoverSound);

    var isFav = favoriteIds.indexOf(ep.youtubeId) !== -1;
    var starIcon = isFav ? '★' : '☆';
    var starClass = isFav ? 'star-btn active' : 'star-btn';

    var headerHTML =
      '<div class="card-header">' +
        '<h3>' + ep.title + '</h3>' +
        '<button class="' + starClass + '" data-id="' + ep.youtubeId + '" title="Guardar en favoritos">' + starIcon + '</button>' +
        '<button class="watched-btn" data-id="' + ep.youtubeId + '" title="Marcar como visto" style="background:none;border:none;cursor:pointer;font-size:1.1rem;opacity:' + (watchedIds.indexOf(ep.youtubeId) !== -1 ? '1' : '0.35') + '">✅</button>' +
      '</div>';

    // Miniatura ligera: el reproductor solo se crea al hacer clic (anti-lag)
    card.innerHTML = headerHTML +
      '<div class="thumb-container" style="cursor:pointer" title="Reproducir">' +
        '<img loading="lazy" src="https://i.ytimg.com/vi/' + ep.youtubeId + '/hqdefault.jpg" alt="' + ep.title + '">' +
        '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:3rem;color:#fff;text-shadow:0 2px 8px #000">▶</div>' +
      '</div>';

    var starBtn = card.querySelector('.star-btn');
    starBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      saveFavorites(ep.youtubeId, starBtn);
    });

    var watchedBtn = card.querySelector('.watched-btn');
    watchedBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      var i = watchedIds.indexOf(ep.youtubeId);
      if (i === -1) { watchedIds.push(ep.youtubeId); watchedBtn.style.opacity = '1'; }
      else { watchedIds.splice(i, 1); watchedBtn.style.opacity = '0.35'; }
      localStorage.setItem('osc_watched', JSON.stringify(watchedIds));
    });

    var thumb = card.querySelector('.thumb-container');
    thumb.addEventListener('click', function() {
      try { localStorage.setItem('osc_last', JSON.stringify({title: ep.title, show: ep.show, youtubeId: ep.youtubeId})); } catch(e) {}
      if (window.renderContinueWatching) window.renderContinueWatching();
      stopBgMusic();
      var iframeId = 'yt-player-' + (playerIdCounter++);
      var origin = encodeURIComponent(window.location.origin);
      var iframe = document.createElement('iframe');
      iframe.id = iframeId;
      iframe.className = 'yt-embed';
      iframe.src = 'https://www.youtube.com/embed/' + ep.youtubeId + '?enablejsapi=1&autoplay=1&origin=' + origin;
      iframe.title = ep.title;
      iframe.setAttribute('frameborder', '0');
      iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture');
      iframe.setAttribute('allowfullscreen', '');
      thumb.replaceWith(iframe);
      if (ytApiReady) {
        createPlayerForIframe(iframe);
      }
    });

    episodesContainer.appendChild(card);
  });
}

// Inicializar Aplicación
document.addEventListener('DOMContentLoaded', function() {
  window.addEventListener('click', initAudio, { once: true });
  if (localStorage.getItem('osc_music_pref') === 'on') {
    window.addEventListener('click', function() {
      if (!bgOn) { bgOn = true; bgNext(); }
    }, { once: true });
  }

  var toggleBtn = document.getElementById('sidebar-toggle-btn');
  var closeBtn = document.getElementById('sidebar-close-btn');
  var overlay = document.getElementById('sidebar-overlay');
  var sidebarThemeToggle = document.getElementById('sidebar-theme-toggle');
  var volumeSlider = document.getElementById('volume-slider');

  if (toggleBtn) toggleBtn.addEventListener('click', openSidebar);
  if (closeBtn) closeBtn.addEventListener('click', closeSidebar);
  if (overlay) overlay.addEventListener('click', closeSidebar);

  if (volumeSlider) {
    volumeSlider.value = hoverVolume;
    hoverVolume = parseFloat(volumeSlider.value);
    videoVolume = Math.round(hoverVolume * 100);

    volumeSlider.addEventListener('input', function(e) {
      syncBgVolume(parseFloat(e.target.value));
      hoverVolume = parseFloat(e.target.value);
      localStorage.setItem('osc_volume', e.target.value);
      videoVolume = Math.round(hoverVolume * 100);
      ytPlayers.forEach(function(player) {
        try {
          player.setVolume(videoVolume);
        } catch (err) {}
      });
    });
  }

  loadYouTubeAPI();

  if (sidebarThemeToggle) {
    sidebarThemeToggle.addEventListener('click', function() {
      var themeToggle = document.getElementById('theme-toggle');
      if (themeToggle) themeToggle.click();
    });
  }

  auth.onAuthStateChanged(function(user) {
  if (user) localStorage.setItem('osc_entered', 'google');
    if (user) {
      currentUser = user;
      setupProfile();

      var localFavs = JSON.parse(localStorage.getItem('osc_favs') || '[]');
      db.collection('users').doc(user.uid).get().then(function(doc) {
        if (doc.exists) {
          // Gana la lista mas reciente (local vs nube), para que borrar
          // un favorito no resucite al recargar.
          var localTs = parseInt(localStorage.getItem('osc_favs_ts') || '0', 10);
          var cloudTs = doc.data().favoritesUpdatedAt || 0;
          var hasLocal = localStorage.getItem('osc_favs') !== null;
          if (doc.data().favorites && cloudTs > localTs) {
            favoriteIds = doc.data().favorites;
            localStorage.setItem('osc_favs', JSON.stringify(favoriteIds));
            localStorage.setItem('osc_favs_ts', String(cloudTs));
          } else if (hasLocal || localTs > 0) {
            favoriteIds = localFavs;
            var syncTs = localTs || Date.now();
            localStorage.setItem('osc_favs_ts', String(syncTs));
            db.collection('users').doc(user.uid).set({
              favorites: favoriteIds, favoritesUpdatedAt: syncTs
            }, { merge: true }).catch(function(err) {
              console.error('Error guardando favoritos en la nube:', err);
            });
          } else if (doc.data().favorites) {
            favoriteIds = doc.data().favorites;
            localStorage.setItem('osc_favs', JSON.stringify(favoriteIds));
          }
          if (doc.data().displayName) {
            localStorage.setItem('custom_display_name', doc.data().displayName);
          }
        } else {
          favoriteIds = Array.from(new Set(localFavs.concat(favoriteIds)));
          localStorage.setItem('osc_favs', JSON.stringify(favoriteIds));
        }
        applyFilters();
        updateSidebarUserUI();
      }).catch(function(err) {
        console.error("Error leyendo Firestore:", err);
        loadLocalFavorites();
        applyFilters();
        updateSidebarUserUI();
      });
    } else {
      currentUser = null;
      setupProfile();
      loadLocalFavorites();
      applyFilters();
      updateSidebarUserUI();
    }
  });

  var searchInput = document.getElementById('search-input');
  if (searchInput) {
    searchInput.addEventListener('input', function(e) {
      searchQuery = e.target.value;
      applyFilters();
    });
  }

  var moreFiltersBtn = document.getElementById('more-filters-btn');
  if (moreFiltersBtn) {
    var filtersAnimating = false;
    moreFiltersBtn.addEventListener('mouseenter', playGuiHoverSound);
    moreFiltersBtn.addEventListener('click', function() {
      if (filtersAnimating) return;
      var container = document.querySelector('.filter-container');
      var extras = container.querySelectorAll('.extra-filter');
      var expanded = container.classList.contains('expanded');
      filtersAnimating = true;
      if (!expanded) {
        container.appendChild(moreFiltersBtn);
        container.classList.add('expanded');
        moreFiltersBtn.textContent = '−';
        moreFiltersBtn.title = 'Ocultar filtros';
        extras.forEach(function(btn, i) {
          btn.classList.remove('slide-out');
          btn.style.animationDelay = (i * 45) + 'ms';
          btn.classList.add('slide-in');
        });
        setTimeout(function() {
          extras.forEach(function(btn) {
            btn.classList.remove('slide-in');
            btn.style.animationDelay = '';
          });
          filtersAnimating = false;
        }, extras.length * 45 + 420);
      } else {
        moreFiltersBtn.textContent = '+';
        moreFiltersBtn.title = 'Mostrar más filtros';
        extras.forEach(function(btn, i) {
          btn.classList.remove('slide-in');
          btn.style.animationDelay = ((extras.length - 1 - i) * 30) + 'ms';
          btn.classList.add('slide-out');
        });
        setTimeout(function() {
          container.classList.remove('expanded');
          var bfporBtn = container.querySelector('[data-show="BFPOR"]');
          container.insertBefore(moreFiltersBtn, bfporBtn.nextSibling);
          extras.forEach(function(btn) {
            btn.classList.remove('slide-out');
            btn.style.animationDelay = '';
          });
          filtersAnimating = false;
        }, extras.length * 30 + 320);
      }
    });
  }

  var filterButtons = document.querySelectorAll('.filter-btn[data-show]');
  filterButtons.forEach(function(button) {
    button.addEventListener('mouseenter', playGuiHoverSound);
    button.addEventListener('click', function() {
      filterButtons.forEach(function(btn) {
        btn.classList.remove('active');
      });
      button.classList.add('active');
      currentFilter = button.getAttribute('data-show');
      applyFilters();
    });
  });

  var themeToggle = document.getElementById('theme-toggle');
  if (themeToggle) {
    if (localStorage.getItem('osc_theme') === 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
      themeToggle.textContent = '🌙 Modo Oscuro';
    }
    themeToggle.addEventListener('click', function() {
      var currentTheme = document.documentElement.getAttribute('data-theme');
      if (currentTheme === 'light') {
        document.documentElement.setAttribute('data-theme', 'dark');
        localStorage.setItem('osc_theme', 'dark');
        themeToggle.textContent = '☀️ Modo Claro';
      } else {
        document.documentElement.setAttribute('data-theme', 'light');
        localStorage.setItem('osc_theme', 'light');
        themeToggle.textContent = '🌙 Modo Oscuro';
      }
      if (window.applyLang) window.applyLang();
    });
  }

  fetch('episodes.json?v=' + Date.now(), { cache: 'no-store' })
    .then(function(response) {
      if (!response.ok) throw new Error("Error en episodes.json");
      return response.json();
    })
    .then(function(episodes) {
      allEpisodes = episodes;
      applyFilters();
    })
    .catch(function(error) {
      console.error('Error al cargar episodios:', error);
    });
});


/* ============================================================
   Reloj, festejos por pais/mundiales y Continuar viendo
   ============================================================ */
(function() {
  // ---------- Continuar viendo ----------
  window.renderContinueWatching = function() {
    var box = document.getElementById('continue-watching');
    if (!box) return;
    var last = null;
    try { last = JSON.parse(localStorage.getItem('osc_last') || 'null'); } catch(e) {}
    if (!last || !last.youtubeId) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML =
       '<h2>' + (window.oscLang === 'en' ? '▶ Continue watching' : '▶ Continuar viendo') + '</h2>' +
      '<div class="continue-card">' +
        '<div class="continue-thumb" title="Reproducir">' +
          '<img loading="lazy" src="https://i.ytimg.com/vi/' + last.youtubeId + '/hqdefault.jpg" alt="">' +
          '<div class="continue-play">▶</div>' +
        '</div>' +
        '<div class="continue-info"><strong>' + last.title + '</strong>' +
         '<span>' + (window.oscLang === 'en' ? 'The last episode you played on wotOSC' : 'El último episodio que reprodujiste en wotOSC') + '</span></div>' +
      '</div>';
    box.querySelector('.continue-thumb').addEventListener('click', function() {
      var iframe = document.createElement('iframe');
      iframe.className = 'yt-embed continue-embed';
      iframe.src = 'https://www.youtube.com/embed/' + last.youtubeId +
        '?enablejsapi=1&autoplay=1&origin=' + encodeURIComponent(window.location.origin);
      iframe.title = last.title;
      iframe.setAttribute('frameborder', '0');
      iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture');
      iframe.setAttribute('allowfullscreen', '');
      this.replaceWith(iframe);
    });
  };

  // ---------- Pais del visitante (zona horaria, sin GPS) ----------
  var TZ_COUNTRY = [
    [/^America\/(Mexico_City|Tijuana|Monterrey|Mazatlan|Chihuahua|Hermosillo|Cancun|Merida|Bahia_Banderas|Ciudad_Juarez)$/, 'MX'],
    [/^America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Juneau|Sitka|Nome|Yakutat)$|^America\/(Indiana|Kentucky|North_Dakota)\//, 'US'],
    [/^Pacific\/Honolulu$/, 'US'],
    [/^Europe\/Madrid$/, 'ES'],
    [/^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|Regina|St_Johns|Whitehorse|Yellowknife|Iqaluit)$/, 'CA'],
    [/^America\/Argentina\/|^America\/(Buenos_Aires|Cordoba|Mendoza)$/, 'AR'],
    [/^America\/Bogota$/, 'CO'], [/^America\/Santiago$/, 'CL'],
    [/^America\/Lima$/, 'PE'],
    [/^America\/(Sao_Paulo|Fortaleza|Recife|Bahia|Belem|Manaus|Cuiaba|Porto_Velho|Boa_Vista|Rio_Branco|Maceio|Araguaina|Campo_Grande|Santarem|Noronha)$/, 'BR'],
    [/^Europe\/London$/, 'GB'], [/^Europe\/Paris$/, 'FR'],
    [/^Europe\/Berlin$/, 'DE'], [/^Europe\/Rome$/, 'IT'],
    [/^Europe\/Lisbon$/, 'PT'], [/^Europe\/Dublin$/, 'IE'],
    [/^Asia\/Tokyo$/, 'JP'], [/^Asia\/Seoul$/, 'KR'],
    [/^Asia\/(Kolkata|Calcutta)$/, 'IN'],
    [/^Australia\//, 'AU'], [/^Pacific\/Auckland$/, 'NZ'],
    [/^America\/Caracas$/, 'VE'], [/^America\/Guayaquil$/, 'EC'],
    [/^America\/Guatemala$/, 'GT'], [/^America\/Havana$/, 'CU'],
    [/^America\/Santo_Domingo$/, 'DO'], [/^America\/Puerto_Rico$/, 'PR'],
    [/^America\/Montevideo$/, 'UY'], [/^America\/Asuncion$/, 'PY'],
    [/^America\/La_Paz$/, 'BO'], [/^America\/Costa_Rica$/, 'CR'],
    [/^America\/Panama$/, 'PA'], [/^America\/Tegucigalpa$/, 'HN'],
    [/^America\/El_Salvador$/, 'SV'], [/^America\/Managua$/, 'NI']
  ];
  function detectCountry() {
    try {
      var tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      for (var i = 0; i < TZ_COUNTRY.length; i++) {
        if (TZ_COUNTRY[i][0].test(tz)) return TZ_COUNTRY[i][1];
      }
    } catch(e) {}
    var lang = (navigator.language || '').split('-');
    return lang.length > 1 ? lang[1].toUpperCase() : '';
  }

  // ---------- Festejos nacionales (solo en su pais) ----------
  // clave MM-DD -> [nombre, emojis que caen, color]
  var NATIONAL = {
    MX: {'09-16':['¡Feliz Día de la Independencia!','🎉🟢⚪🔴','#00c853'],
         '11-01':['Día de Muertos','🌼💀🕯️','#ff9100'],
         '11-02':['Día de Muertos','🌼💀🕯️','#ff9100'],
         '11-20':['Día de la Revolución Mexicana','🇲🇽🎉','#00c853'],
         '12-28':['Día de los Inocentes','🤡😂','#ff4081'],
         '05-10':['Día de las Madres','💐🌸','#ff4081']},
    US: {'07-04':['Happy Independence Day!','🎆⭐🇺🇸','#448aff']},
    ES: {'10-12':['¡Feliz Fiesta Nacional!','🇪🇸🎉','#ff3d00']},
    AR: {'07-09':['¡Feliz Día de la Independencia!','🇦🇷🎉','#40c4ff'],
         '05-25':['¡Feliz Día de la Patria!','🇦🇷🎉','#40c4ff']},
    CO: {'07-20':['¡Feliz Día de la Independencia!','🇨🇴🎉','#ffd600'],
         '08-07':['Batalla de Boyacá','🇨🇴🎉','#ffd600']},
    CL: {'09-18':['¡Felices Fiestas Patrias!','🇨🇱🎉','#ff5252'],
         '09-19':['¡Felices Fiestas Patrias!','🇨🇱🎉','#ff5252']},
    PE: {'07-28':['¡Felices Fiestas Patrias!','🇵🇪🎉','#ff5252']},
    BR: {'09-07':['Feliz Dia da Independência!','🇧🇷🎉','#00c853']},
    CA: {'07-01':['Happy Canada Day!','🍁🇨🇦','#ff5252']},
    GB: {'04-23':['Happy St George\'s Day!','🌹🏴󐁧󐁢󐁥󐁮󐁧󐁿','#ff5252']},
    FR: {'07-14':['Joyeuse Fête Nationale!','🇫🇷🎆','#448aff']},
    DE: {'10-03':['Tag der Deutschen Einheit!','🇩🇪🎉','#ffd600']},
    IT: {'06-02':['Buona Festa della Repubblica!','🇮🇹🎉','#00c853']},
    PT: {'06-10':['Feliz Dia de Portugal!','🇵🇹🎉','#00c853']},
    JP: {'02-11':['建国記念の日','🇯🇵🎉','#ff5252'],
         '05-03':['憲法記念日','🇯🇵🎉','#ff5252']},
    KR: {'08-15':['광복절','🇰🇷🎉','#448aff']},
    IN: {'08-15':['Happy Independence Day!','🇮🇳🎉','#ff9100'],
         '01-26':['Happy Republic Day!','🇮🇳🎉','#ff9100']},
    AU: {'01-26':['Happy Australia Day!','🇦🇺🎉','#448aff']},
    NZ: {'02-06':['Happy Waitangi Day!','🇳🇿🎉','#40c4ff']},
    VE: {'07-05':['¡Feliz Día de la Independencia!','🇻🇪🎉','#ffd600']},
    EC: {'08-10':['¡Feliz Día de la Independencia!','🇪🇨🎉','#ffd600']},
    GT: {'09-15':['¡Feliz Día de la Independencia!','🇬🇹🎉','#40c4ff']},
    CU: {'07-26':['Día de la Rebeldía Nacional','🇨🇺🎉','#ff5252']},
    DO: {'02-27':['¡Feliz Día de la Independencia!','🇩🇴🎉','#448aff']},
    UY: {'08-25':['¡Feliz Día de la Independencia!','🇺🇾🎉','#40c4ff']},
    PY: {'05-14':['¡Feliz Día de la Independencia!','🇵🇾🎉','#ff5252']},
    BO: {'08-06':['¡Feliz Día de la Independencia!','🇧🇴🎉','#00c853']},
    CR: {'09-15':['¡Feliz Día de la Independencia!','🇨🇷🎉','#448aff']},
    PA: {'11-03':['¡Feliz Día de la Independencia!','🇵🇦🎉','#448aff']},
    HN: {'09-15':['¡Feliz Día de la Independencia!','🇭🇳🎉','#40c4ff']},
    SV: {'09-15':['¡Feliz Día de la Independencia!','🇸🇻🎉','#448aff']},
    NI: {'09-15':['¡Feliz Día de la Independencia!','🇳🇮🎉','#40c4ff']}
  };

  // ---------- Festejos para todo el mundo ----------
  var WORLD = {
    '01-01':['¡Feliz Año Nuevo!','🎆🎉✨','#ffd600'],
    '12-31':['¡Feliz Nochevieja!','🎆🥳✨','#ffd600'],
    '12-24':['¡Feliz Nochebuena!','🎄❄️⭐','#00e676'],
    '12-25':['¡Feliz Navidad!','🎄❄️🎁','#00e676'],
    '02-14':['¡Feliz San Valentín!','❤️💕💖','#ff4081'],
    '10-31':['¡Feliz Halloween!','🎃👻🦇','#ff9100'],
    '04-22':['Día de la Madre Tierra','🍃🌍🌱','#00c853'],
    '04-23':['Día Mundial del Libro','📚📖✨','#40c4ff'],
    '03-14':['Día de Pi (3.14)','π🥧🔢','#b388ff'],
    '03-22':['Día Mundial del Agua','💧🌊💙','#29b6f6'],
    '06-08':['Día Mundial de los Océanos','🌊🐠🫧','#29b6f6'],
    '06-16':['Día Mundial de las Tortugas Marinas','🐢🌊💚','#00c853'],
    '07-07':['Día Mundial del Chocolate','🍫🍩✨','#a1887f'],
    '07-17':['Día Mundial del Emoji','😀🎉📌','#ffd600'],
    '08-08':['Día Internacional del Gato','🐱🐈😻','#ffab40'],
    '04-30':['Día Internacional del Jazz','🎷🎵🎶','#b388ff'],
    '04-21':['Día Mundial de la Creatividad','🎨💡🌈','#ff4081'],
    '04-01':['Día de las Bromas','🤡😂🎈','#ff4081'],
    '05-04':['May the 4th be with you','⚔️🌌✨','#ffd600'],
    '07-22':['¡Aniversario de wotOSC!','🎂🎉📌','#00e676']
  };

  function easterSunday(year) { // Computus: fecha de Pascua de cada ano
    var a = year % 19, b = Math.floor(year/100), c = year % 100;
    var d = Math.floor(b/4), e = b % 4, f = Math.floor((b+8)/25);
    var g = Math.floor((b-f+1)/3), h = (19*a + b - d - g + 15) % 30;
    var i = Math.floor(c/4), k = c % 4;
    var l = (32 + 2*e + 2*i - h - k) % 7;
    var m = Math.floor((a + 11*h + 22*l) / 451);
    var month = Math.floor((h + l - 7*m + 114) / 31);
    var day = ((h + l - 7*m + 114) % 31) + 1;
    return {month: month, day: day};
  }
  function thanksgivingUS(year) { // cuarto jueves de noviembre
    var d = new Date(year, 10, 1);
    var offset = (4 - d.getDay() + 7) % 7;
    return 1 + offset + 21;
  }

  function todaysCelebration(now) {
    var key = String(now.getMonth()+1).padStart(2,'0') + '-' + String(now.getDate()).padStart(2,'0');
    var country = detectCountry();
    if (country === 'US' && now.getMonth() === 10 && now.getDate() === thanksgivingUS(now.getFullYear())) {
      return ['Happy Thanksgiving!','🦃🍂🥧','#ff9100'];
    }
    var nat = NATIONAL[country];
    if (nat && nat[key]) return nat[key];
    var eas = easterSunday(now.getFullYear());
    if (now.getMonth()+1 === eas.month && now.getDate() === eas.day) {
      return ['¡Feliz Pascua!','🐰🥚🌸','#f48fb1'];
    }
    return WORLD[key] || null;
  }

  function decorate(celeb) {
    if (!celeb || document.getElementById('celebration-banner')) return;
    if (localStorage.getItem('osc_effects') === 'off') return;
    document.documentElement.style.setProperty('--accent-color', celeb[2]);
    var banner = document.createElement('div');
    banner.id = 'celebration-banner';
    banner.textContent = Array.from(celeb[1])[0] + ' ' + celeb[0];
    var header = document.querySelector('header');
    if (header) header.appendChild(banner);
    var emojis = Array.from(celeb[1]);
    var layer = document.createElement('div');
    layer.id = 'celebration-layer';
    for (var i = 0; i < 36; i++) {
      var s = document.createElement('span');
      s.textContent = emojis[i % emojis.length];
      s.style.left = (Math.random() * 100) + 'vw';
      s.style.fontSize = (14 + Math.random() * 22) + 'px';
      s.style.animationDuration = (6 + Math.random() * 8) + 's';
      s.style.animationDelay = (-Math.random() * 12) + 's';
      layer.appendChild(s);
    }
    document.body.appendChild(layer);
  }

  // ---------- Reloj esquina superior izquierda ----------
  function tickClock() {
    var box = document.getElementById('clock-box');
    if (!box) return;
    var now = new Date();
    var fecha = now.toLocaleDateString(window.oscLang === 'en' ? 'en-US' : 'es-MX', {weekday:'long', day:'numeric', month:'long'});
    var hora = now.toLocaleTimeString(window.oscLang === 'en' ? 'en-US' : 'es-MX', {hour:'numeric', minute:'2-digit', second:'2-digit'});
    box.innerHTML = '<strong>' + hora + '</strong><span>' + fecha + '</span>';
  }

  document.addEventListener('DOMContentLoaded', function() {
    tickClock();
    setInterval(tickClock, 1000);
    decorate(todaysCelebration(new Date()));
    window.renderContinueWatching();
  });
})();


/* Pop para TODOS los botones presionables (hover) */
document.addEventListener('mouseover', function(e) {
  var el = e.target.closest ? e.target.closest('button, summary, a, .thumb-container, .continue-thumb') : null;
  if (!el) return;
  if (el.contains(e.relatedTarget)) return; // ya estabamos dentro
  playGuiHoverSound();
});


/* ============================================================
   Quitar efectos + cambio de idioma (ES/EN)
   ============================================================ */
(function() {
  window.oscLang = localStorage.getItem('osc_lang') || 'es';
  var T = {
    es: {subtitle:'¡El archivo definitivo de BFDI, II, ONE Y más!', menu:'Menú', account:'Cuenta',
      config:'Configuración', more:'Más opciones', favs:'⭐ Ver Favoritos', watched:'✅ Ver Vistos',
      volume:'🔊 Volumen de Interfaz:', episodes:'📊 Episodios', all:'Todos',
      search:'🔍 Buscar episodios por título...', themeLight:'☀️ Modo Claro', themeDark:'🌙 Modo Oscuro',
      sidebarTheme:'☀️ Cambiar Tema (Claro/Oscuro)', music:'🎵 Música de fondo: ',
      effectsOff:'✨ Quitar efectos', effectsOn:'✨ Poner efectos', lang:'🌐 Language: Español'},
    en: {subtitle:'The definitive archive of BFDI, II, ONE and more!', menu:'Menu', account:'Account',
      config:'Settings', more:'More options', favs:'⭐ View Favorites', watched:'✅ View Watched',
      volume:'🔊 Interface Volume:', episodes:'📊 Episodes', all:'All',
      search:'🔍 Search episodes by title...', themeLight:'☀️ Light Mode', themeDark:'🌙 Dark Mode',
      sidebarTheme:'☀️ Change Theme (Light/Dark)', music:'🎵 Background music: ',
      effectsOff:'✨ Remove effects', effectsOn:'✨ Add effects', lang:'🌐 Idioma: English'}
  };
  function setText(id, txt) { var el = document.getElementById(id); if (el) el.textContent = txt; }
  window.applyLang = function() {
    var t = T[window.oscLang] || T.es;
    document.documentElement.lang = window.oscLang;
    setText('subtitle', t.subtitle); setText('menu-title', t.menu);
    setText('account-title', t.account); setText('config-title', t.config);
    setText('more-title', t.more); setText('favs-btn', t.favs);
    setText('watched-btn', t.watched); setText('volume-label', t.volume);
    setText('episodes-summary', t.episodes); setText('sidebar-theme-toggle', t.sidebarTheme);
    setText('lang-btn', t.lang);
    var search = document.getElementById('search-input');
    if (search) search.placeholder = t.search;
    var allBtn = document.querySelector('.filter-btn[data-show="all"]');
    if (allBtn) allBtn.textContent = t.all;
    var themeBtn = document.getElementById('theme-toggle');
    if (themeBtn) {
      var dark = document.documentElement.getAttribute('data-theme') !== 'light';
      themeBtn.textContent = dark ? t.themeLight : t.themeDark;
    }
    var musicBtn = document.getElementById('bg-music-btn');
    if (musicBtn) musicBtn.textContent = t.music + (musicBtn.textContent.indexOf('ON') !== -1 ? 'ON' : 'OFF');
    updateEffectsBtn();
    if (window.renderContinueWatching) window.renderContinueWatching();
  };
  function updateEffectsBtn() {
    var btn = document.getElementById('effects-btn');
    if (!btn) return;
    var off = localStorage.getItem('osc_effects') === 'off';
    btn.textContent = off ? T[window.oscLang].effectsOn : T[window.oscLang].effectsOff;
  }
  document.addEventListener('DOMContentLoaded', function() {
    var effectsBtn = document.getElementById('effects-btn');
    if (effectsBtn) effectsBtn.addEventListener('click', function() {
      var off = localStorage.getItem('osc_effects') === 'off';
      if (off) {
        localStorage.removeItem('osc_effects');
        location.reload(); // vuelve la decoracion del dia
      } else {
        localStorage.setItem('osc_effects', 'off');
        var layer = document.getElementById('celebration-layer');
        var banner = document.getElementById('celebration-banner');
        if (layer) layer.remove();
        if (banner) banner.remove();
        updateEffectsBtn();
      }
    });
    var langBtn = document.getElementById('lang-btn');
    if (langBtn) langBtn.addEventListener('click', function() {
      window.oscLang = window.oscLang === 'en' ? 'es' : 'en';
      localStorage.setItem('osc_lang', window.oscLang);
      window.applyLang();
    });
    window.applyLang();
  });
})();
