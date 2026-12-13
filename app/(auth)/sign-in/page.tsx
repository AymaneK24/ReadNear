"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useSession } from "@/components/auth/Session";
import { GoogleMark } from "@/components/onboarding/GoogleMark";
import { useToast } from "@/components/shell/Toast";
import { backend, errorText } from "@/lib/backend";
import { LOGO } from "@/lib/logo";

/** The prototype's OB.auth screen: Google, or email and password (sign up / sign in). */
export default function SignIn() {
  const router = useRouter();
  const toast = useToast();
  const { state, refresh } = useSession();
  const [signup, setSignup] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (state.status === "signed-in") router.replace(state.profile?.onboarded ? "/home" : "/onboarding");
  }, [state, router]);

  async function google() {
    setBusy(true);
    const { data, error } = await backend().auth.signIn.social({ provider: "google", callbackURL: `${location.origin}/` });
    setBusy(false);
    if (error || !data?.url) {
      return toast(error?.code === "PROVIDER_NOT_FOUND" ? "Google sign-in is not set up yet. Use your email." : errorText(error));
    }
    location.href = data.url;
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email") || "").trim();
    const password = String(f.get("password") || "");
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast("Enter a valid email");
    if (password.length < 8) return toast("Password needs 8 characters");
    setBusy(true);
    const auth = backend().auth;
    const { error } = signup
      ? await auth.signUp.email({ email, password, name: email.split("@")[0] })
      : await auth.signIn.email({ email, password });
    setBusy(false);
    if (error) return toast(errorText(error));
    await refresh();
  }

  return (
    <div className="ob">
      <div style={{ textAlign: "center", marginTop: "7vh" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO} width={88} height={88} alt="" style={{ margin: "0 auto" }} />
        <h1 className="large" style={{ marginTop: 14 }}>ReadNear</h1>
        <p className="sub" style={{ marginTop: 4 }}>Read it. Pass it on.</p>
      </div>
      <div className="pad" style={{ marginTop: 36 }}>
        <button className="btn google" onClick={google} disabled={busy}>
          <GoogleMark />
          Continue with Google
        </button>
      </div>
      <div className="caps" style={{ textAlign: "center", padding: 0 }}>or use your email</div>
      <form onSubmit={submit} noValidate>
        <div className="group">
          <input className="field" name="email" type="email" placeholder="Email" autoComplete="email" aria-label="Email" />
          <input
            className="field"
            name="password"
            type="password"
            placeholder="Password (8 characters or more)"
            autoComplete={signup ? "new-password" : "current-password"}
            aria-label="Password"
          />
        </div>
        <div className="pad" style={{ marginTop: 16 }}>
          <button className="btn" disabled={busy}>{signup ? "Create account" : "Sign in"}</button>
        </div>
      </form>
      <button className="btn plain" onClick={() => setSignup(!signup)}>
        {signup ? "I already have an account" : "New here? Create an account"}
      </button>
      <p className="foot" style={{ textAlign: "center", marginTop: "auto" }}>
        By continuing you agree to the Terms and Privacy. You must be 18 or older.
      </p>
    </div>
  );
}
