"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useSession } from "@/components/auth/Session";
import { AboutStep } from "@/components/onboarding/AboutStep";
import { FaceStep } from "@/components/onboarding/FaceStep";
import { InterestsStep } from "@/components/onboarding/InterestsStep";

/** Face check → about you → interests. Resumes at the right step after a reload. */
export default function Onboarding() {
  const router = useRouter();
  const { state, refresh } = useSession();
  const [faceDone, setFaceDone] = useState(false);

  useEffect(() => {
    if (state.status === "signed-out") router.replace("/sign-in");
    else if (state.status === "signed-in" && state.profile?.onboarded) router.replace("/home");
  }, [state, router]);

  if (state.status !== "signed-in" || state.profile?.onboarded) return null;
  const { user, profile, priv } = state;

  if (!priv && !faceDone) return <FaceStep onDone={() => setFaceDone(true)} />;
  if (!priv || !profile) return <AboutStep userId={user.id} faceChecked={faceDone} onDone={refresh} />;
  return <InterestsStep userId={user.id} initial={profile.interests} onDone={refresh} />;
}
