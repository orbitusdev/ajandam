"use client";

import { CalendarDays, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

export default function AcceptInvitePage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [isChecking, setIsChecking] = useState(true);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const checkInvite = async () => {
      if (!isSupabaseConfigured) {
        setError("Davet bağlantısını kullanmak için Supabase ayarlanmalı.");
        setIsChecking(false);
        return;
      }

      const {
        data: { user },
        error: authError,
      } = await createClient().auth.getUser();

      if (cancelled) return;
      if (authError || !user) {
        setError("Davet bağlantısı geçersiz veya süresi dolmuş. Yöneticinden yeni davet iste.");
        setIsChecking(false);
        return;
      }

      setEmail(user.email ?? "");
      setIsChecking(false);
    };

    void checkInvite();
    return () => {
      cancelled = true;
    };
  }, []);

  async function setAccountPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError("Şifreler birbiriyle eşleşmiyor.");
      return;
    }

    setIsSaving(true);
    const { error: updateError } = await createClient().auth.updateUser({
      password,
    });

    if (updateError) {
      setError(`Şifre kaydedilemedi: ${updateError.message}`);
      setIsSaving(false);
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
        <div className="auth-icon"><CheckCircle2 size={21} /></div>
        <div className="auth-heading">
          <h1>Takıma katıl</h1>
          <p>Davetini kabul etmek için hesabına bir şifre belirle.</p>
        </div>
        {isChecking ? (
          <p className="invite-checking">Davet bağlantısı doğrulanıyor...</p>
        ) : (
          <form className="auth-form" onSubmit={(event) => void setAccountPassword(event)}>
            <label>
              E-posta
              <input value={email} readOnly type="email" autoComplete="email" />
            </label>
            <label>
              Şifre
              <input
                autoComplete="new-password"
                required
                minLength={8}
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="En az 8 karakter"
              />
            </label>
            <label>
              Şifreyi tekrar gir
              <input
                autoComplete="new-password"
                required
                minLength={8}
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Şifreni tekrar gir"
              />
            </label>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <Button className="primary-action auth-submit" type="submit" disabled={isSaving}>
              {isSaving ? "Kaydediliyor..." : "Şifremi oluştur"}
            </Button>
          </form>
        )}
      </section>
      <p className="auth-caption">Ekibin takvimine güvenle katıl.</p>
    </main>
  );
}
