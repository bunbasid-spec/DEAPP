# DE·TR Kartlar

Kişisel **Almanca ↔ Türkçe** çevirmeli kart (flashcard) dil öğrenme uygulaması.  
**Google Tablolar** (Apps Script Web App + PIN) ile çift yönlü senkronize çalışır, **çevrimdışı (offline)** modda kesintisiz devam eder ve **iPhone 17 Pro** Ana Ekrana Ekleme (PWA) deneyimine tam uyumludur.

## Özellikler

- **3D Çevirmeli Kartlar:** `DE → TR`, `TR → DE` ve `Karışık` çalışma yönü
- **Çoklu Liste Seçimi:** Google Tablodaki her sekme ayrı liste; tek tek, çoklu veya **Tümünü Seç** ile çalışma
- **Kaldığın Yerden Devam Et:** Telefon ↔ Web arasında `_Oturum` sekmesi üzerinden eşitlenir
- **Offline-First:** `IndexedDB` + `Service Worker` ile internet yokken çalışma, ekleme/düzenleme/silme; internet gelince otomatik eşitleme kuyruğu (`batchSync`)
- **Cümle Yönetimi (CRUD):** Uygulama içinden anlık arama, ekleme, düzenleme, başka listeye taşıma ve silme
- **Sesli Telaffuz (TTS):** `de-DE` ve `tr-TR` seslendirme, `0.75x` yavaş dinleme ve isteğe bağlı otomatik okuma
- **Akıllı Aralıklı Tekrar (SRS):** `Tekrar Et` (`10 dk`), `Zorlandım`, `Bildim`
- **OLED Gece Modu + Açık Tema + Sistem:** iPhone 17 Pro güvenli alan (Dynamic Island & Home Indicator) uyumlu

## Google Tablolar Kurulumu (Seçenek A)

1. `templates/DE_TR_Kartlar_Ornek.xlsx` dosyasını Google Drive'a yükle.
2. Google E-Tablolar içinde açıp **Dosya → Google E-Tablolar olarak kaydet** seçeneğine tıkla.
3. Üst menüden **Uzantılar → Apps Komut Dosyası** yolunu aç.
4. `apps-script/Code.gs` dosyasının içeriğini yapıştır ve üstteki `ACCESS_PIN` değerini kendi özel PIN'inle değiştir.
5. **Dağıt → Yeni dağıtım → Tür: Web uygulaması** seç:
   - *Şunun olarak çalıştır:* **Ben**
   - *Erişim yetkisi olanlar:* **Herkes**
6. Oluşan Web App URL'sini (`.../exec`) ve PIN'ini uygulamada **Ayarlar → Google Tablolar Bağlantısı** alanına girip **Test Et, Kaydet & Eşitle** butonuna bas.

> **Gizlilik Notu:** Web App URL'si, PIN ve cümle verilerin GitHub reposunda **asla** tutulmaz; yalnızca kendi tarayıcında/iPhone'unda ve Google Drive'ında saklanır.

## iPhone 17 Pro'ya Kurulum (Ana Ekrana Ekle)

1. Canlı GitHub Pages adresini Safari'de aç.
2. Alt ortadaki **Paylaş** butonuna dokun → **Ana Ekrana Ekle**.
3. Uygulama tam ekran, Safari çubukları gizli ve çevrimdışı kullanıma hazır olarak açılır.
4. *(Önerilen)* Çevrimdışı doğal Almanca ses için iPhone'da **Ayarlar → Erişilebilirlik → Seslendirilen İçerik → Sesler → Almanca** bölümünden gelişmiş bir ses indir.

## Yerel Klasör / VS Code İle Çalışma

Herhangi bir build aracı (`npm` vb.) gerektirmez:

```bash
git clone https://github.com/bunbasid-spec/DEAPP.git
cd DEAPP
python3 -m http.server 8000
```

Ardından tarayıcıda `http://localhost:8000` adresini açabilirsin.
