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
2. `supabase/schema.sql` içeriğini Supabase SQL Editor'da çalıştır. Her takvim için 1.Ders–10.Ders etiketleri oluşturulur.
3. `.env.example` dosyasını `.env.local` adıyla kopyalayıp proje URL'sini, publishable key'i, site adresini ve sunucu tarafında kullanılacak service role key'i ekle. Service role key'i `NEXT_PUBLIC_` ile başlayan bir değişkene koyma.
4. Geliştirme sunucusunu yeniden başlat.
5. Supabase Auth URL ayarlarında `NEXT_PUBLIC_SITE_URL` adresini ve `/auth/callback` yönlendirme adresini izin verilen adreslere ekle.
6. Yönetici hesabı oluştur. Kullanıcılar e-posta daveti alır; davet bağlantısını açıp kendi şifrelerini belirleyerek giriş yaparlar.

Yönetici davet sırasında kullanıcıya takvimi görüntüleme, programları yönetme ve kullanıcıları yönetme izinlerini ayrı ayrı verebilir; bu izinler sonradan da değiştirilebilir. Program yönetme yetkisi olan kullanıcılar etiket ekleyebilir, düzenleyebilir, silebilir ve programlara atayabilir. Etiketler sidebar'dan takvim görünümünü filtreler. Programlar oluşturan kullanıcıyı kaydeder; sidebar'da kullanıcı seçilince takvim o kullanıcının eklediği programlara göre süzülür. Bu alanı tutmayan eski programlar mevcut hâliyle korunur. Yetkiler Supabase Row Level Security kurallarıyla sunucu tarafında uygulanır. Takvim programları belirli bir kullanıcıya atanmaz; ilgili kişi alanı serbest metindir.
