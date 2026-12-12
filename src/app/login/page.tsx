"use client";

import { CalendarDays, LockKeyhole } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isSupabaseConfigured) return;

    setError(null);
    setIsSubmitting(true);
    const supabase = createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (signInError) {
      setError(`Giriş yapılamadı: ${signInError.message}`);
      setIsSubmitting(false);
      return;
    }

    router.replace("/");
    router.refresh();
  }

  return (
    <main className="auth-page">
      <div className="auth-decoration auth-decoration-one" />
      <div className="auth-decoration auth-decoration-two" />
      <Link className="auth-brand" href="/">
        <span className="brand-icon"><CalendarDays size={19} strokeWidth={2.2} /></span>
        <span>ajandam<span className="brand-period">.</span></span>
      </Link>
      <section className="auth-card">
        <div className="auth-icon"><LockKeyhole size={21} /></div>
        <div className="auth-heading">
          <h1>Tekrar hoş geldin</h1>
          <p>Takvimine erişmek için giriş yap.</p>
        </div>

        {!isSupabaseConfigured ? (
          <div className="setup-notice">
            <strong>Supabase bağlantısı henüz ayarlanmadı</strong>
            <span>
              Canlı oturum açmak için proje URL&apos;si ve publishable key&apos;i
              `.env.local` dosyasına ekle. Demo takvim bu arada kullanılabilir.
            </span>
            <Button className="primary-action" onClick={() => router.push("/")}>
              Demo takvimine dön
            </Button>
          </div>
        ) : (
          <form className="auth-form" onSubmit={(event) => void handleSubmit(event)}>
            <label>
              E-posta
              <input
                autoComplete="email"
                required
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="ornek@firma.com"
              />
            </label>
            <label>
              Şifre
              <input
                autoComplete="current-password"
                required
                minLength={8}
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="En az 8 karakter"
              />
            </label>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <Button className="primary-action auth-submit" type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Lütfen bekle..." : "Giriş yap"}
            </Button>
          </form>
        )}

        {isSupabaseConfigured && (
          <p className="auth-switch">Hesabın yok mu? Takvim yöneticinden davet iste.</p>
        )}
      </section>
      <a
        className="auth-caption"
        href="https://orbitus.dev"
        target="_blank"
        rel="noreferrer"
      >
        Orbitus.dev tarafından geliştirildi
      </a>
    </main>
  );
}
