"use client";
import { createContext, useCallback, useContext, useRef, useState } from "react";

const Ctx = createContext<(text: string) => void>(() => {});

/** The prototype's toast(): one message at a time, hidden after 2.6 s. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [text, setText] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toast = useCallback((t: string) => {
    setText(t);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setText(""), 2600);
  }, []);
  return (
    <Ctx.Provider value={toast}>
      {children}
      <div id="toast" role="status" hidden={!text}>
        {text}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
