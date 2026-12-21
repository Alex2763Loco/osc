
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
var watchedIds = JSON.parse(localStorage.getItem('osc_watched') || '[]');
var currentUser = null;
var audioCtx = null;
var hoverVolume = 0.15;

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

function playGuiHoverSound() {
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

  if (currentUser) {
    db.collection('users').doc(currentUser.uid).set({
      favorites: favoriteIds
    }, { merge: true });
  } else {
    localStorage.setItem('osc_favs', JSON.stringify(favoriteIds));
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

  episodesContainer.innerHTML = '';
  ytPlayers = [];

  if (episodesToRender.length === 0) {
    var emptyMessage = currentFilter === 'favs'
      ? 'Aún no has guardado episodios en Favoritos (haz clic en la estrella ☆ para guardar uno).'
      : 'No se encontraron episodios.';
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

  var toggleBtn = document.getElementById('sidebar-toggle-btn');
  var closeBtn = document.getElementById('sidebar-close-btn');
  var overlay = document.getElementById('sidebar-overlay');
  var sidebarThemeToggle = document.getElementById('sidebar-theme-toggle');
  var volumeSlider = document.getElementById('volume-slider');

  if (toggleBtn) toggleBtn.addEventListener('click', openSidebar);
  if (closeBtn) closeBtn.addEventListener('click', closeSidebar);
  if (overlay) overlay.addEventListener('click', closeSidebar);

  if (volumeSlider) {
    hoverVolume = parseFloat(volumeSlider.value);
    videoVolume = Math.round(hoverVolume * 100);

    volumeSlider.addEventListener('input', function(e) {
      syncBgVolume(parseFloat(e.target.value));
      hoverVolume = parseFloat(e.target.value);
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
    if (user) {
      currentUser = user;
      setupProfile();

      var localFavs = JSON.parse(localStorage.getItem('osc_favs') || '[]');
      db.collection('users').doc(user.uid).get().then(function(doc) {
        if (doc.exists) {
          if (doc.data().favorites) {
            var cloudFavs = doc.data().favorites;
            favoriteIds = Array.from(new Set(localFavs.concat(cloudFavs)));
            db.collection('users').doc(user.uid).set({ favorites: favoriteIds }, { merge: true });
          } else {
            favoriteIds = localFavs;
          }
          if (doc.data().displayName) {
            localStorage.setItem('custom_display_name', doc.data().displayName);
          }
        } else {
          favoriteIds = localFavs;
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
    themeToggle.addEventListener('click', function() {
      var currentTheme = document.documentElement.getAttribute('data-theme');
      if (currentTheme === 'light') {
        document.documentElement.setAttribute('data-theme', 'dark');
        themeToggle.textContent = '☀️ Modo Claro';
      } else {
        document.documentElement.setAttribute('data-theme', 'light');
        themeToggle.textContent = '🌙 Modo Oscuro';
      }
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
