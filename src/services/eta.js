/**
 * src/services/eta.js
 * ─────────────────────────────────────────────────────────────
 * Sentetik ETA (Tahmini Varış Süresi) Algoritması
 *
 * Hesaplama: üç bileşen birleştirilir
 *
 *  1. Bekleme süresi  — bir sonraki dolmuşun ne zaman geleceği
 *  2. Yürüme süresi   — kullanıcı → en yakın durağa kadar
 *  3. Trafik katsayısı— saate göre akış yoğunluğu (Google Maps simülasyonu)
 *
 * Sonuç: "5-10 dk", "11-18 dk" gibi dürüst aralıklar döner.
 * ─────────────────────────────────────────────────────────────
 */

// ── Trafik Katsayısı (saat → çarpan) ─────────────────────────────────────────
// 1.0 = akıcı, 2.0 = yoğun trafik
const TRAFFIC_PROFILE = [
  // saat: [gün_başlangıcı, gün_sonu], katsayı
  { from:  0, to:  6, factor: 1.0 }, // gece — boş yol
  { from:  6, to:  8, factor: 1.4 }, // sabah yoğunluğu başlangıcı
  { from:  8, to: 10, factor: 1.9 }, // sabah pik
  { from: 10, to: 12, factor: 1.3 }, // öğle arası
  { from: 12, to: 14, factor: 1.5 }, // öğle piki
  { from: 14, to: 17, factor: 1.2 }, // öğleden sonra normal
  { from: 17, to: 19, factor: 2.0 }, // akşam pik (en yoğun)
  { from: 19, to: 21, factor: 1.5 }, // akşam yoğunluğu azalıyor
  { from: 21, to: 24, factor: 1.1 }, // gece normale dönüş
];

/**
 * Şu anki saate göre trafik katsayısını döndürür.
 * @returns {number} 1.0 – 2.0 arası katsayı
 */
function getTrafficFactor() {
  const hour = new Date().getHours();
  const slot = TRAFFIC_PROFILE.find(s => hour >= s.from && hour < s.to);
  return slot ? slot.factor : 1.0;
}

// ── Ortalama Dolmuş Hızı (km/h) ───────────────────────────────────────────────
// Şehir içi dolmuş, duraksız ulaşım değil — durak bekleme dahil
const BASE_SPEED_KMH = 22; // ~22 km/h duraksız ortalama

// ── Yürüme hızı ───────────────────────────────────────────────────────────────
const WALK_SPEED_KMH = 4.5;

/**
 * Kullanıcı için tahmini varış süresini hesaplar.
 *
 * @param {object} params
 * @param {number}  params.distanceToRouteM   — kullanıcı → rota mesafesi (metre)
 * @param {number}  params.routeLengthM        — rota toplam uzunluğu (metre)
 * @param {number|null} params.frequencyMin    — sefer sıklığı (dakika), null ise sabit seferli
 * @param {string[]|null} params.exactDeps     — sabit kalkış saatleri ["07:15","07:45"...]
 * @param {string}  params.startTime           — servis başlangıç saati "06:00"
 * @param {string}  params.endTime             — servis bitiş saati "23:00"
 * @returns {{
 *   waitMin: number,
 *   walkMin: number,
 *   travelMin: number,
 *   totalMin: number,
 *   rangeLabel: string,
 *   trafficFactor: number,
 *   nextDeparture: string|null,
 *   serviceStatus: 'active'|'not_started'|'ended'
 * }}
 */
export function computeETA({
  distanceToRouteM,
  routeLengthM = 3000,
  frequencyMin  = null,
  exactDeps     = null,
  startTime,
  endTime,
}) {
  const now          = new Date();
  const currentHHMM  = now.toTimeString().slice(0, 5);
  const trafficFactor = getTrafficFactor();

  // ── Servis durumu kontrolü ─────────────────────────────────────────────────
  const serviceStatus = getServiceStatus(currentHHMM, startTime, endTime);

  // ── 1. Yürüme süresi (kullanıcı → durağa) ─────────────────────────────────
  const walkMin = Math.ceil((distanceToRouteM / 1000) / WALK_SPEED_KMH * 60);

  // ── 2. Bekleme süresi (bir sonraki dolmuş) ────────────────────────────────
  let waitMin       = 0;
  let nextDeparture = null;

  if (serviceStatus === 'active') {
    if (exactDeps && exactDeps.length > 0) {
      // Sabit saatli — bir sonraki kalkışı bul
      const result = nextExactDeparture(currentHHMM, exactDeps);
      waitMin       = result.waitMin;
      nextDeparture = result.departure;
    } else if (frequencyMin) {
      // Frekans bazlı — ortalama bekleme = frekans / 2
      // ± rastgele ±%20 varyasyon ekle (gerçekçilik)
      const avg = frequencyMin / 2;
      waitMin   = Math.max(1, Math.round(avg * (0.8 + Math.random() * 0.4)));
    }
  }

  // ── 3. Yolculuk süresi (rota uzunluğu üzerinden) ─────────────────────────
  const effectiveSpeedKMH = BASE_SPEED_KMH / trafficFactor;
  const travelMin = Math.ceil((routeLengthM / 1000) / effectiveSpeedKMH * 60);

  // ── 4. Toplam ve aralık ───────────────────────────────────────────────────
  const totalMin = walkMin + waitMin + travelMin;

  // Alt/Üst sınır: ±%15 belirsizlik marjı
  const lower = Math.max(1, Math.round(totalMin * 0.85));
  const upper = Math.round(totalMin * 1.15);
  const rangeLabel = lower === upper
    ? `~${lower} dk`
    : `${lower}-${upper} dk`;

  return {
    waitMin,
    walkMin,
    travelMin,
    totalMin,
    rangeLabel,
    trafficFactor: Math.round(trafficFactor * 10) / 10,
    nextDeparture,
    serviceStatus,
  };
}

// ── Yardımcı: Servis durumu ────────────────────────────────────────────────────
function getServiceStatus(currentHHMM, startTime, endTime) {
  if (currentHHMM < startTime) return 'not_started';
  if (currentHHMM > endTime)   return 'ended';
  return 'active';
}

// ── Yardımcı: Sabit seferli hatlarda bir sonraki kalkış ───────────────────────
function nextExactDeparture(currentHHMM, departures) {
  const sorted = [...departures].sort();
  const next   = sorted.find(d => d > currentHHMM);

  if (!next) {
    return { departure: null, waitMin: 0 };
  }

  const [ch, cm] = currentHHMM.split(':').map(Number);
  const [nh, nm] = next.split(':').map(Number);
  const waitMin  = (nh * 60 + nm) - (ch * 60 + cm);

  return { departure: next, waitMin: Math.max(0, waitMin) };
}

// ── Aktif sefer programını döndür ─────────────────────────────────────────────
/**
 * Rotanın o günkü aktif sefer programını seçer.
 * @param {Array}  schedules   — prisma Schedule[]
 * @returns {object|null}
 */
export function getActiveSchedule(schedules) {
  if (!schedules?.length) return null;

  const dow = new Date().getDay(); // 0=Pazar, 6=Cumartesi
  let dayType;
  if      (dow === 0)            dayType = 'sunday';
  else if (dow === 6)            dayType = 'saturday';
  else                           dayType = 'weekday';

  return (
    schedules.find(s => s.is_active && s.day_type === dayType) ||
    schedules.find(s => s.is_active && s.day_type === 'weekday') ||
    schedules.find(s => s.is_active) ||
    null
  );
}
