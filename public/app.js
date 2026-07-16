/**
 * Ankara Dolmuş Takip - No-Build Vanilla JS
 * 5 State (Durum) Makinesi Tabanlı UI
 */

const API_BASE = '/api';

// ==========================================
// STATE YÖNETİMİ
// ==========================================
const AppState = {
  currentScreen: 1,
  userLocation: null, // {lat, lng}
  nearestRoute: null, // Ekran 3 için
  routes: [],         // Ekran 4 için
  map: null,
  layers: {
    userMarker: null,
    nearestLine: null,
    distanceBubble: null,
    routeLines: []    // Ekran 5 için çizilen rotalar
  },
  
  setScreen(screenId) {
    document.querySelectorAll('.screen').forEach(el => el.classList.remove('active'));
    document.getElementById(`screen-${screenId}`).classList.add('active');
    this.currentScreen = screenId;
    
    // Ekran geçişlerine özel harita ayarları
    if (this.map) {
      setTimeout(() => this.map.invalidateSize(), 300);
      
      // Ekran 2'de haritayı interaktif yap
      if (screenId === 2) {
        this.clearMapLayers();
        this.map.dragging.enable();
        this.map.touchZoom.enable();
        this.map.doubleClickZoom.enable();
        this.map.scrollWheelZoom.enable();
      } else if (screenId === 3 || screenId === 4 || screenId === 5) {
        // Sonuç ekranlarında haritayı kilitle (sadece görsel)
        // this.map.dragging.disable();
        // İsteğe bağlı: Kapatırsak kullanıcı haritada gezinemez, açık kalsın.
      }
    }
  },

  clearMapLayers() {
    if (this.layers.userMarker) this.map.removeLayer(this.layers.userMarker);
    if (this.layers.nearestLine) this.map.removeLayer(this.layers.nearestLine);
    if (this.layers.distanceBubble) this.map.removeLayer(this.layers.distanceBubble);
    this.layers.routeLines.forEach(l => this.map.removeLayer(l));
    this.layers.routeLines = [];
  }
};

// ==========================================
// BAŞLANGIÇ & HARİTA
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  initMap();
  bindEvents();
});

function initMap() {
  // Ankara Merkezi
  AppState.map = L.map('map', {
    center: [39.92077, 32.85411],
    zoom: 13,
    zoomControl: false // Tasarıma uygun olması için kendi zoomumuzu veya gizli tutuyoruz
  });

  // Temiz, gri ağırlıklı harita altlığı (CartoDB Positron tarzı)
  L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
    maxZoom: 19,
    attribution: ''
  }).addTo(AppState.map);
}

// ==========================================
// OLAY DİNLEYİCİLERİ (EVENTS)
// ==========================================
function bindEvents() {
  // --- EKRAN 1 ---
  document.getElementById('btn-allow-location').addEventListener('click', requestLocation);
  document.getElementById('btn-deny-location').addEventListener('click', () => {
    AppState.setScreen(2); // Manuel konuma geç
  });

  // --- EKRAN 2 ---
  document.getElementById('btn-confirm-location').addEventListener('click', () => {
    const center = AppState.map.getCenter();
    AppState.userLocation = { lat: center.lat, lng: center.lng };
    fetchRoutes(AppState.userLocation.lat, AppState.userLocation.lng);
  });

  // --- EKRAN 3 ---
  document.getElementById('btn-back-screen3').addEventListener('click', () => {
    AppState.setScreen(2);
  });

  // --- EKRAN 4 ---
  document.getElementById('btn-reselect-location').addEventListener('click', () => {
    AppState.setScreen(2);
  });

  // --- EKRAN 5 ---
  document.getElementById('btn-back-screen5').addEventListener('click', () => {
    // Ekran 4'e dön ve bounds'u kullanıcı konumuna al
    AppState.setScreen(4);
    if (AppState.userLocation) {
      AppState.map.setView([AppState.userLocation.lat, AppState.userLocation.lng], 14, { animate: true });
    }
    // Tüm rotaları silip sadece pin kalsın diyebiliriz, ama Ekran 4'te rotaları görmek istenmeyebilir (sadece kartlar)
    AppState.layers.routeLines.forEach(l => AppState.map.removeLayer(l));
    AppState.layers.routeLines = [];
  });
}

// ==========================================
// LOKASYON & API İŞLEMLERİ
// ==========================================
function requestLocation() {
  const btn = document.getElementById('btn-allow-location');
  const originalText = btn.innerText;
  btn.innerText = "Bulunuyor...";
  btn.disabled = true;

  if (!navigator.geolocation) {
    alert("Tarayıcınız konum özelliğini desteklemiyor.");
    btn.innerText = originalText;
    btn.disabled = false;
    return AppState.setScreen(2);
  }

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      btn.innerText = originalText;
      btn.disabled = false;
      AppState.userLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      
      // Haritayı kullanıcının konumuna taşı
      AppState.map.setView([AppState.userLocation.lat, AppState.userLocation.lng], 15);
      
      // Rotayı ara
      fetchRoutes(AppState.userLocation.lat, AppState.userLocation.lng);
    },
    (err) => {
      console.warn('Konum izni reddedildi veya hata:', err.message);
      btn.innerText = originalText;
      btn.disabled = false;
      AppState.setScreen(2);
    },
    { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
  );
}

async function fetchRoutes(lat, lng) {
  // Yükleniyor durumu (Opsiyonel: Butonlara loading eklenebilir)
  try {
    const res = await fetch(`${API_BASE}/routes/search?lat=${lat}&lng=${lng}`);
    const data = await res.json();

    AppState.clearMapLayers();

    if (!res.ok || data.found === false) {
      // EKRAN 3: Hat bulunamadı (500m dışı)
      handleNoRoutesFound(data, lat, lng);
    } else {
      // EKRAN 4: Hatlar bulundu
      handleRoutesFound(data, lat, lng);
    }
  } catch (err) {
    console.error('API Hatası:', err);
    alert('Sunucuya bağlanılamadı.');
  }
}

// ==========================================
// EKRAN 3 MANTIĞI (500m dışı)
// ==========================================
function handleNoRoutesFound(data, lat, lng) {
  AppState.setScreen(3);
  
  const userLatLng = [lat, lng];
  let targetLatLng = null;
  let distanceLabel = 'Bilinmiyor';

  if (data.nearest_route && data.nearest_route.closest_point) {
    targetLatLng = [data.nearest_route.closest_point.latitude, data.nearest_route.closest_point.longitude];
    distanceLabel = data.nearest_route.distance.label;
  }

  // 1. Kullanıcı Noktası
  AppState.layers.userMarker = L.circleMarker(userLatLng, {
    radius: 8,
    fillColor: '#323A40',
    color: '#ffffff',
    weight: 3,
    fillOpacity: 1
  }).addTo(AppState.map);

  if (targetLatLng) {
    // 2. Hedef Noktası (Mavi nokta)
    const targetMarker = L.divIcon({
      className: 'dot-marker',
      iconSize: [16, 16],
      iconAnchor: [8, 8]
    });
    const nearestPt = L.marker(targetLatLng, { icon: targetMarker }).addTo(AppState.map);
    AppState.layers.routeLines.push(nearestPt); // Temizlemek için array'e at

    // 3. Kesintisiz Mavi Çizgi
    AppState.layers.nearestLine = L.polyline([userLatLng, targetLatLng], {
      color: '#1D4ED8', // Koyu/Canlı Mavi
      weight: 3,
      opacity: 0.8,
      dashArray: null // Kesintisiz
    }).addTo(AppState.map);

    // 4. Mesafe Baloncuğu (Çizginin ortasına)
    const midLat = (userLatLng[0] + targetLatLng[0]) / 2;
    const midLng = (userLatLng[1] + targetLatLng[1]) / 2;
    
    const bubbleIcon = L.divIcon({
      className: 'distance-bubble',
      html: distanceLabel,
      iconSize: [60, 24],
      iconAnchor: [30, 12]
    });
    AppState.layers.distanceBubble = L.marker([midLat, midLng], { icon: bubbleIcon }).addTo(AppState.map);

    // 5. Haritayı ikisini de görecek şekilde ayarla (fitBounds)
    const bounds = L.latLngBounds([userLatLng, targetLatLng]);
    AppState.map.fitBounds(bounds, { padding: [50, 150] }); // Üst ovalden dolayı alt tarafa padding
  }
}

// ==========================================
// EKRAN 4 MANTIĞI (Hat Listesi)
// ==========================================
function handleRoutesFound(data, lat, lng) {
  AppState.routes = data.routes;
  AppState.setScreen(4);

  // Kullanıcı pinini haritaya ekle
  AppState.layers.userMarker = L.circleMarker([lat, lng], {
    radius: 8,
    fillColor: '#323A40',
    color: '#ffffff',
    weight: 3,
    fillOpacity: 1
  }).addTo(AppState.map);
  
  // Haritayı merkeze al
  AppState.map.setView([lat, lng], 14, { animate: true });

  // DOM Güncellemesi
  document.getElementById('route-count').innerText = data.routes.length;
  
  const listContainer = document.getElementById('route-list');
  listContainer.innerHTML = '';

  data.routes.forEach(route => {
    // Tahmini varış süresi kapsülü
    let etaText = "Bilinmiyor";
    if (route.eta) {
      if (route.eta.status === 'DEPARTING') etaText = 'Kalkıyor';
      else if (route.eta.label) etaText = route.eta.label; // Örn: 5-15 dk
    }

    // Yön metnini rotanın adından çıkartma
    // Örn: BATIKENT - ULUS -> gidis ise ULUS, donus ise BATIKENT
    let destination = capitalize(route.direction);
    if (route.name && route.name.includes('-')) {
      const parts = route.name.split('-');
      destination = route.direction === 'gidis' ? parts[parts.length - 1] : parts[0];
      destination = capitalize(destination.trim());
    }

    const directionIcon = `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"></path></svg>`;

    const card = document.createElement('div');
    card.className = 'route-card';
    card.innerHTML = `
      <div class="card-left-section">
        <div class="card-col align-center">
          <span class="tiny-label">Hattın adı</span>
          <span class="val-text">${route.name}</span>
        </div>
        <div class="card-col align-center">
           <span class="tiny-label">Hattın yönü</span>
           <span class="val-text flex-center">${directionIcon} ${destination} yönü</span>
        </div>
      </div>
      <div class="card-right-section">
        <span class="tiny-label">Tahmini varış süresi</span>
        <span class="pill-dark">${etaText}</span>
      </div>
    `;

    // Karta tıklanınca Ekran 5'e geç
    card.addEventListener('click', () => showRouteDetail(route));
    listContainer.appendChild(card);
  });
}

// ==========================================
// EKRAN 5 MANTIĞI (Detay & Rota Çizimi)
// ==========================================
function showRouteDetail(route) {
  AppState.setScreen(5);

  let destination = capitalize(route.direction);
  if (route.name && route.name.includes('-')) {
    const parts = route.name.split('-');
    destination = route.direction === 'gidis' ? parts[parts.length - 1] : parts[0];
    destination = capitalize(destination.trim());
  }

  // Üstteki Info Card'ı doldur
  document.getElementById('detail-route-name').innerText = route.name;
  document.getElementById('detail-route-direction').innerText = destination + ' yönü';
  
  // Uzunluk km olarak
  const lengthKm = (route.route_length_m / 1000).toFixed(0);
  document.getElementById('detail-route-length').innerText = `${lengthKm} km`;

  // Haritadaki eski çizimleri temizle
  AppState.layers.routeLines.forEach(l => AppState.map.removeLayer(l));
  AppState.layers.routeLines = [];

  if (route.path && route.path.coordinates) {
    // GeoJSON [lng, lat] formatında gelir, Leaflet [lat, lng] bekler
    const latLngs = route.path.coordinates.map(coord => [coord[1], coord[0]]);
    
    const polyline = L.polyline(latLngs, {
      color: '#2563EB', // Kalın Canlı Mavi
      weight: 6,
      opacity: 1,
      lineCap: 'round',
      lineJoin: 'round'
    }).addTo(AppState.map);

    AppState.layers.routeLines.push(polyline);

    // Animasyonlu bounds
    AppState.map.fitBounds(polyline.getBounds(), { padding: [50, 50], animate: true, duration: 1 });
  }
}

// Helper
function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}
