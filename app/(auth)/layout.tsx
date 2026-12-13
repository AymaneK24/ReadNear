import { Frame } from "@/components/shell/Frame";

/** Sign-in and onboarding: the prototype's full-screen #onb layer. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <Frame>
      <div id="onb">{children}</div>
    </Frame>
  );
}
