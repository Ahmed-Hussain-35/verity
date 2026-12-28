import { useEffect, useState } from "react";

const MOBILE_UA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i;

export function isMobileDevice() {
  if (typeof window === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (MOBILE_UA.test(ua)) return true;
  const coarse = window.matchMedia?.("(pointer: coarse)")?.matches;
  const narrow = window.innerWidth <= 920;
  return Boolean(coarse && narrow);
}

export function useIsMobile() {
  const [mobile, setMobile] = useState(() => isMobileDevice());

  useEffect(() => {
    const check = () => setMobile(isMobileDevice());
    window.addEventListener("resize", check, { passive: true });
    return () => window.removeEventListener("resize", check);
  }, []);

  return mobile;
}
