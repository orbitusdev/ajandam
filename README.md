# Ajandam

Programları gün ve saat aralığıyla planlamak için Next.js, shadcn/ui ve Supabase ile hazırlanmış takvim uygulaması. Takvim kayıtları kullanıcılara bağlı değildir; ilgili kişi alanı isteğe bağlı serbest metindir.

## Geliştirme

```bash
npm install
npm run dev
```

Supabase bilgileri olmadan uygulama örnek verilerle açılır. Program ve kullanıcı değişiklikleri tarayıcının yerel depolamasında tutulur.

## Supabase kurulumu

1. Supabase projesi oluştur.
2. `supabase/schema.sql` içeriğini Supabase SQL Editor'da çalıştır. Her takvim için 1.Ders–10.Ders etiketleri oluşturulur; mevcut tek etiketli programlar yeni çoklu etiket yapısına taşınır.
3. `.env.example` dosyasını `.env.local` adıyla kopyalayıp proje URL'sini, publishable key'i, site adresini ve sunucu tarafında kullanılacak service role key'i ekle. Service role key'i `NEXT_PUBLIC_` ile başlayan bir değişkene koyma.
4. Geliştirme sunucusunu yeniden başlat.
5. Supabase Auth URL ayarlarında `SITE_URL` adresini ve `/auth/callback` yönlendirme adresini izin verilen adreslere ekle.
6. Supabase Dashboard'da **Authentication > Sign In / Providers > Email** bölümünden **Allow new users to sign up** seçeneğini kapat. Böylece ziyaretçiler kendileri hesap açamaz; kullanıcıları uygulamadaki davet akışıyla ekleyebilirsin.
7. İlk yönetici hesabı için **Authentication > Users > Add user** yolundan e-posta ve şifre belirleyerek kullanıcı oluştur. Girişte kullanıcı adı olarak bu e-posta adresini, şifre olarak belirlediğin şifreyi kullan. Varsayılan bir kullanıcı adı veya şifre yoktur; şema tetikleyicisi bu hesabı takvim sahibi olarak kaydeder.
8. Takvim aboneliği için `CALENDAR_FEED_ENCRYPTION_KEY` değişkenine `openssl rand -base64 32` ile oluşturulmuş ayrı bir anahtar ekle.

Yönetici davet sırasında kullanıcıya takvimi görüntüleme, programları yönetme ve kullanıcıları yönetme izinlerini ayrı ayrı verebilir; bu izinler sonradan da değiştirilebilir. Program yönetme yetkisi olan kullanıcılar etiket ekleyebilir, düzenleyebilir, silebilir ve programlara birden fazla etiket atayabilir. Etiketler sidebar'dan takvim görünümünü filtreler. Programlar oluşturan kullanıcıyı kaydeder; sidebar'da kullanıcı seçilince takvim o kullanıcının eklediği programlara göre süzülür. Bu alanı tutmayan eski programlar mevcut hâliyle korunur. Yetkiler Supabase Row Level Security kurallarıyla sunucu tarafında uygulanır. Takvim programları belirli bir kullanıcıya atanmaz; ilgili kişi alanı serbest metindir.

## Telefon takvimi aboneliği

Takvim yöneticisi, takvim ekranındaki **Takvime abone ol** düğmesinden ortak salt okunur abonelik bağlantısı oluşturabilir, kopyalayabilir, yenileyebilir veya iptal edebilir. Bağlantıdaki token veritabanında hash olarak doğrulanır ve yöneticilerin bağlantıyı tekrar görüntüleyebilmesi için ayrıca `CALENDAR_FEED_ENCRYPTION_KEY` ile şifrelenmiş biçimde saklanır. Anahtarı yedekle; anahtar değişirse kayıtlı bağlantı çözümlenemeyebilir.

Bağlantıyı iPhone'da Ayarlar > Takvim > Hesaplar > Hesap Ekle > Diğer > Takvim Aboneliği Ekle yoluyla; Android'de ise abonelik URL'si destekleyen takvim uygulamasında ekleyebilirsin. Program saatleri `Europe/Istanbul` saat dilimine göre yayınlanır. Telefon takvimleri güncellemeleri kendi yenileme sıklıklarına göre alır; anlık yenileme garanti edilmez. Bağlantıya sahip olan herkes takvimi görüntüleyebilir; bağlantıyı yenilemek veya iptal etmek eski URL'yi geçersiz kılar.

## Uygulamayı telefona kurma

Ajandam, web manifesti ve ana ekran ikonlarıyla PWA olarak kurulabilir. Uygulamayı HTTPS üzerinden aç; Android'de tarayıcı menüsünden **Uygulamayı yükle** veya **Ana ekrana ekle** seçeneğini, iPhone'da Safari paylaş menüsünden **Ana Ekrana Ekle** seçeneğini kullan. Uygulama şu anda çevrimdışı takvim verisi sunmaz.

## Ekran Görüntüleri

![Takvim](https://raw.githubusercontent.com/orbitusdev/ajandam/refs/heads/main/screenshots/takvim.png)

![Program Ekle](https://raw.githubusercontent.com/orbitusdev/ajandam/refs/heads/main/screenshots/program-ekle.png)

![Takvim Abonelik Baglantisi](https://raw.githubusercontent.com/orbitusdev/ajandam/refs/heads/main/screenshots/takvim-abonelik-baglantisi.png)