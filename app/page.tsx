"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSession } from "@/components/auth/Session";

/**
 * Root page. A redirect sign-in (Google) returns here with a one-time code that the
 * backend client created on this page exchanges; then we route to the app.
 */
export default function Index() {
  const router = useRouter();
  const { state } = useSession();
  useEffect(() => {
    if (state.status === "signed-out") router.replace("/sign-in");
    else if (state.status === "signed-in") router.replace(state.profile?.onboarded ? "/home" : "/onboarding");
  }, [state, router]);
  return null;
}
